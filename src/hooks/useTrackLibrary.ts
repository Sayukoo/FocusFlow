import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { useCallback, useMemo, useRef, useState } from "react";
import {
  isObjectUrl,
  revokeBrowserTrackUrl,
} from "../lib/browserTracks";
import {
  fetchRemoteMetadata,
  fetchRemotePlaylistTracks,
  hydrateYouTubeThumbnails,
  isSupportedAudioFile,
  isTauriRuntime,
  loadRemoteTracks,
  parseRemoteLink,
  sanitizeTitle,
  saveRemoteTracks,
  uniqueFilename,
} from "../lib/audio";
import {
  DEFAULT_LOFI_TRACK_IDS,
  DEFAULT_PHONK_TRACK_IDS,
  isChillTrack,
  isEnergeticTrack,
  isPhonkTrack,
  normalizeMusicSearchText,
} from "../lib/defaultTracks";
import {
  assignTracksToProfile,
  getProfileTrackIds,
  isTrackSharedWithAnotherProfile,
  moveProfileTrackById as moveProfileTrackByIdStore,
  moveTrackToProfile as moveTrackToProfileStore,
  reconcileProfileTracks,
  removeTracksFromProfile,
  removeTracksFromProfiles,
  type ProfileStore,
} from "../lib/profiles";
import type { Track } from "../types";

export function buildDefaultProfileMapping(
  allTracks: Track[],
): Record<string, string> {
  const mapping: Record<string, string> = {
    ...Object.fromEntries(
      DEFAULT_LOFI_TRACK_IDS.map((trackId) => [trackId, "deep-work"]),
    ),
    ...Object.fromEntries(
      DEFAULT_PHONK_TRACK_IDS.map((trackId) => [trackId, "energizing"]),
    ),
  };

  for (const track of allTracks) {
    // PERF: normalize the searchable text ONCE per track and share it with all
    // three classifiers. They call each other (`isChill` -> `isEnergetic` ->
    // `isPhonk`), so without this every refresh re-ran the normalization and
    // the regex alternations several times per title, synchronously on the main
    // thread.
    const searchText = normalizeMusicSearchText(
      `${track.title} ${track.filename} ${track.author ?? ""}`,
    );
    if (
      isPhonkTrack(track, searchText) ||
      isEnergeticTrack(track, searchText)
    ) {
      mapping[track.id] = "energizing";
    } else if (isChillTrack(track, searchText)) {
      mapping[track.id] = "deep-work";
    }
  }
  return mapping;
}

const AUDIO_FILTERS = [
  {
    name: "Audio",
    extensions: ["mp3", "wav", "ogg", "flac", "m4a", "aac"],
  },
];

interface UseTrackLibraryOptions {
  profileStoreRef: React.MutableRefObject<ProfileStore>;
  activeProfileIdRef: React.MutableRefObject<string>;
  commitProfileStore: (next: ProfileStore) => void;
  loadTrack: (track: Track, autoplay: boolean) => Promise<void>;
  currentIdRef: React.MutableRefObject<string | null>;
  /**
   * Called when a track is deleted. Lets the playback engine stop the audio
   * when the removed track is the one that is currently playing.
   */
  onTrackRemovedFromPlayback?: (trackId: string) => void;
}

