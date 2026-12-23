import { useEffect, useMemo, useState } from "react";
import { Layers, Pin, Search, X } from "lucide-react";
import type { Essay } from "../mygo";
import { formatNoteTime } from "../lib/dates";
import {
  countWords,
  essayExcerpt,
  essayTitle,
  searchableEssayText,
  sortEssays,
} from "../lib/essays";
import type { EssayActions } from "../lib/useEssayActions";
import { EssayEditor } from "./EssayEditor";

/** Below this width the materials open over the text, so they start closed. */
const WIDE_WINDOW = "(min-width: 1024px)";

interface EssayBoardProps {
  essays: Essay[];
  actions: EssayActions;
  onOpenLink: (url: string) => void;
}

/** Essays and long memos: the list on the left, the page being written on the right. */
export function EssayBoard({ essays, actions, onOpenLink }: EssayBoardProps) {
  const [query, setQuery] = useState("");
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [materialsOpen, setMaterialsOpen] = useState(
    () => window.matchMedia(WIDE_WINDOW).matches,
  );

  const sorted = useMemo(() => sortEssays(essays), [essays]);
  const tags = useMemo(
    () => [...new Set(sorted.flatMap((e) => e.tags))],
    [sorted],
  );
  // A tag removed from its last essay can no longer be switched off by hand.
  const activeTag = tagFilter && tags.includes(tagFilter) ? tagFilter : null;
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sorted.filter(
      (e) =>
        (!activeTag || e.tags.includes(activeTag)) &&
        (!q || searchableEssayText(e).includes(q)),
    );
  }, [sorted, query, activeTag]);

  const current = essays.find((e) => e.id === actions.currentId) ?? sorted[0];
  const { currentId, select } = actions;
  // Settle on the fallback, so that a reordered list cannot swap the page being written.
  useEffect(() => {
    if (current && current.id !== currentId) select(current.id);
  }, [current, currentId, select]);

  return (
    <div className="relative flex-1 min-h-0 flex overflow-hidden">
      <aside
        className="w-[232px] lg:w-[264px] shrink-0 h-full flex flex-col border-r"
        style={{
          borderColor: "var(--border-hairline)",
          background: "var(--bg-sidebar)",
        }}
      >
        <div className="px-3 pt-3 pb-2 space-y-2">
          <div className="search-field">
            <Search
              className="w-3.5 h-3.5 shrink-0"
              style={{ color: "var(--text-muted)" }}
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索随笔和素材…"
              aria-label="搜索随笔和素材"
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
          {tags.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 pr-3 [mask-image:linear-gradient(to_right,black_calc(100%-16px),transparent)]">
              {tags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  aria-pressed={activeTag === tag}
                  onClick={() => setTagFilter(activeTag === tag ? null : tag)}
                  className="chip shrink-0"
                >
                  #{tag}
                </button>
              ))}
            </div>
          )}
        </div>

        <nav
          className="flex-1 overflow-y-auto px-2 pb-4 space-y-0.5"
          aria-label="随笔列表"
        >
          {visible.length === 0 && (
            <p
              className="text-center py-10 px-4 text-xs leading-relaxed"
              style={{ color: "var(--text-muted)" }}
            >
              {essays.length > 0 ? "没有匹配的随笔" : "还没有随笔"}
            </p>
          )}
          {visible.map((e) => {
            const active = e.id === current?.id;
            const waiting = e.materials.filter((m) => !m.used).length;
            const excerpt = essayExcerpt(e);
            return (
              <button
                key={e.id}
                type="button"
                aria-current={active || undefined}
                onClick={() => select(e.id)}
                className="block w-full text-left rounded-xl px-3 py-2.5 cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                style={
                  active
                    ? {
                        background: "var(--bg-surface)",
                        boxShadow:
                          "inset 0 0 0 1px var(--border-hairline), inset 0 1px 0 var(--surface-highlight), var(--shadow-xs)",
                      }
                    : undefined
                }
              >
                <span className="flex items-center gap-1.5">
                  {e.pinned && (
                    <Pin
                      className="w-3 h-3 shrink-0"
                      style={{ color: "var(--pin-ink)", fill: "var(--pin-soft)" }}
                      aria-label="已置顶"
                    />
                  )}
                  <span
                    className="truncate text-[13.5px] font-semibold leading-snug"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {essayTitle(e)}
                  </span>
                </span>
                {excerpt && (
                  <span
                    className="mt-0.5 block truncate text-[12px]"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    {excerpt}
                  </span>
                )}
                <span
                  className="mt-1 flex items-center gap-1.5 text-[11px] tabular-nums"
                  style={{ color: "var(--text-muted)" }}
                >
                  <span>{formatNoteTime(e.updatedAt)}</span>
                  <span>·</span>
                  <span>{countWords(e.content).toLocaleString()} 字</span>
                  {waiting > 0 && (
                    <span
                      className="ml-auto inline-flex items-center gap-1"
                      title={`${waiting} 条素材还没用上`}
                    >
                      <Layers className="w-3 h-3" />
                      {waiting}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </nav>
      </aside>

      {current ? (
        <EssayEditor
          key={current.id}
          essay={current}
          actions={actions}
          materialsOpen={materialsOpen}
          onToggleMaterials={() => setMaterialsOpen((v) => !v)}
          onOpenLink={onOpenLink}
        />
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center gap-2 px-8 text-center">
          <p
            className="text-[14px] font-semibold"
            style={{ color: "var(--text-primary)" }}
          >
            写点长的
          </p>
          <p
            className="max-w-[300px] text-xs leading-relaxed"
            style={{ color: "var(--text-muted)" }}
          >
            备忘、随笔、年度总结都可以。点右上角「新建随笔」开始，写到一半随时离开，下次接着写。
          </p>
        </div>
      )}
    </div>
  );
}
