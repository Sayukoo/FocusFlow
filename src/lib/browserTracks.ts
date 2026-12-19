import type { Track } from "../types";

/**
 * Object-URL lifecycle for browser-preview tracks.
 *
 * In browser/dev mode a track's `id` and `path` ARE the object URL minted by
 * `URL.createObjectURL(file)`. An object URL keeps its blob alive until it is
 * explicitly revoked — nothing else releases it — so without these helpers every
 * imported file stayed pinned in memory for the lifetime of the document, and
 * `removeTrack` merely dropped the reference.
 *
 * Tauri is unaffected: managed tracks use the `asset://` protocol, which is not
 * an object URL, so `isObjectUrl` filters them out.
 */
export function isObjectUrl(track: Track): boolean {
  const url = track.path || track.id;
  return Boolean(url) && url.startsWith("blob:");
}

/** Release the blob backing a single browser-preview track. */
export function revokeBrowserTrackUrl(track: Track): void {
  const url = track.path || track.id;
  if (!url || !url.startsWith("blob:")) return;
  try {
    URL.revokeObjectURL(url);
  } catch {
    // Already revoked, or an environment without object-URL support.
  }
}

/**
 * Release every browser-preview blob in the list.
 *
 * Called on unmount so a long dev session that imported many files releases
 * them, and from `removeTrack` per-track.
 */
export function revokeBrowserTrackUrls(tracks: readonly Track[]): void {
  for (const track of tracks) revokeBrowserTrackUrl(track);
}
