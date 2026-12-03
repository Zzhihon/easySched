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
      (el.tagName === "INPUT" ||
        el.tagName === "TEXTAREA" ||
        el.isContentEditable),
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
    const counts: Record<InspirationSource, number> = {
      github: 0,
      x: 0,
      link: 0,
      text: 0,
    };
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
        if (sourceFilter !== "all" && sourceOf(insp) !== sourceFilter)
          return false;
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

  // Each card goes to the shortest column so far: balanced and newest-first.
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
    setTagFilter((curr) =>
      curr?.toLowerCase() === tag.toLowerCase() ? null : tag,
    );

  return (
    <main className="flex-1 min-w-0 h-full overflow-y-auto px-5 py-4 space-y-3.5">
      {/* Capture bar */}
      <div className="surface-card flex items-center gap-2.5 rounded-2xl pl-3.5 pr-2 py-2 transition-shadow focus-within:border-[var(--accent-ink)] focus-within:ring-2 focus-within:ring-[var(--accent-soft)]">
        <Link2
          className="w-4 h-4 shrink-0"
          style={{ color: "var(--accent-ink)" }}
        />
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
          placeholder="粘贴 X / GitHub / 任意网页链接，后面可写备注和 #标签；也可以只写一个想法"
          className="flex-1 min-w-0 text-[13px] bg-transparent outline-none placeholder:text-[var(--text-muted)]"
          style={{ color: "var(--text-primary)" }}
        />
        {!draft.trim() && (
          <span
            className="hidden sm:inline-flex items-center gap-1 text-[11px] shrink-0 mr-0.5"
            style={{ color: "var(--text-muted)" }}
            title="在本页面任意位置按 ⌘V 即可自动收藏剪贴板中的链接"
          >
            <kbd className="kbd">⌘V</kbd>
            <span>快贴</span>
          </span>
        )}
        <button
          type="button"
          onClick={() => void submit(draft)}
          disabled={!draft.trim() || submitting}
          className="btn btn-sm btn-primary shrink-0"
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
            aria-pressed={sourceFilter === "all"}
            className="chip tabular-nums"
          >
            全部 {inspirations.length}
          </button>
          {SOURCE_ORDER.filter((s) => sourceCounts[s] > 0).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() =>
                setSourceFilter((curr) => (curr === s ? "all" : s))
              }
              aria-pressed={sourceFilter === s}
              className="chip tabular-nums"
            >
              {SOURCE_LABELS[s]} {sourceCounts[s]}
            </button>
          ))}

          {usedTags.length > 0 && (
            <span
              className="mx-0.5 h-3.5 w-px"
              style={{ background: "var(--border-hairline)" }}
              aria-hidden
            />
          )}
          {usedTags.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => toggleTag(tag)}
              aria-pressed={tagFilter?.toLowerCase() === tag.toLowerCase()}
              className="chip"
            >
              #{tag}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div
            className="segmented"
            role="group"
            aria-label="按尝试状态筛选"
          >
            {STATUS_OPTIONS.map(({ key, label }) => (
              <button
                key={key}
                type="button"
                aria-pressed={statusFilter === key}
                onClick={() => setStatusFilter(key)}
                className="segmented-item"
              >
                {label}
              </button>
            ))}
          </div>

          <div className="search-field w-44">
            <Search
              className="w-3.5 h-3.5 shrink-0"
              style={{ color: "var(--text-muted)" }}
            />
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
                className="p-0.5 rounded cursor-pointer hover:bg-[var(--bg-hover)]"
                style={{ color: "var(--text-muted)" }}
                aria-label="清空搜索"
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
            <div
              className="w-11 h-11 rounded-2xl flex items-center justify-center mb-3.5"
              style={{ background: "var(--bg-subtle)" }}
            >
              <Lightbulb
                className="w-5 h-5"
                style={{ color: "var(--pin-ink)" }}
              />
            </div>
            {filtering ? (
              <span>没有符合筛选条件的灵感</span>
            ) : (
              <>
                <span
                  className="text-[13.5px] font-semibold"
                  style={{ color: "var(--text-primary)" }}
                >
                  把网上看到的有趣项目和玩法收进来
                </span>
                <span className="mt-1.5 inline-flex flex-wrap items-center justify-center gap-1">
                  <span>复制链接后在这个页面直接按</span>
                  <kbd className="kbd">⌘V</kbd>
                  <span>，或粘贴到上方输入框；X 推文和 GitHub 仓库会自动生成内容卡片</span>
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