export function useTrackLibrary({
  profileStoreRef,
  activeProfileIdRef,
  commitProfileStore,
  loadTrack,
  currentIdRef,
  onTrackRemovedFromPlayback,
}: UseTrackLibraryOptions) {
  const tracksRef = useRef<Track[]>([]);
  const browserTracksRef = useRef<Track[]>([]);
  // `loadRemoteTracks()` reads + parses localStorage and performs seeding
  // writes, so it must run ONCE. Passing it straight to useRef() would
  // re-evaluate the argument on every render (the ref keeps only the first
  // value), re-parsing the whole remote library each commit.
  //
  // The separate boolean sentinel is essential: the previous guard was
  // `if (current.length === 0)`, which stays true forever for the common
  // local-music-only user (no remote tracks), so the full read — plus a
  // localStorage write from the pack-seeding migration — re-ran on EVERY
  // render commit, including the 500 ms timer tick. "Empty" is a perfectly
  // valid loaded value; only "not initialised yet" may trigger the read.
  const remoteTracksRef = useRef<Track[]>([]);
  const remoteTracksLoadedRef = useRef(false);
  if (!remoteTracksLoadedRef.current) {
    remoteTracksLoadedRef.current = true;
    remoteTracksRef.current = loadRemoteTracks();
  }

  const [tracks, setTracks] = useState<Track[]>([]);
  const [musicDir, setMusicDir] = useState("");
  // Several operations (import, drop, link add, remove) can overlap. A plain
  // boolean would let whichever finishes first clear the spinner while the
  // others are still running, so count in-flight operations instead.
  const [busyCount, setBusyCount] = useState(0);
  const busy = busyCount > 0;
  const setBusy = useCallback((value: boolean) => {
    setBusyCount((count) => (value ? count + 1 : Math.max(0, count - 1)));
  }, []);
  const [error, setError] = useState<string | null>(null);

  const runningInTauri = useMemo(() => isTauriRuntime(), []);

  const filterTracksForProfile = useCallback(
    (allTracks: Track[], profileId = activeProfileIdRef.current) => {
      const orderedIds = getProfileTrackIds(profileStoreRef.current, profileId);
      const profileTrackIds = new Set(orderedIds);
      const trackMap = new Map<string, Track>();
      for (const track of allTracks) {
        // First occurrence wins, matching the previous `new Map(...)` build.
        if (!trackMap.has(track.id)) trackMap.set(track.id, track);
      }
      const orderedTracks: Track[] = [];
      // Tracks already emitted, so the fallback below can stay O(n) instead of
      // running `orderedTracks.some(...)` once per track — that inner scan made
      // this function O(profile size x library size) on EVERY refresh, profile
      // switch, import and thumbnail-hydration pass.
      const addedIds = new Set<string>();

      for (const id of orderedIds) {
        const track = trackMap.get(id);
        if (track) {
          orderedTracks.push(track);
          addedIds.add(track.id);
        }
      }

      // Safety fallback: append any tracks assigned to profile that were not in orderedIds
      for (const track of allTracks) {
        if (profileTrackIds.has(track.id) && !addedIds.has(track.id)) {
          orderedTracks.push(track);
          addedIds.add(track.id);
        }
      }

      return orderedTracks;
    },
    [activeProfileIdRef, profileStoreRef],
  );

  // OFFLINE MODE: download missing YouTube thumbnails as compact data URLs
  // (bounded concurrency) so the library renders fully without network.
  // Runs in the background; re-renders only tracks that gained a thumbnail.
  //
  // Hydration is a long network pass, so it must never overwrite newer state:
  // a track added (or removed) while the fetches were in flight would
  // otherwise be silently dropped from both the ref and localStorage.
  const hydrateGenerationRef = useRef(0);
  /** Guards against out-of-order profile switches. */
  const profileGenerationRef = useRef(0);
  const hydrateRemoteThumbnails = useCallback(async () => {
    const generation = ++hydrateGenerationRef.current;
    const pending = remoteTracksRef.current;
    const hydrated = await hydrateYouTubeThumbnails(pending);
    // A newer pass started (or the library changed) while we were fetching.
    if (!hydrated || generation !== hydrateGenerationRef.current) return;

    // Merge thumbnail DELTAS onto the CURRENT library; never re-add ids.
    // `hydrateYouTubeThumbnails` returns the whole snapshot it was handed, so
    // `hydrated` is the pre-await state. The old code treated anything in that
    // snapshot but missing from the current list as "known to hydration" and
    // pushed it back in — resurrecting tracks the user deleted during the
    // fetch and persisting them to localStorage again.
    const hydratedById = new Map(
      hydrated.map((track) => [track.id, track]),
    );
    const merged = remoteTracksRef.current.map((track) => {
      const fresh = hydratedById.get(track.id);
      return fresh?.thumbnailDataUrl ? { ...track, thumbnailDataUrl: fresh.thumbnailDataUrl } : track;
    });
    if (merged.every((track, index) => track === remoteTracksRef.current[index])) {
      return; // Nothing actually changed — skip the write and re-render.
    }
    remoteTracksRef.current = merged;
    saveRemoteTracks(merged);
    // A FAILED local read must never be committed as "the library is empty".
    // `refresh` and `switchActiveProfile` both guard this via
    // `getAllCurrentTracks().localReadFailed`; this background path used to
    // substitute `[]` for a failed `list_tracks`, so a transient IPC hiccup
    // while hydration was running made every imported local file vanish from
    // the visible list — and from `tracksRef`, which also blanked
    // `currentTrack`, the playback queue and the seek bar — until the next
    // manual refresh. Bailing out keeps the previous view instead.
    let locals: Track[];
    if (runningInTauri) {
      try {
        locals = await invoke<Track[]>("list_tracks");
      } catch {
        return;
      }
    } else {
      locals = browserTracksRef.current;
    }
    if (generation !== hydrateGenerationRef.current) return;
    const listed = filterTracksForProfile([...locals, ...merged]);
    tracksRef.current = listed;
    setTracks(listed);
  }, [filterTracksForProfile, runningInTauri]);

  /**
   * Reads local + remote tracks. `null` in place of the local list means the
   * read FAILED — which is not the same as "the user has no local files".
   * Callers that reconcile (and therefore prune) the profile store must not
   * treat a failed read as an authoritative empty library: doing so deleted
   * every local id from every profile on disk, permanently losing the user's
   * manual grouping and ordering whenever the music dir was briefly
   * unreachable (network drive, cloud sync lock).
   */
  const getAllCurrentTracks = useCallback(
    async (): Promise<{ tracks: Track[]; localReadFailed: boolean }> => {
      if (!runningInTauri) {
        return {
          tracks: [...browserTracksRef.current, ...remoteTracksRef.current],
          localReadFailed: false,
        };
      }
      try {
        const localTracks = await invoke<Track[]>("list_tracks");
        return {
          tracks: [...localTracks, ...remoteTracksRef.current],
          localReadFailed: false,
        };
      } catch {
        return { tracks: [...remoteTracksRef.current], localReadFailed: true };
      }
    },
    [runningInTauri],
  );

  const refresh = useCallback(async () => {
    if (!runningInTauri) {
      const allTracks = [
        ...browserTracksRef.current,
        ...remoteTracksRef.current,
      ];
      const defaultProfiles = buildDefaultProfileMapping(allTracks);
      const nextProfileStore = reconcileProfileTracks(
        profileStoreRef.current,
        allTracks.map((track) => track.id),
        defaultProfiles,
      );
      commitProfileStore(nextProfileStore);
      const listed = filterTracksForProfile(allTracks);
      setMusicDir("Browser preview · selected files");
      setTracks(listed);
      tracksRef.current = listed;
      void hydrateRemoteThumbnails();
      return listed;
    }

    const [dir, localTracks] = await Promise.all([
      invoke<string>("get_music_dir"),
      invoke<Track[]>("list_tracks"),
    ]);
    const allTracks = [...localTracks, ...remoteTracksRef.current];
    const defaultProfiles = buildDefaultProfileMapping(allTracks);
    const nextProfileStore = reconcileProfileTracks(
      profileStoreRef.current,
      allTracks.map((track) => track.id),
      defaultProfiles,
    );
    commitProfileStore(nextProfileStore);
    const listed = filterTracksForProfile(allTracks);
    setMusicDir(dir);
    setTracks(listed);
    tracksRef.current = listed;
    void hydrateRemoteThumbnails();
    return listed;
  }, [
    commitProfileStore,
    filterTracksForProfile,
    hydrateRemoteThumbnails,
    profileStoreRef,
    runningInTauri,
  ]);

  const switchActiveProfile = useCallback(
    async (profileId: string): Promise<Track[]> => {
      // Two rapid switches interleaved across the await below, so the slower
      // call could commit its list last while the ref already pointed at the
      // newer profile — the picker and the visible list then disagreed.
      const generation = ++profileGenerationRef.current;
      activeProfileIdRef.current = profileId;
      const { tracks: allTracks, localReadFailed } = await getAllCurrentTracks();
      if (generation !== profileGenerationRef.current) return tracksRef.current;
      if (localReadFailed) {
        // Cannot enumerate the library, so we cannot know which stored ids are
        // stale. Reconcile anyway and `pruneUnknownTrackIds` would strip every
        // local id from every profile — an unrecoverable, on-disk data loss
        // triggered by a transient IPC failure. Show the remotes only and
        // leave the stored assignments exactly as they are.
        const listed = filterTracksForProfile(allTracks, profileId);
        tracksRef.current = listed;
        setTracks(listed);
        return listed;
      }
      const defaultProfiles = buildDefaultProfileMapping(allTracks);
      const nextProfileStore = reconcileProfileTracks(
        profileStoreRef.current,
        allTracks.map((track) => track.id),
        defaultProfiles,
      );
      commitProfileStore(nextProfileStore);
      const listed = filterTracksForProfile(allTracks, profileId);
      tracksRef.current = listed;
      setTracks(listed);
      return listed;
    },
    [
      activeProfileIdRef,
      commitProfileStore,
      filterTracksForProfile,
      getAllCurrentTracks,
      profileStoreRef,
    ],
  );

  /**
   * Persists a track discovered at runtime (YouTube auto-advance, playlist
   * expansion) and makes it a member of the active profile.
   *
   * Callers used to push it into `tracks` only — the derived view — so the
   * next pass that rebuilt the view from its sources (import, refresh,
   * thumbnail hydration, profile switch) silently destroyed the addition, and
   * it was never written to localStorage at all.
   */
  const adoptRemoteTrack = useCallback(
    async (track: Track): Promise<void> => {
      if (!track?.id) return;
      if (!remoteTracksRef.current.some((item) => item.id === track.id)) {
        remoteTracksRef.current = [track, ...remoteTracksRef.current];
        saveRemoteTracks(remoteTracksRef.current);
      }
      const profileId = activeProfileIdRef.current;
      commitProfileStore(
        assignTracksToProfile(profileStoreRef.current, profileId, [track.id]),
      );
      try {
        const { tracks: allTracks } = await getAllCurrentTracks();
        const listed = filterTracksForProfile(allTracks, profileId);
        tracksRef.current = listed;
        setTracks(listed);
      } catch (err) {
        // The track is already persisted and profiled; a failure to re-list
        // (Tauri IPC hiccup) must not surface as an unhandled rejection at the
        // `void adoptRemoteTrack(...)` call sites.
        setError(err instanceof Error ? err.message : String(err));
      }
    },
    [
      activeProfileIdRef,
      commitProfileStore,
      filterTracksForProfile,
      getAllCurrentTracks,
      profileStoreRef,
      setError,
    ],
  );

  const pickBrowserFiles = useCallback((directory = false) => {
    return new Promise<File[]>((resolve) => {
      const input = document.createElement("input");
      input.type = "file";
      input.multiple = true;
      input.accept = ".mp3,.wav,.ogg,.flac,.m4a,.aac,audio/*";
      if (directory) {
        input.setAttribute("webkitdirectory", "");
      }

      input.addEventListener(
        "change",
        () => resolve(Array.from(input.files ?? [])),
        { once: true },
      );
      input.addEventListener("cancel", () => resolve([]), { once: true });
      input.click();
    });
  }, []);

  const addBrowserFiles = useCallback(
    async (files: File[]) => {
      const supported = files.filter(isSupportedAudioFile);
      if (supported.length === 0) {
        setError("Choose MP3, WAV, OGG, FLAC, M4A or AAC files.");
        return [];
      }

      const existingNames = browserTracksRef.current.map((track) => track.filename);
      const imported = supported.map((file) => {
        const filename = uniqueFilename(existingNames, file.name);
        existingNames.push(filename);
        const path = URL.createObjectURL(file);
        const extension = filename.split(".").pop()?.toLowerCase() ?? "";
        return {
          id: path,
          title: sanitizeTitle(filename),
          filename,
          path,
          extension,
          source: "browser" as const,
        };
      });

      const nextBrowserTracks = [...browserTracksRef.current, ...imported];
      const nextProfileStore = assignTracksToProfile(
        profileStoreRef.current,
        activeProfileIdRef.current,
        imported.map((track) => track.id),
      );
      commitProfileStore(nextProfileStore);
      const next = filterTracksForProfile([
        ...nextBrowserTracks,
        ...remoteTracksRef.current,
      ]);
      browserTracksRef.current = nextBrowserTracks;
      tracksRef.current = next;
      setTracks(next);
      setMusicDir("Browser preview · selected files");

      if (!currentIdRef.current && imported[0]) {
        await loadTrack(imported[0], false);
      }

      return imported;
    },
    [
      activeProfileIdRef,
      commitProfileStore,
      currentIdRef,
      filterTracksForProfile,
      loadTrack,
      profileStoreRef,
    ],
  );

  const importManagedPaths = useCallback(
    async (paths: string[]) => {
      const imported = await invoke<Track[]>("import_tracks", { paths });
      const nextProfileStore = assignTracksToProfile(
        profileStoreRef.current,
        activeProfileIdRef.current,
        imported.map((track) => track.id),
      );
      commitProfileStore(nextProfileStore);
      await refresh();
      // Only auto-load something the user actually imported. The old
      // `?? listed[0]` fallback fired precisely when the import was a no-op
      // (already-present files), silently swapping in an unrelated track.
      if (!currentIdRef.current && imported.length > 0) {
        await loadTrack(imported[0], false);
      }
      if (imported.length === 0 && paths.length > 0) {
        setError("Nothing new to import — these files are already in the library.");
      }
      return imported;
    },
    [
      activeProfileIdRef,
      commitProfileStore,
      currentIdRef,
      loadTrack,
      profileStoreRef,
      refresh,
      setError,
    ],
  );

  const addRemoteLink = useCallback(
    async (value: string) => {
      const parsed = parseRemoteLink(value);
      if (!parsed) {
        setError("Paste a valid YouTube, Spotify, SoundCloud or TikTok link.");
        return;
      }
      const url = parsed.provider === "spotify" ? parsed.url : value.trim();
      const isCollection = parsed.providerKind === "playlist" || parsed.providerKind === "album";

      setBusy(true);
      setError(null);
      try {
        if (isCollection && parsed.provider !== "spotify") {
          const fetchedPlaylistTracks = await fetchRemotePlaylistTracks(parsed);
          if (fetchedPlaylistTracks.length === 0) {
            const metadata = await fetchRemoteMetadata(url, parsed);
            const providerId = metadata.providerId ?? parsed.providerId;
            const isYouTube = parsed.provider === "youtube";
            const videoId = parsed.videoId && /^[\w-]{11}$/.test(parsed.videoId) ? parsed.videoId : undefined;
            const defaultTitle =
              metadata.title &&
              !metadata.title.startsWith("YouTube · PL") &&
              !metadata.title.startsWith("YouTube · RD") &&
              !metadata.title.startsWith("YouTube · OLAK")
                ? metadata.title
                : isYouTube
                  ? `Playlista YouTube (${providerId})`
                  : metadata.title;

            const remoteTrack: Track = {
              id: `${parsed.provider}:${providerId}`,
              title: defaultTitle,
              filename: defaultTitle,
              path: url,
              extension: parsed.provider,
              source: parsed.provider,
              url,
              videoId,
              playlistId: isYouTube ? providerId : undefined,
              providerId,
              providerKind: parsed.providerKind,
              thumbnail: metadata.thumbnail,
              author: metadata.author,
            };
            fetchedPlaylistTracks.push(remoteTrack);
          }

          const newTracks: Track[] = [];
          // Dedupe within the playlist as well as against previously saved tracks.
          const batchIds = new Set<string>();
          for (const track of fetchedPlaylistTracks) {
            const key = track.id || track.url || "";
            if (batchIds.has(key)) continue;
            const existing = remoteTracksRef.current.find(
              (item) => item.id === track.id || item.url === track.url,
            );
            if (!existing) {
              batchIds.add(key);
              newTracks.push(track);
            }
          }

          if (newTracks.length > 0) {
            remoteTracksRef.current = [
              ...newTracks,
              ...remoteTracksRef.current,
            ];
            saveRemoteTracks(remoteTracksRef.current);
          }

          const allPlaylistIds = fetchedPlaylistTracks.map((t: Track) => {
            const found = remoteTracksRef.current.find(
              (item) => item.id === t.id || item.url === t.url,
            );
            return found ? found.id : t.id;
          });

          commitProfileStore(
            assignTracksToProfile(
              profileStoreRef.current,
              activeProfileIdRef.current,
              allPlaylistIds,
            ),
          );
          const listed = await refresh();
          const firstAdded = listed.find((track) => track.id === allPlaylistIds[0]);
          if (firstAdded && !currentIdRef.current) {
            await loadTrack(firstAdded, false);
          }
          return;
        }

        const existing = remoteTracksRef.current.find(
          (track) =>
            track.source === parsed.provider &&
            (track.url === url ||
              track.providerId === parsed.providerId ||
              (parsed.provider === "youtube" &&
                track.videoId &&
                track.videoId === parsed.providerId)),
        );
        // Keep the Spotify collection itself. The public embed's track list
        // can be incomplete and is only used to browse individual entries.
        const collectionTracks = isCollection ? fetchRemotePlaylistTracks(parsed) : undefined;
        if (existing) {
          await collectionTracks;
          commitProfileStore(
            assignTracksToProfile(
              profileStoreRef.current,
              activeProfileIdRef.current,
              [existing.id],
            ),
          );
          const listed = await refresh();
          await loadTrack(
            listed.find((track) => track.id === existing.id) ?? existing,
            false,
          );
          return;
        }

        const [metadata] = await Promise.all([fetchRemoteMetadata(url, parsed), collectionTracks]);
        const providerId = metadata.providerId ?? parsed.providerId;
        const videoId =
          parsed.provider === "youtube"
            ? (parsed.videoId ?? (/^[\w-]{11}$/.test(providerId) ? providerId : undefined))
            : undefined;
        const remoteTrack: Track = {
          id: `${parsed.provider}:${providerId}`,
          title: metadata.title,
          filename: metadata.title,
          path: url,
          extension: parsed.provider,
          source: parsed.provider,
          url,
          videoId,
          playlistId: parsed.playlistId,
          providerId,
          providerKind: parsed.providerKind,
          thumbnail: metadata.thumbnail,
          author: metadata.author,
        };

        remoteTracksRef.current = [remoteTrack, ...remoteTracksRef.current];
        saveRemoteTracks(remoteTracksRef.current);
        commitProfileStore(
          assignTracksToProfile(
            profileStoreRef.current,
            activeProfileIdRef.current,
            [remoteTrack.id],
          ),
        );
        const listed = await refresh();
        const added = listed.find((track) => track.id === remoteTrack.id);
        if (added) {
          await loadTrack(added, false);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(false);
      }
    },
    [activeProfileIdRef, commitProfileStore, currentIdRef, loadTrack, profileStoreRef, refresh],
  );

  const importTracks = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      if (!runningInTauri) {
        const files = await pickBrowserFiles();
        await addBrowserFiles(files);
        return;
      }

      const selected = await open({
        multiple: true,
        filters: AUDIO_FILTERS,
        title: "Import music",
      });
      if (!selected) return;

      const paths = Array.isArray(selected) ? selected : [selected];
      await importManagedPaths(paths);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }, [addBrowserFiles, importManagedPaths, pickBrowserFiles, runningInTauri]);

  const dropFiles = useCallback(
    async (files: File[]) => {
      setBusy(true);
      setError(null);
      try {
        if (!runningInTauri) {
          await addBrowserFiles(files);
          return;
        }

        const rawPaths = files
          .map((file) => ("path" in file && typeof file.path === "string" ? file.path : ""))
          .filter(Boolean);

        if (rawPaths.length > 0) {
          await importManagedPaths(rawPaths);
          return;
        }

        await addBrowserFiles(files);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(false);
      }
    },
    [addBrowserFiles, importManagedPaths, runningInTauri],
  );

  const openMusicFolder = useCallback(async () => {
    if (!runningInTauri) return;
    setBusy(true);
    setError(null);
    try {
      await invoke("open_music_dir");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }, [runningInTauri]);

  const removeTrack = useCallback(
    async (track: Track) => {
      setBusy(true);
      setError(null);
      try {
        const currentProfileId = activeProfileIdRef.current;
        const sharedWithOtherProfile = isTrackSharedWithAnotherProfile(
          profileStoreRef.current,
          currentProfileId,
          track.id,
        );

        if (track.source === "browser") {
          browserTracksRef.current = browserTracksRef.current.filter(
            (item) => item.id !== track.id,
          );
          // A browser track's `id` IS its blob object URL, and nothing ever
          // called `revokeObjectURL` — every import pinned its full file for the
          // lifetime of the document. Revoke only when no other profile still
          // lists the track, so a shared entry never points at a dead URL.
          if (!sharedWithOtherProfile && isObjectUrl(track)) {
            revokeBrowserTrackUrl(track);
          }
        } else if (track.source !== "managed") {
          if (!sharedWithOtherProfile) {
            remoteTracksRef.current = remoteTracksRef.current.filter(
              (item) => item.id !== track.id,
            );
            saveRemoteTracks(remoteTracksRef.current);
          }
        } else if (runningInTauri && !sharedWithOtherProfile) {
          await invoke("delete_track", { path: track.id });
        }

        const nextStore = sharedWithOtherProfile
          ? removeTracksFromProfile(profileStoreRef.current, currentProfileId, [track.id])
          : removeTracksFromProfiles(profileStoreRef.current, [track.id]);

        commitProfileStore(nextStore);
        // Deleting the track that is currently playing used to leave the audio
        // running while `currentTrack` became null, and the auto-advance
        // resolver then jumped to index 0 of the new list.
        if (onTrackRemovedFromPlayback) {
          onTrackRemovedFromPlayback(track.id);
        }
        await refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(false);
      }
    },
    [
      activeProfileIdRef,
      commitProfileStore,
      onTrackRemovedFromPlayback,
      profileStoreRef,
      refresh,
      runningInTauri,
    ],
  );

  const moveTrackToProfile = useCallback(
    async (trackId: string, targetProfileId: string) => {
      const nextStore = moveTrackToProfileStore(
        profileStoreRef.current,
        trackId,
        targetProfileId,
      );
      commitProfileStore(nextStore);
      const { tracks: allTracks } = await getAllCurrentTracks();
      const listed = filterTracksForProfile(allTracks);
      tracksRef.current = listed;
      setTracks(listed);
      return listed;
    },
    [commitProfileStore, filterTracksForProfile, getAllCurrentTracks, profileStoreRef],
  );

  const reorderTracks = useCallback(
    (sourceIndex: number, destinationIndex: number) => {
      const activeProfileId = activeProfileIdRef.current;
      // Validate against the VISIBLE list only, and translate the two visible
      // indices into IDs before touching the store. The store's id list can be
      // longer than `tracks` (ids whose file vanished are skipped when the view
      // is built), so the same numeric index addresses a different element in
      // each list — reordering the store numerically moved the wrong track and
      // scrambled the profile on the next refresh.
      const visible = tracksRef.current;
      if (
        sourceIndex < 0 ||
        sourceIndex >= visible.length ||
        destinationIndex < 0 ||
        destinationIndex > visible.length - 1 ||
        sourceIndex === destinationIndex
      ) {
        return;
      }
      const movedId = visible[sourceIndex].id;
      const targetId = visible[destinationIndex].id;
      const next = [...visible];
      const [moved] = next.splice(sourceIndex, 1);
      next.splice(destinationIndex, 0, moved);
      tracksRef.current = next;
      setTracks(next);
      commitProfileStore(
        moveProfileTrackByIdStore(
          profileStoreRef.current,
          activeProfileId,
          movedId,
          targetId,
          sourceIndex < destinationIndex,
        ),
      );
    },
    [activeProfileIdRef, commitProfileStore, profileStoreRef],
  );

  return {
    tracks,
    setTracks,
    tracksRef,
    browserTracksRef,
    remoteTracksRef,
    musicDir,
    setMusicDir,
    busy,
    setBusy,
    error,
    setError,
    runningInTauri,
    filterTracksForProfile,
    refresh,
    switchActiveProfile,
    adoptRemoteTrack,
    getAllCurrentTracks,
    importTracks,
    addRemoteLink,
    dropFiles,
    openMusicFolder,
    removeTrack,
    moveTrackToProfile,
    reorderTracks,
  };
}
