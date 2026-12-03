import type { Inspiration, LinkPreview } from "../mygo";

export type InspirationSource = "github" | "x" | "link" | "text";

export const SOURCE_LABELS: Record<InspirationSource, string> = {
  github: "GitHub",
  x: "X",
  link: "网页",
  text: "想法",
};

/** Accent of the bar beside a content card, per source. */
export const SOURCE_ACCENTS: Record<InspirationSource, string> = {
  github: "#8b7fd1",
  x: "#4a9fd8",
  link: "#6fa38a",
  text: "#c9a15a",
};

export function sourceOf(insp: Inspiration): InspirationSource {
  return insp.kind === "github" || insp.kind === "x" || insp.kind === "text"
    ? insp.kind
    : "link";
}

/**
 * Candidate addresses of a preview image, best first: the copy cached on disk
 * (served by the Go side under the media scheme), then the remote original.
 */
export function mediaSources(file?: string, remote?: string): string[] {
  const out: string[] = [];
  if (file) out.push(`media://localhost/${encodeURIComponent(file)}`);
  if (remote) out.push(remote);
  return out;
}

/** 7463 → "7.5k", 1220843 → "1.2M". */
export function formatCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, "")}k`;
  return String(n);
}

export function formatPublishedDate(iso?: string): string {
  if (!iso) return "";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "";
  return `${dt.getFullYear()}/${dt.getMonth() + 1}/${dt.getDate()}`;
}

/** "github.com/egoist/mygo" — a link without its scheme, for display. */
export function displayURL(url: string): string {
  return url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
}

/** The first http(s) link inside pasted or typed text, if any. */
export function findLink(text: string): string | null {
  return text.match(/https?:\/\/[^\s<>"']+/)?.[0] ?? null;
}

/** Text an inspiration can be searched by. */
export function searchableText(insp: Inspiration): string {
  const p: LinkPreview = insp.preview;
  return [
    insp.url,
    insp.note,
    insp.tags.join(" "),
    p.title,
    p.description,
    p.authorName,
    p.authorHandle,
    p.language,
    p.topics?.join(" "),
  ]
    .filter(Boolean)
    .join("\n")
    .toLowerCase();
}

/** A rough card height in rows, used to balance masonry columns. */
export function estimateCardWeight(insp: Inspiration): number {
  const p = insp.preview;
  let w = 3;
  if (insp.note) w += 1 + insp.note.length / 40;
  if (p.imageUrl || p.imageFile) w += 7;
  if (p.title) w += 1;
  if (p.description) w += Math.min(p.description.length / 34, 9);
  if (insp.tags.length > 0) w += 1;
  return w;
}
