import { useEffect, useMemo, useRef, useState } from "react";
import { Lightbulb, Link2, Search, SendHorizontal, X } from "lucide-react";
import type { Inspiration, ProjectBlock, UpdateInspirationInput } from "../mygo";
import {
  SOURCE_LABELS,
  estimateCardWeight,
  findLink,
  searchableText,
  sourceOf,
  type InspirationSource,
} from "../lib/inspirations";
import { InspirationCard } from "./InspirationCard";

type SourceFilter = "all" | InspirationSource;
type StatusFilter = "all" | "todo" | "tried";

const SOURCE_ORDER: InspirationSource[] = ["github", "x", "link", "text"];
const STATUS_OPTIONS: { key: StatusFilter; label: string }[] = [
  { key: "all", label: "全部" },
  { key: "todo", label: "想试试" },
  { key: "tried", label: "已试过" },
];

/** Columns of the card wall for a given width. */
function columnCountFor(width: number): number {
  if (width < 620) return 1;
  if (width < 980) return 2;
  if (width < 1400) return 3;
  return 4;
}

function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return Boolean(
    el &&
      (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable),
  );
}

interface InspirationBoardProps {
  inspirations: Inspiration[];
  blocks: ProjectBlock[];
  isDark: boolean;
  highlightedId: string | null;
  onCreate: (text: string) => Promise<void>;
  onUpdate: (input: UpdateInspirationInput) => Promise<void>;
  onDelete: (id: string) => void;
  onRefresh: (id: string) => Promise<void>;
  onOpen: (url: string) => void;
  onPlanTask: (id: string, blockId: string) => Promise<void>;
}

