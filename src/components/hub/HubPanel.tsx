import {
  memo,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactElement,
} from "react";
import type { FocusAnalyticsStore } from "../../lib/analytics";
import type { TrackCategory } from "../../lib/gemini";
import type { MusicProfile } from "../../lib/profiles";
import { escapeTex } from "../../lib/format";
import { shouldIgnoreEscape } from "../../lib/dom";
import type { PlaybackQueue, Track } from "../../types";
import { Icon } from "../ui/Icon";
import { KaTeXTooltip } from "../ui/KaTeXTooltip";
import { MusicLibrary } from "../library/MusicLibrary";
import { ProfilePicker } from "../settings/ProfilePicker";
import { WeeklyFocusChart } from "./WeeklyFocusChart";

const FOCUSABLE_SELECTOR = [
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "a[href]",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

interface HubPanelProps {
  open: boolean;
  onClose: () => void;
  // Music library
  tracks: Track[];
  activeProfileName: string;
  currentTrackCategory: TrackCategory | null;
  currentTrackId: string | null;
  favoriteTrackIds: string[];
  favoritesOnly: boolean;
  musicDir: string;
  busy: boolean;
  onImport: () => void;
  onAddLink: (url: string) => void;
  onDropFiles: (files: File[]) => void;
  onOpenFolder: () => void;
  onSelectTrack: (trackId: string) => void;
  onRemoveTrack: (track: Track) => void;
  onToggleFavorite: (trackId: string) => void;
  onPlayQueue: (queue: PlaybackQueue, trackId: string | null) => void;
  onReorderTracks?: (sourceIndex: number, destinationIndex: number) => void;
  onMoveTrackToProfile?: (trackId: string, targetProfileId: string) => void;
  // Weekly focus statistics
  analyticsStore?: FocusAnalyticsStore;
  // Account & profiles
  profiles: MusicProfile[];
  activeProfileId: string;
  userAboutMe?: string;
  onSelectProfile: (profileId: string) => void | Promise<void>;
  onCreateProfile?: (name: string) => void | Promise<void>;
  onDeleteProfile?: (profileId: string) => void | Promise<void>;
  onUserAboutMeChange?: (userAboutMe: string) => void;
}

/**
 * Unified hub drawer: music library and account & profiles in one continuous,
 * scrollable panel with Focus / Energizing mode switcher in the header.
 */
export const HubPanel = memo(function HubPanel({
  open,
  onClose,
  tracks,
  activeProfileName,
  currentTrackCategory,
  currentTrackId,
  favoriteTrackIds,
  favoritesOnly,
  musicDir,
  busy,
  onImport,
  onAddLink,
  onDropFiles,
  onOpenFolder,
  onSelectTrack,
  onRemoveTrack,
  onToggleFavorite,
  onPlayQueue,
  onReorderTracks,
  onMoveTrackToProfile,
  analyticsStore,
  profiles,
  activeProfileId,
  userAboutMe,
  onSelectProfile,
  onCreateProfile,
  onDeleteProfile,
  onUserAboutMeChange,
}: HubPanelProps): ReactElement {
  const [isChillDropTarget, setIsChillDropTarget] = useState(false);
  const [isEnergizingDropTarget, setIsEnergizingDropTarget] = useState(false);
  const panelRef = useRef<HTMLElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  // The panel declares itself a modal to assistive tech, so it has to behave
  // like one: move focus in on open, keep Tab inside, and hand focus back to
  // the opener on close. Without this, Tab walked the whole player behind the
  // drawer and single-key shortcuts kept firing while the hub was open.
  useEffect(() => {
    if (!open) return;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const focusTimer = window.setTimeout(() => {
      panelRef.current?.focus({ preventScroll: true });
    }, 0);
    return () => {
      window.clearTimeout(focusTimer);
      const previous = previousFocusRef.current;
      previousFocusRef.current = null;
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [open]);

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      // A focused field claims Escape for itself (cancel the edit) and the hub
      // holds several unsaved drafts at once, so closing on it would discard
      // all of them. Same policy as the Timer Settings dialog.
      if (shouldIgnoreEscape(event)) return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key !== "Tab" || !panelRef.current) return;
    const focusables = Array.from(
      panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
    ).filter((el) => el.offsetParent !== null || el === document.activeElement);
    if (focusables.length === 0) {
      event.preventDefault();
      panelRef.current.focus();
      return;
    }
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || !panelRef.current.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  };

  // NOTE: the panel is intentionally NOT unmounted when closed. Returning
  // `null` here tore down MusicLibrary and with it the uncommitted
  // "Informacje o mnie" draft, the active tab and the genre filter — all of
  // which were silently lost whenever the hub was closed and reopened.
  // Visibility is toggled with CSS/`hidden` instead.
  const escapedDir = escapeTex(musicDir);

  const activeProfile = profiles.find(
    (profile) => profile.id === activeProfileId,
  );
  const isCustomProfile = activeProfile?.kind === "custom";
  const isEnergizing =
    !isCustomProfile &&
    (activeProfile?.theme === "energizing" || activeProfileId === "energizing");

  const handleSelectFocus = () => {
    const target =
      profiles.find((p) => p.theme === "deep" && p.kind === "builtin") ??
      profiles.find((p) => p.theme === "deep") ?? { id: "deep-work" };
    void onSelectProfile(target.id);
  };

  const handleSelectEnergizing = () => {
    const target =
      profiles.find((p) => p.theme === "energizing" && p.kind === "builtin") ??
      profiles.find((p) => p.theme === "energizing") ?? { id: "energizing" };
    void onSelectProfile(target.id);
  };

  const handleChillDragOver = (e: React.DragEvent) => {
    if (
      e.dataTransfer.types.includes("application/x-focusflow-track-id") ||
      e.dataTransfer.types.includes("Files")
    ) {
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      if (!isChillDropTarget) setIsChillDropTarget(true);
    }
  };

  const handleChillDragLeave = (e: React.DragEvent) => {
    const related = e.relatedTarget as Node | null;
    if (related && (e.currentTarget as HTMLElement).contains(related)) return;
    setIsChillDropTarget(false);
  };

  const handleChillDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsChillDropTarget(false);

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleSelectFocus();
      onDropFiles(Array.from(e.dataTransfer.files));
      return;
    }

    const trackId = e.dataTransfer.getData("application/x-focusflow-track-id");
    if (trackId && onMoveTrackToProfile) {
      onMoveTrackToProfile(trackId, "deep-work");
    }
  };

  const handleEnergizingDragOver = (e: React.DragEvent) => {
    if (
      e.dataTransfer.types.includes("application/x-focusflow-track-id") ||
      e.dataTransfer.types.includes("Files")
    ) {
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      if (!isEnergizingDropTarget) setIsEnergizingDropTarget(true);
    }
  };

  const handleEnergizingDragLeave = (e: React.DragEvent) => {
    const related = e.relatedTarget as Node | null;
    if (related && (e.currentTarget as HTMLElement).contains(related)) return;
    setIsEnergizingDropTarget(false);
  };

  const handleEnergizingDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsEnergizingDropTarget(false);

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleSelectEnergizing();
      onDropFiles(Array.from(e.dataTransfer.files));
      return;
    }

    const trackId = e.dataTransfer.getData("application/x-focusflow-track-id");
    if (trackId && onMoveTrackToProfile) {
      onMoveTrackToProfile(trackId, "energizing");
    }
  };

  return (
    <div
      className={open ? "library-overlay hub-overlay" : "library-overlay hub-overlay is-closed"}
      role="dialog"
      aria-modal="true"
      aria-label="Focus hub"
      // Keep the subtree mounted (see note above) but take it out of the
      // layout/tab order entirely while closed.
      hidden={!open}
      inert={!open ? true : undefined}
      onKeyDown={handleKeyDown}
    >
      <button
        className="library-backdrop"
        aria-label="Close hub"
        onClick={onClose}
      />
      <aside
        ref={panelRef}
        tabIndex={-1}
        className="library-panel library-manager hub-panel"
      >
        <header className="hub-header">
          <div className="hub-brand">
            <span className="hub-glyph" aria-hidden="true">
              <Icon name="music-library" size={22} />
            </span>
            <div className="hub-brand-copy">
              <strong className="hub-title">Centrum</strong>
              <span className="hub-subtitle">
                FocusFlow ·{" "}
                {isCustomProfile
                  ? (activeProfile?.name ?? "Profil")
                  : isEnergizing
                    ? "Energetyczne"
                    : "Chillowe"}
              </span>
            </div>
          </div>

          <div className="hub-actions">
            <div
              className="hub-mode-switch"
              role="radiogroup"
              aria-label="Kategoria muzyki"
            >
              <KaTeXTooltip formula="\text{Kategoria: Chillowe (Lo-Fi, Ambient, Spokojna)}">
                <button
                  type="button"
                  className={`hub-mode-btn hub-mode-btn--focus ${!isEnergizing && !isCustomProfile ? "is-active" : ""} ${isChillDropTarget ? "is-drop-target" : ""}`}
                  role="radio"
                  aria-checked={!isEnergizing && !isCustomProfile}
                  aria-label="Kategoria Chillowe"
                  onClick={handleSelectFocus}
                  onDragOver={handleChillDragOver}
                  onDragEnter={handleChillDragOver}
                  onDragLeave={handleChillDragLeave}
                  onDrop={handleChillDrop}
                >
                  <Icon name="target" size={15} />
                  <span>Chillowe</span>
                </button>
              </KaTeXTooltip>
              <KaTeXTooltip formula="\text{Kategoria: Energetyczne (Phonk, Rave, Elektronika)}">
                <button
                  type="button"
                  className={`hub-mode-btn hub-mode-btn--energizing ${isEnergizing ? "is-active" : ""} ${isEnergizingDropTarget ? "is-drop-target" : ""}`}
                  role="radio"
                  aria-checked={isEnergizing}
                  aria-label="Kategoria Energetyczne"
                  onClick={handleSelectEnergizing}
                  onDragOver={handleEnergizingDragOver}
                  onDragEnter={handleEnergizingDragOver}
                  onDragLeave={handleEnergizingDragLeave}
                  onDrop={handleEnergizingDrop}
                >
                  <Icon name="flame" size={15} />
                  <span>Energetyczne</span>
                </button>
              </KaTeXTooltip>
            </div>
            <KaTeXTooltip
              formula={`\\text{Open in Explorer:}~\\texttt{${escapedDir}}`}
            >
              <button
                type="button"
                className="icon-btn hub-folder-btn"
                aria-label="Open folder in Explorer"
                disabled={busy}
                onClick={onOpenFolder}
              >
                <Icon name="folder-open" size={18} />
              </button>
            </KaTeXTooltip>
            <KaTeXTooltip formula="\text{Close}">
              <button
                type="button"
                className="icon-btn hub-close-btn"
                aria-label="Close hub"
                onClick={onClose}
              >
                <Icon name="close" size={18} />
              </button>
            </KaTeXTooltip>
          </div>
        </header>

        {/* One continuous scrollable body: profiles first (each student gets
            their own isolated library), then the active profile's music —
            no tab switching, nothing gets squeezed. */}
        <div className="hub-body">
          <section className="hub-section hub-profiles-section" aria-label="Profile">
            <div className="hub-profiles-header">
              <span className="hub-profiles-title">Profile</span>
              <span className="hub-profiles-hint">
                Każdy profil ma tylko swoją muzykę — wybierz profil ucznia,
                a potem dodaj utwory powyżej.
              </span>
            </div>
            <ProfilePicker
              open
              embedded
              profiles={profiles}
              activeProfileId={activeProfileId}
              onSelect={onSelectProfile}
              onCreate={onCreateProfile ?? (() => {})}
              onDelete={onDeleteProfile ?? (() => {})}
            />
          </section>

          <div className="hub-section-heading" aria-hidden="true">
            Muzyka profilu
          </div>

          <section className="hub-section" aria-label="Muzyka">
            <MusicLibrary
              tracks={tracks}
              activeProfileName={activeProfileName}
              currentTrackCategory={currentTrackCategory}
              currentTrackId={currentTrackId}
              favoriteTrackIds={favoriteTrackIds}
              favoritesOnly={favoritesOnly}
              busy={busy}
              userAboutMe={userAboutMe}
              onUserAboutMeChange={onUserAboutMeChange}
              onImport={onImport}
              onAddLink={onAddLink}
              onDropFiles={onDropFiles}
              onSelect={onSelectTrack}
              onRemove={onRemoveTrack}
              onToggleFavorite={onToggleFavorite}
              onPlayQueue={onPlayQueue}
              onReorderTracks={onReorderTracks}
              onMoveTrackToProfile={onMoveTrackToProfile}
            />
          </section>

          <div className="hub-section-heading" aria-hidden="true">
            Statystyki tygodnia
          </div>

          {analyticsStore ? <WeeklyFocusChart store={analyticsStore} /> : null}
        </div>
      </aside>
    </div>
  );
}, (previous, next) => {
  if (previous.open !== next.open) return false;
  if (!previous.open) return true;
  return (
    previous.tracks === next.tracks &&
    previous.activeProfileName === next.activeProfileName &&
    previous.currentTrackCategory === next.currentTrackCategory &&
    previous.currentTrackId === next.currentTrackId &&
    previous.favoriteTrackIds === next.favoriteTrackIds &&
    previous.favoritesOnly === next.favoritesOnly &&
    previous.musicDir === next.musicDir &&
    previous.busy === next.busy &&
    previous.profiles === next.profiles &&
    previous.activeProfileId === next.activeProfileId &&
    previous.userAboutMe === next.userAboutMe &&
    previous.onClose === next.onClose &&
    previous.onImport === next.onImport &&
    previous.onAddLink === next.onAddLink &&
    previous.onDropFiles === next.onDropFiles &&
    previous.onOpenFolder === next.onOpenFolder &&
    previous.onSelectTrack === next.onSelectTrack &&
    previous.onRemoveTrack === next.onRemoveTrack &&
    previous.onToggleFavorite === next.onToggleFavorite &&
    previous.onPlayQueue === next.onPlayQueue &&
    previous.onReorderTracks === next.onReorderTracks &&
    previous.onMoveTrackToProfile === next.onMoveTrackToProfile &&
    previous.analyticsStore === next.analyticsStore &&
    previous.onSelectProfile === next.onSelectProfile &&
    previous.onCreateProfile === next.onCreateProfile &&
    previous.onDeleteProfile === next.onDeleteProfile &&
    previous.onUserAboutMeChange === next.onUserAboutMeChange
  );
});
