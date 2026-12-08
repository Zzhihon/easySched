import type { DiagramImage, Inspiration, LinkPreview } from "../mygo";

export type InspirationSource = "image" | "github" | "x" | "link" | "text";

export const SOURCE_LABELS: Record<InspirationSource, string> = {
  image: "图解",
  github: "GitHub",
  x: "X",
  link: "网页",
  text: "想法",
};

/** Accent of the bar beside a content card, per source. */
export const SOURCE_ACCENTS: Record<InspirationSource, string> = {
  image: "#4a8f82",
  github: "#8b7fd1",
  x: "#4a9fd8",
  link: "#6fa38a",
  text: "#c9a15a",
};

export function sourceOf(insp: Inspiration): InspirationSource {
  if (
    insp.kind === "image" ||
    insp.kind === "github" ||
    insp.kind === "x" ||
    insp.kind === "text"
  ) {
    return insp.kind;
  }
  return "link";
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
  if (n >= 1_000_000)
    return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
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

/**
 * Returns the ordered list of figures for an inspiration:
 * - For diagram cards, uses `insp.images` (falling back to legacy `preview.imageFile/imageUrl`).
 * - For link cards with a preview image, returns a 1-element list for Lightbox viewing.
 */
export function diagramImagesOf(insp: Inspiration): DiagramImage[] {
  if (insp.images && insp.images.length > 0) {
    return insp.images;
  }
  if (insp.preview.imageFile || insp.preview.imageUrl) {
    return [
      {
        id: "img_cover",
        file: insp.preview.imageFile,
        url: insp.preview.imageUrl,
        caption: insp.preview.title,
        createdAt: insp.createdAt,
      },
    ];
  }
  return [];
}

/** Text an inspiration can be searched by. */
export function searchableText(insp: Inspiration): string {
  const p: LinkPreview = insp.preview;
  const subCaptions = (insp.images ?? []).map((img) => img.caption).filter(Boolean);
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
    subCaptions.join(" "),
  ]
    .filter(Boolean)
    .join("\n")
    .toLowerCase();
}

/** A rough card height in rows, used to balance masonry columns. */
export function estimateCardWeight(insp: Inspiration): number {
  const p = insp.preview;
  let w = 3;
  if (insp.kind === "image") {
    w += 8;
    if (diagramImagesOf(insp).length > 1) w += 2.5;
  }
  if (insp.note) w += 1 + insp.note.length / 40;
  if (insp.kind !== "image" && (p.imageUrl || p.imageFile)) w += 7;
  if (p.title) w += 1;
  if (p.description) w += Math.min(p.description.length / 34, 9);
  if (insp.tags.length > 0) w += 1;
  return w;
}

/** Reads an image File / Blob from clipboard paste or drag-and-drop as base64 Data URL. */
export function readImageFileAsDataURL(
  file: Blob & { name?: string },
): Promise<{ dataUrl: string; mimeType: string; title: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      if (!dataUrl) {
        reject(new Error("无法读取图片内容"));
        return;
      }
      const rawName = file.name ?? "";
      const title = rawName
        ? rawName.replace(/\.[^./\\]+$/, "")
        : "";
      resolve({
        dataUrl,
        mimeType: file.type || "",
        title: title === "image" ? "" : title,
      });
    };
    reader.onerror = () => reject(new Error("读取图片失败"));
    reader.readAsDataURL(file);
  });
}

/** Extracts any image files from a clipboard paste event. */
export function extractClipboardImages(
  data: DataTransfer | null | undefined,
): File[] {
  if (!data) return [];
  const out: File[] = [];
  if (data.items) {
    for (const item of Array.from(data.items)) {
      if (item.kind === "file" && item.type.startsWith("image/")) {
        const f = item.getAsFile();
        if (f) out.push(f);
      }
    }
  }
  if (out.length === 0 && data.files) {
    for (const f of Array.from(data.files)) {
      if (f.type.startsWith("image/")) out.push(f);
    }
  }
  return out;
}