/** The inspiration collection ("灵感集"): a wall of link cards and ideas. */
export function InspirationBoard({
  inspirations,
  blocks,
  isDark,
  highlightedId,
  onCreate,
  onUpdate,
  onDelete,
  onRefresh,
  onOpen,
  onPlanTask,
}: InspirationBoardProps) {
  const [draft, setDraft] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [query, setQuery] = useState("");
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [columnCount, setColumnCount] = useState(3);
  const wallRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = wallRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setColumnCount(columnCountFor(entry.contentRect.width));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const submit = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    try {
      await onCreate(trimmed);
      setDraft("");
    } finally {
      setSubmitting(false);
    }
  };

  // Pasting a link anywhere on the board (outside a text field) collects it.
  const submitRef = useRef(submit);
  submitRef.current = submit;
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (isTypingTarget(e.target)) return;
      const text = e.clipboardData?.getData("text/plain") ?? "";
      if (!findLink(text)) return;
      e.preventDefault();
      void submitRef.current(text);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);

  const sourceCounts = useMemo(() => {
    const counts: Record<InspirationSource, number> = { github: 0, x: 0, link: 0, text: 0 };
    for (const insp of inspirations) counts[sourceOf(insp)] += 1;
    return counts;
  }, [inspirations]);

  const usedTags = useMemo(() => {
    const seen = new Map<string, string>();
    for (const insp of inspirations) {
      for (const tag of insp.tags) {
        if (!seen.has(tag.toLowerCase())) seen.set(tag.toLowerCase(), tag);
      }
    }
    return [...seen.values()];
  }, [inspirations]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return inspirations
      .filter((insp) => {
        if (sourceFilter !== "all" && sourceOf(insp) !== sourceFilter) return false;
        if (statusFilter === "todo" && insp.tried) return false;
        if (statusFilter === "tried" && !insp.tried) return false;
        if (
          tagFilter &&
          !insp.tags.some((t) => t.toLowerCase() === tagFilter.toLowerCase())
        ) {
          return false;
        }
        return !q || searchableText(insp).includes(q);
      })
      .sort((a, b) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
        return b.createdAt.localeCompare(a.createdAt);
      });
  }, [inspirations, query, sourceFilter, statusFilter, tagFilter]);

  // Each card goes to the shortest column so far: the wall stays balanced and
  // still reads newest-first from the top.
  const columns = useMemo(() => {
    const cols: Inspiration[][] = Array.from({ length: columnCount }, () => []);
    const weights = new Array<number>(columnCount).fill(0);
    for (const insp of visible) {
      let target = 0;
      for (let i = 1; i < columnCount; i++) {
        if ((weights[i] ?? 0) < (weights[target] ?? 0)) target = i;
      }
      cols[target]?.push(insp);
      weights[target] = (weights[target] ?? 0) + estimateCardWeight(insp);
    }
    return cols;
  }, [visible, columnCount]);

  const filtering =
    Boolean(query.trim()) ||
    sourceFilter !== "all" ||
    statusFilter !== "all" ||
    tagFilter !== null;

  const toggleTag = (tag: string) =>
    setTagFilter((curr) => (curr?.toLowerCase() === tag.toLowerCase() ? null : tag));

  const chip = (active: boolean) => ({
    background: active ? "var(--text-primary)" : "var(--bg-surface)",
    borderColor: active ? "var(--text-primary)" : "var(--border-hairline)",
    color: active ? "var(--bg-canvas)" : "var(--text-secondary)",
  });

  return (
    <main className="flex-1 min-w-0 h-full overflow-y-auto px-5 py-3.5 space-y-3">
      {/* Composer */}
      <div
        className="flex items-center gap-2 rounded-2xl border pl-3.5 pr-2 py-2 transition-colors focus-within:border-[var(--border-strong)]"
        style={{
          background: "var(--bg-surface)",
          borderColor: "var(--border-hairline)",
          boxShadow: "var(--shadow-card)",
        }}
      >
        <Link2 className="w-4 h-4 shrink-0" style={{ color: "var(--text-muted)" }} />
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void submit(draft);
            }
          }}
          placeholder="粘贴 X / GitHub / 任意网页链接，后面可以写一句备注和 #标签；也可以只写一个想法"
          className="flex-1 min-w-0 text-[13px] bg-transparent outline-none placeholder:text-[var(--text-muted)]"
          style={{ color: "var(--text-primary)" }}
        />
        <button
          type="button"
          onClick={() => void submit(draft)}
          disabled={!draft.trim() || submitting}
          className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium transition-opacity disabled:opacity-35 hover:opacity-90"
          style={{ background: "var(--text-primary)", color: "var(--bg-canvas)" }}
        >
          <SendHorizontal className="w-3 h-3" />
          <span>收藏</span>
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSourceFilter("all")}
            className="px-2 py-0.5 rounded-full text-[11.5px] font-medium border transition-all"
            style={chip(sourceFilter === "all")}
          >
            全部 {inspirations.length}
          </button>
          {SOURCE_ORDER.filter((s) => sourceCounts[s] > 0).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSourceFilter((curr) => (curr === s ? "all" : s))}
              className="px-2 py-0.5 rounded-full text-[11.5px] font-medium border transition-all"
              style={chip(sourceFilter === s)}
            >
              {SOURCE_LABELS[s]} {sourceCounts[s]}
            </button>
          ))}

          {usedTags.length > 0 && (
            <span className="mx-0.5 h-3.5 w-px" style={{ background: "var(--border-strong)" }} />
          )}
          {usedTags.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => toggleTag(tag)}
              className="px-2 py-0.5 rounded-full text-[11.5px] font-medium border transition-all"
              style={chip(tagFilter?.toLowerCase() === tag.toLowerCase())}
            >
              #{tag}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div
            className="inline-flex items-center p-0.5 rounded-xl border"
            style={{ background: "var(--bg-subtle)", borderColor: "var(--border-hairline)" }}
            role="group"
            aria-label="按尝试状态筛选"
          >
            {STATUS_OPTIONS.map(({ key, label }) => {
              const active = statusFilter === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setStatusFilter(key)}
                  className="px-2 py-1 rounded-lg text-[11.5px] font-medium transition-all"
                  style={{
                    background: active ? "var(--bg-surface)" : "transparent",
                    color: active ? "var(--text-primary)" : "var(--text-muted)",
                    boxShadow: active ? "var(--shadow-card)" : "none",
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <div
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border w-44"
            style={{ background: "var(--bg-surface)", borderColor: "var(--border-hairline)" }}
          >
            <Search className="w-3.5 h-3.5 shrink-0" style={{ color: "var(--text-muted)" }} />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索灵感…"
              className="w-full text-xs bg-transparent outline-none placeholder:text-[var(--text-muted)]"
              style={{ color: "var(--text-primary)" }}
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="p-0.5 rounded hover:bg-[var(--bg-hover)]"
                style={{ color: "var(--text-muted)" }}
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Card wall */}
      <div ref={wallRef} className="pb-6">
        {visible.length === 0 ? (
          <div
            className="flex flex-col items-center text-center py-16 px-6 text-xs leading-relaxed"
            style={{ color: "var(--text-muted)" }}
          >
            <Lightbulb className="w-7 h-7 mb-3 opacity-60" />
            {filtering ? (
              <span>没有符合筛选条件的灵感</span>
            ) : (
              <>
                <span className="text-[13px] font-medium" style={{ color: "var(--text-secondary)" }}>
                  把网上看到的有趣项目和玩法收进来
                </span>
                <span className="mt-1">
                  复制链接后在这个页面直接按 ⌘V，或粘贴到上方输入框；X 推文和 GitHub
                  仓库会自动生成内容卡片
                </span>
              </>
            )}
          </div>
        ) : (
          <div className="flex items-start gap-3.5">
            {columns.map((col, i) => (
              <div key={i} className="flex-1 min-w-0 flex flex-col gap-3.5">
                {col.map((insp) => (
                  <InspirationCard
                    key={insp.id}
                    inspiration={insp}
                    blocks={blocks}
                    isDark={isDark}
                    highlighted={highlightedId === insp.id}
                    onUpdate={onUpdate}
                    onDelete={onDelete}
                    onRefresh={onRefresh}
                    onOpen={onOpen}
                    onPlanTask={onPlanTask}
                    onClickTag={toggleTag}
                  />
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
