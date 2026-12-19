import type { VoicePackId } from "../types";

export type CueKind = "work" | "break" | "complete";

export type { VoicePackId };

/**
 * Logical cue names, NOT a manifest of shipped files.
 *
 * `session-complete.mp3` in particular is not present in
 * `public/audio/voices/calm-female/`; that is intentional — `phaseCues` falls
 * back to `speakPhaseCue` (speech synthesis) whenever an asset 404s, so the
 * name stays the stable contract callers switch on. Kept as the source of
 * truth for `VoiceCueFile` below.
 *
 * Removed: `VOICE_PACK_OPTIONS`, a `{ id, label }` list for a voice-pack picker
 * that does not exist. `VoicePackId` is consumed directly by TimerSettings.
 */
export const VOICE_CUE_FILES = [
  "break-start.mp3",
  "work-start.mp3",
  "session-complete.mp3",
] as const;

export type VoiceCueFile = (typeof VOICE_CUE_FILES)[number];

export function voiceCueFileForPhase(
  phase: CueKind,
  cycleIndex = 0,
): VoiceCueFile | null {
  if (phase === "break") return "break-start.mp3";
  if (phase === "complete") return "session-complete.mp3";
  if (cycleIndex <= 0) return null;
  return "work-start.mp3";
}

export function voicePackAssetUrl(
  pack: VoicePackId,
  file: VoiceCueFile | null,
): string | null {
  if (!file || pack === "system") return null;
  return `/audio/voices/${pack}/${file}`;
}
