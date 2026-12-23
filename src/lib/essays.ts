import type { Essay } from "../mygo";

const WORD_PATTERN =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]|(?:(?![\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}])[\p{L}\p{Nd}])+/gu;

/** Each CJK character is one word, each run of other letters or digits is one (as CountWords in Go). */
export function countWords(text: string): number {
  return text.match(WORD_PATTERN)?.length ?? 0;
}

/** Non-empty lines without their Markdown line markers. */
function plainLines(content: string): string[] {
  return content
    .split("\n")
    .map((l) => l.replace(/^\s*(?:[#>-]+\s*)*(?:\[[ xX]\]\s*)?/, "").trim())
    .filter(Boolean);
}

/** What an essay is called in lists: its title, else its first line of text. */
export function essayTitle(e: Pick<Essay, "title" | "content">): string {
  return e.title.trim() || plainLines(e.content)[0]?.slice(0, 30) || "未命名随笔";
}

export function essayExcerpt(e: Essay): string {
  const lines = plainLines(e.content.slice(0, 400));
  return (e.title.trim() ? lines : lines.slice(1)).join(" ").slice(0, 80);
}

export function isBlankEssay(e: Essay): boolean {
  return !e.title.trim() && !e.content.trim() && e.materials.length === 0;
}

/** Pinned first, then the most recently edited. */
export function sortEssays(essays: Essay[]): Essay[] {
  return [...essays].sort((a, b) => {
    if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

export function searchableEssayText(e: Essay): string {
  return [e.title, e.content, e.tags.join(" "), ...e.materials.map((m) => m.content)]
    .join("\n")
    .toLowerCase();
}

// ---- Where the writer left off. Only a convenience, so storage errors are ignored. ----

const CURRENT_KEY = "schednautix:essay-current";
const PLACES_KEY = "schednautix:essay-places";
const MAX_PLACES = 50;

export interface EssayPlace {
  caret: number;
  scroll: number;
}

export function loadCurrentEssayId(): string | null {
  try {
    return window.localStorage.getItem(CURRENT_KEY);
  } catch {
    return null;
  }
}

export function storeCurrentEssayId(id: string): void {
  try {
    window.localStorage.setItem(CURRENT_KEY, id);
  } catch {
    /* see above */
  }
}

function loadPlaces(): [string, EssayPlace][] {
  try {
    const raw: unknown = JSON.parse(
      window.localStorage.getItem(PLACES_KEY) ?? "[]",
    );
    return Array.isArray(raw) ? (raw as [string, EssayPlace][]) : [];
  } catch {
    return [];
  }
}

export function loadEssayPlace(id: string): EssayPlace | null {
  return loadPlaces().find(([key]) => key === id)?.[1] ?? null;
}

export function storeEssayPlace(id: string, place: EssayPlace): void {
  try {
    const others = loadPlaces().filter(([key]) => key !== id);
    window.localStorage.setItem(
      PLACES_KEY,
      JSON.stringify([[id, place], ...others].slice(0, MAX_PLACES)),
    );
  } catch {
    /* see above */
  }
}
