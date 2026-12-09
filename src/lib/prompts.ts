import type { Prompt } from "../mygo";

export interface PromptVar {
  name: string;
  defaultValue: string;
}

export type PromptSortMode = "popular" | "recent";

const VAR_PATTERN = /\{\{\s*([^{}:]+?)(?:\s*:\s*([^{}]+?))?\s*\}\}/g;

/**
 * Extracts unique `{{var}}` and `{{var:default}}` placeholders in order of
 * first appearance inside a prompt body.
 */
export function extractPromptVars(content: string): PromptVar[] {
  const seen = new Map<string, PromptVar>();
  const re = new RegExp(VAR_PATTERN.source, "g");
  let match: RegExpExecArray | null;
  while ((match = re.exec(content)) !== null) {
    const name = match[1]?.trim() ?? "";
    const defaultValue = match[2]?.trim() ?? "";
    if (!name) continue;
    const existing = seen.get(name);
    if (!existing) {
      seen.set(name, { name, defaultValue });
    } else if (!existing.defaultValue && defaultValue) {
      existing.defaultValue = defaultValue;
    }
  }
  return [...seen.values()];
}

/**
 * Replaces `{{var}}` / `{{var:default}}` placeholders with supplied values,
 * falling back to defaultValue or keeping the original token when empty.
 */
export function renderPrompt(
  content: string,
  values: Record<string, string>,
): string {
  const defaults = new Map(
    extractPromptVars(content)
      .filter((v) => v.defaultValue)
      .map((v) => [v.name, v.defaultValue]),
  );
  const re = new RegExp(VAR_PATTERN.source, "g");
  return content.replace(re, (full, rawName: string, rawDef?: string) => {
    const name = rawName.trim();
    const typed = values[name];
    if (typed !== undefined && typed.trim() !== "") {
      return typed;
    }
    const def = rawDef?.trim() || defaults.get(name);
    if (def) return def;
    return full;
  });
}

export type PromptToken =
  | { kind: "text"; text: string }
  | { kind: "var"; name: string; display: string; filled: boolean };

/** Splits prompt content into text & variable spans for safe highlighted rendering. */
export function tokenizePrompt(
  content: string,
  values: Record<string, string>,
): PromptToken[] {
  const out: PromptToken[] = [];
  const re = new RegExp(VAR_PATTERN.source, "g");
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(content)) !== null) {
    if (match.index > last) {
      out.push({ kind: "text", text: content.slice(last, match.index) });
    }
    const full = match[0];
    const name = match[1]?.trim() ?? "";
    const def = match[2]?.trim() ?? "";
    const typed = values[name];
    const hasTyped = typed !== undefined && typed.trim() !== "";
    out.push({
      kind: "var",
      name,
      display: hasTyped ? typed : def || full,
      filled: hasTyped || Boolean(def),
    });
    last = match.index + full.length;
  }
  if (last < content.length) {
    out.push({ kind: "text", text: content.slice(last) });
  }
  return out;
}

export function searchablePromptText(p: Prompt): string {
  return [p.title, p.description, p.content, p.sourceUrl, p.tags.join(" ")]
    .filter(Boolean)
    .join("\n")
    .toLowerCase();
}

export function sortPrompts(
  prompts: Prompt[],
  mode: PromptSortMode,
): Prompt[] {
  return [...prompts].sort((a, b) => {
    if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
    if (mode === "popular") {
      const useDiff = (b.useCount ?? 0) - (a.useCount ?? 0);
      if (useDiff !== 0) return useDiff;
      const lastDiff = (b.lastUsedAt ?? "").localeCompare(a.lastUsedAt ?? "");
      if (lastDiff !== 0) return lastDiff;
    }
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}
