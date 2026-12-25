import type { CompanionKind } from "../types";

/** Moments at which the companion may say something. */
export type CompanionCue =
  | "morning"
  | "day"
  | "evening"
  | "night"
  | "focus"
  | "break"
  | "back"
  | "paused"
  | "step-done"
  | "all-done"
  | "daily-goal"
  | "lifted"
  | "landed"
  | "woken"
  | "late"
  | "wish"
  | "egg-hint"
  | "egg-found"
  | "star-hint"
  | "star";

const LINES: Record<CompanionCue, string[]> = {
  morning: ["Dzień dobry! Od czego zaczynamy?", "Dzień dobry. Miło Cię widzieć."],
  day: ["Cześć! Jestem obok.", "Miło Cię widzieć.", "To co dziś robimy?"],
  evening: ["Dobry wieczór. Bez pośpiechu.", "Dobry wieczór! Jestem obok."],
  night: ["O, ktoś jeszcze nie śpi.", "Cicho tu o tej porze. Lubię."],
  focus: [
    "Działamy. Ja czytam obok.",
    "Jedna rzecz naraz.",
    "To i ja popracuję.",
    "Cisza, skupienie, czytam.",
  ],
  break: [
    "Przerwa! Rozprostuj się.",
    "Łyk wody?",
    "Popatrz chwilę w dal.",
    "Dla mnie kakao, dla Ciebie woda.",
  ],
  back: ["Wracamy? Po trochu.", "Kolejna runda. Jestem obok.", "No to jeszcze raz."],
  paused: ["Poczekam tu.", "Spokojnie, nigdzie nie idę."],
  "step-done": ["Jedno z głowy!", "Odhaczone!", "Idzie świetnie.", "Tak trzymać."],
  "all-done": ["Wszystko odhaczone. Brawo!", "Lista pusta! Pięknie."],
  "daily-goal": ["Cel na dziś zrobiony!", "To był dobry dzień pracy."],
  lifted: ["Lecimy!", "Trzymam się!", "O, przeprowadzka!"],
  landed: ["Tu mi dobrze.", "Ładny róg.", "O, stąd lepiej widać."],
  woken: ["Nie śpię, nie śpię.", "Tylko oczy mi odpoczywały."],
  late: ["Późno już. Może ostatnia runda?", "Jutro też jest dzień."],
  wish: ["Taka godzina! Pomyśl życzenie."],
  "egg-hint": ["Coś kolorowego leży na wzgórzu…", "Widzisz tę pisankę?"],
  "egg-found": ["Pisanka! Do kolekcji.", "Jest! Jutro poszukamy następnej."],
  "star-hint": ["Widzisz pierwszą gwiazdkę?"],
  star: ["Złapana! Pomyśl życzenie."],
};

const PETTING: Record<CompanionKind, string[]> = {
  cat: ["Mrrr…", "Tu, za uchem.", "Jeszcze.", "Mrau."],
  fox: ["Hi, hi!", "Ogon też lubi głaski.", "Miło!"],
  owl: ["Hu, hu!", "Puch do usług.", "Mądra przerwa."],
  capybara: ["Spokojnie…", "Wszystko będzie dobrze.", "Mandarynkę?"],
  bunny: ["Kic!", "Uszka też?", "Marchewkę?"],
};

function pick(lines: string[], previous: string | null, random: () => number) {
  const fresh = lines.length > 1 ? lines.filter((line) => line !== previous) : lines;
  return fresh[Math.floor(random() * fresh.length)];
}

/** A line for the moment, never the same one twice in a row. */
export function lineFor(
  cue: CompanionCue,
  previous: string | null = null,
  random: () => number = Math.random,
): string {
  return pick(LINES[cue], previous, random);
}

export function pettingLine(
  kind: CompanionKind,
  previous: string | null = null,
  random: () => number = Math.random,
): string {
  return pick(PETTING[kind], previous, random);
}

export function greetingCue(date: Date): CompanionCue {
  const hour = date.getHours();
  if (hour < 5 || hour >= 23) return "night";
  if (hour < 11) return "morning";
  return hour < 18 ? "day" : "evening";
}
