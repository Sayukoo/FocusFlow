export type RemoteProvider = "youtube" | "spotify" | "soundcloud" | "tiktok";

export type TrackMetadataValue = string | number | boolean | null;

export interface Track {
  id: string;
  title: string;
  filename: string;
  path: string;
  extension: string;
  source?: "managed" | "browser" | RemoteProvider;
  url?: string;
  videoId?: string;
  playlistId?: string;
  playlistTitle?: string;
  providerId?: string;
  providerKind?: string;
  thumbnail?: string;
  /** Offline fallback: thumbnail cached locally as a data URL (no network needed). */
  thumbnailDataUrl?: string;
  author?: string;
  category?: string;
  metadata?: Record<string, TrackMetadataValue>;
}

export type FocusMode = "deep" | "energizing";

export type DurationPreset =
  | "infinity"
  | 15
  | 25
  | 30
  | 40
  | 45
  | 50
  | 60
  | 120;

export type TimerKind = "infinite" | "timer" | "intervals";
export type TimerUnit = "min" | "hr";
export type TimerPhase = "work" | "break";

export type PlaybackQueue =
  | { kind: "all" }
  | { kind: "favorites" }
  | { kind: "recent" }
  | { kind: "genre"; category: string | null }
  | { kind: "playlist"; playlistId: string };

export interface RemoteTrackInfo {
  videoId?: string;
  uri?: string;
  title?: string;
  author?: string;
  thumbnail?: string;
  index?: number;
}


export const INTERVAL_WORK_PRESETS = [25, 30, 40, 50, 60] as const;
export const INTERVAL_BREAK_PRESETS = [5, 10, 15, 20, 25] as const;

export interface MiniGoal {
  id: string;
  text: string;
  completed: boolean;
  subGoals?: MiniGoal[];
}

export type VoicePackId = "system" | "calm-female";

export interface TimerSettings {
  pauseWhenMusicPaused: boolean;
  kind: TimerKind;
  durationMinutes: number | null;
  workDurationMinutes: number;
  breakDurationMinutes: number;
  goal: string;
  userAboutMe?: string;
  miniGoals: MiniGoal[];
  breakMiniGoals?: MiniGoal[];
  /** Soft chime when an interval phase or finite timer ends. */
  phaseSoundEnabled: boolean;
  /** Optional spoken Polish cue for work/break transitions. */
  phaseVoiceEnabled: boolean;
  /** Local calm female ElevenLabs pack; speech synthesis remains the fallback. */
  voicePack: VoicePackId;
  /** Broadcast focus activity and countdown to Discord Rich Presence. */
  discordRpcEnabled: boolean;
  /** Minimize any app outside allowedApps while a session is active. */
  appLockEnabled: boolean;
  /** Lowercased process names (e.g. "chrome.exe") allowed during app lock. */
  allowedApps: string[];
}

export const DEFAULT_TIMER_SETTINGS: TimerSettings = {
  pauseWhenMusicPaused: true,
  kind: "intervals",
  durationMinutes: 25,
  workDurationMinutes: 25,
  breakDurationMinutes: 5,
  goal: "",
  userAboutMe: "",
  miniGoals: [],
  breakMiniGoals: [],
  phaseSoundEnabled: true,
  phaseVoiceEnabled: true,
  voicePack: "calm-female",
  discordRpcEnabled: true,
  appLockEnabled: false,
  allowedApps: [],
};

export type ThemeId =
  | "dusk"
  | "forest"
  | "fjord"
  | "morning"
  | "night"
  | "cover";

/** "auto" picks a theme from the local time of day. */
export type ThemeChoice = ThemeId | "auto";

/** The always-on-top window comes in three sizes. */
export type MiniSize = "large" | "small" | "pill";

export type WindowCorner =
  | "top-left"
  | "top-right"
  | "bottom-right"
  | "bottom-left";

export type CompanionKind = "cat" | "fox" | "owl" | "capybara" | "bunny";

export type HatKind =
  | "beanie"
  | "crown"
  | "nightcap"
  | "santa"
  | "party"
  | "witch"
  | "hearts"
  | "flower"
  | "bunny-ears"
  | "doughnut";

export type CompanionOutfit =
  | "none"
  | "scarf"
  | "glasses"
  | "bow"
  | "beanie"
  | "crown";

export interface Preferences {
  theme: ThemeChoice;
  /** Lets the mist drift while the clock runs. */
  backgroundMotion: boolean;
  /** Fade everything except the timer after a period without input. */
  dimWhenIdle: boolean;
  /** Pause ambient sounds together with the music. */
  ambientFollowsMusic: boolean;

  miniSize: MiniSize;
  miniCorner: WindowCorner;
  /** Slide to the nearest corner when the window is dropped. */
  miniSnap: boolean;
  /** Leave a gap between the mini window and the edges of the screen. */
  miniGap: boolean;
  /** Opacity of the mini window while the pointer is elsewhere, 0.3–1. */
  miniOpacity: number;
  /** Start together with Windows. */
  autostart: boolean;

  companion: CompanionKind | "none";
  companionName: string;
  companionOutfit: CompanionOutfit;
  /** Short remarks in a speech bubble. */
  companionTalks: boolean;
  /** Hats, snow and other surprises on special days. */
  seasonal: boolean;
}

export type AmbientSoundId =
  | "rain"
  | "waves"
  | "wind"
  | "fire"
  | "brown"
  | "purr";

/** Volume 0–1 per ambient sound; 0 means off. */
export type AmbientLevels = Record<AmbientSoundId, number>;

/** A distracting thought parked for later. */
export interface ParkedThought {
  id: string;
  text: string;
  createdAt: number;
}

export interface FocusAnalyticsSummary {
  todaySummary: string;
  streakDays: number;
  todaySeconds: number;
  todaySessions: number;
}

export const PLAYBACK_RATES = [1.0, 1.1, 1.2, 1.3, 1.4, 1.5, 1.75, 2.0] as const;
export type PlaybackRate = (typeof PLAYBACK_RATES)[number];

export interface PlayerSnapshot {
  currentTrackId: string | null;
  volume: number;
  mode: FocusMode;
  durationPreset: DurationPreset;
  timerSettings?: TimerSettings;
  playbackRate?: number;
  /** Random (shuffle) queue order. */
  shuffleEnabled?: boolean;
}

