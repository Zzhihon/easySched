import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { flushSync } from "react-dom";
import { Download, Layers, Pin, Trash2, X } from "lucide-react";
import type { Essay, EssayMaterial } from "../mygo";
import {
  countWords,
  loadEssayPlace,
  storeEssayPlace,
} from "../lib/essays";
import { Markdown, toggleCheckLine } from "../lib/markdown";
import type { EssayActions } from "../lib/useEssayActions";
import { useEssayDraft, type SaveState } from "../lib/useEssayDraft";
import { EssayMaterials } from "./EssayMaterials";

const SAVE_LABELS: Record<SaveState, string> = {
  saved: "已保存",
  saving: "保存中…",
  error: "保存失败，正在重试",
};

/** The text itself. Opens where the writer left off and remembers the place on leaving. */
function WritingArea({
  essayId,
  value,
  autoFocus,
  areaRef,
  onChange,
}: {
  essayId: string;
  value: string;
  autoFocus: boolean;
  areaRef: RefObject<HTMLTextAreaElement | null>;
  onChange: (value: string) => void;
}) {
  const savePlace = (el: HTMLTextAreaElement) =>
    storeEssayPlace(essayId, { caret: el.selectionEnd, scroll: el.scrollTop });

  // Layout effect: on cleanup the element is still in the page, so its scroll
  // position can still be read.
  useLayoutEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    const place = loadEssayPlace(essayId);
    const caret = place?.caret ?? el.value.length;
    el.setSelectionRange(caret, caret);
    if (autoFocus) el.focus({ preventScroll: true });
    el.scrollTop = place?.scroll ?? el.scrollHeight;
    return () => savePlace(el);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [essayId]);

  return (
    <textarea
      ref={areaRef}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onBlur={(e) => savePlace(e.currentTarget)}
      placeholder="想到哪写到哪，会自动保存。&#10;需要排版时用 # 标题、- 列表、- [ ] 待办。"
      aria-label="正文"
      className="essay-page essay-text flex-1 min-h-0 w-full pt-5 pb-24 bg-transparent outline-none resize-none placeholder:text-[var(--text-muted)]"
    />
  );
}

interface EssayEditorProps {
  essay: Essay;
  actions: EssayActions;
  materialsOpen: boolean;
  onToggleMaterials: () => void;
  onOpenLink: (url: string) => void;
}

/** Writes one essay. Key it by essay id: each essay gets its own draft. */
export function EssayEditor({
  essay,
  actions,
  materialsOpen,
  onToggleMaterials,
  onOpenLink,
}: EssayEditorProps) {
  const { draft, edit, saveState, flush, discard } = useEssayDraft(
    essay,
    actions.save,
    actions.keepConflictCopy,
    actions.recoverUnsaved,
  );
  const [reading, setReading] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [tagInput, setTagInput] = useState("");
  const areaRef = useRef<HTMLTextAreaElement | null>(null);
  // Decided once: a new essay starts at its title, any other in its text.
  const [startsAtTitle] = useState(() => !essay.title && !essay.content);

  const waitingCount = essay.materials.filter((m) => !m.used).length;

  const addTag = () => {
    const tag = tagInput.trim().replace(/^#+/, "");
    setTagInput("");
    if (tag && !draft.tags.some((t) => t.toLowerCase() === tag.toLowerCase())) {
      edit({ tags: [...draft.tags, tag] });
    }
  };

  const insertMaterial = (m: EssayMaterial) => {
    if (reading) flushSync(() => setReading(false));
    const el = areaRef.current;
    if (!el) return;
    // After the paragraph line being written, never in the middle of a sentence.
    const text = el.value;
    const lineEnd = text.indexOf("\n", el.selectionEnd);
    const at = lineEnd < 0 ? text.length : lineEnd;
    const before = text.slice(0, at);
    const after = text.slice(at);
    const lead = !before.trim() ? "" : before.endsWith("\n") ? "\n" : "\n\n";
    const trail = after.trim() && !after.startsWith("\n\n") ? "\n" : "";
    const piece = lead + m.content + trail;
    el.focus();
    el.setSelectionRange(at, at);
    // Deprecated, but the only way to insert text that ⌘Z can take back.
    if (!document.execCommand("insertText", false, piece)) {
      edit({ content: before + piece + after });
    }
    void actions.setMaterialUsed(essay.id, m.id, true);
  };

  return (
    <>
      <section className="flex-1 min-w-0 h-full flex flex-col">
        <div className="shrink-0 h-12 px-4 flex items-center gap-1">
          <div className="segmented" role="group" aria-label="显示方式">
            {[
              { label: "写作", value: false },
              { label: "阅读", value: true },
            ].map((o) => (
              <button
                key={o.label}
                type="button"
                aria-pressed={reading === o.value}
                onClick={() => setReading(o.value)}
                className="segmented-item"
              >
                {o.label}
              </button>
            ))}
          </div>
          <span
            className="ml-2 mr-auto min-w-0 truncate text-[11.5px] tabular-nums"
            style={{
              color:
                saveState === "error"
                  ? "var(--danger-ink)"
                  : "var(--text-muted)",
            }}
            role="status"
          >
            {countWords(draft.content).toLocaleString()} 字 ·{" "}
            {SAVE_LABELS[saveState]}
          </span>

          {confirmDelete ? (
            <>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="btn btn-sm"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => {
                  discard();
                  void actions.remove(essay.id);
                }}
                className="btn btn-sm btn-danger-solid"
              >
                删除整篇
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => void actions.togglePin(essay.id)}
                className="btn btn-sm btn-icon"
                style={essay.pinned ? { color: "var(--pin-ink)" } : undefined}
                title={essay.pinned ? "取消置顶" : "置顶"}
                aria-label={essay.pinned ? "取消置顶" : "置顶"}
              >
                <Pin className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() =>
                  void flush().then(() => actions.exportMarkdown(essay.id))
                }
                className="btn btn-sm btn-icon"
                title="导出为 Markdown 文件"
                aria-label="导出为 Markdown 文件"
              >
                <Download className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="btn btn-sm btn-icon btn-danger"
                title="删除随笔"
                aria-label="删除随笔"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-pressed={materialsOpen}
                onClick={onToggleMaterials}
                className="btn btn-sm"
                style={
                  materialsOpen ? { color: "var(--accent-ink)" } : undefined
                }
                title={materialsOpen ? "收起素材栏" : "展开素材栏"}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>素材</span>
                {waitingCount > 0 && (
                  <span className="count-badge">{waitingCount}</span>
                )}
              </button>
            </>
          )}
        </div>

        <div className="essay-page shrink-0 pt-3">
          <input
            type="text"
            value={draft.title}
            onChange={(e) => edit({ title: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                e.preventDefault();
                areaRef.current?.focus();
              }
            }}
            autoFocus={startsAtTitle}
            placeholder="标题"
            aria-label="标题"
            className="font-display w-full text-[24px] font-semibold leading-tight bg-transparent outline-none placeholder:text-[var(--text-muted)]"
            style={{ color: "var(--text-primary)" }}
          />
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {draft.tags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() =>
                  edit({ tags: draft.tags.filter((t) => t !== tag) })
                }
                className="chip group !h-[22px] !text-[11px]"
                title={`移除标签 #${tag}`}
              >
                #{tag}
                <X className="w-2.5 h-2.5 opacity-40 group-hover:opacity-100" />
              </button>
            ))}
            <input
              type="text"
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
                if (e.key === "Enter") {
                  e.preventDefault();
                  addTag();
                } else if (e.key === "Backspace" && !tagInput) {
                  edit({ tags: draft.tags.slice(0, -1) });
                }
              }}
              onBlur={addTag}
              placeholder="+ 标签"
              aria-label="添加标签"
              className="h-[22px] w-24 text-[11.5px] bg-transparent outline-none placeholder:text-[var(--text-muted)]"
              style={{ color: "var(--text-secondary)" }}
            />
          </div>
        </div>

        {reading ? (
          <div className="essay-page flex-1 min-h-0 overflow-y-auto pt-5 pb-24">
            {draft.content.trim() ? (
              <Markdown
                text={draft.content}
                onOpenLink={onOpenLink}
                onToggleCheck={(line) =>
                  edit({ content: toggleCheckLine(draft.content, line) })
                }
              />
            ) : (
              <p className="essay-text" style={{ color: "var(--text-muted)" }}>
                还没有正文
              </p>
            )}
          </div>
        ) : (
          <WritingArea
            essayId={essay.id}
            value={draft.content}
            autoFocus={!startsAtTitle}
            areaRef={areaRef}
            onChange={(content) => edit({ content })}
          />
        )}
      </section>

      {materialsOpen && (
        <EssayMaterials
          materials={essay.materials}
          onAdd={(content) => actions.addMaterial(essay.id, content)}
          onUpdate={(id, content) =>
            actions.updateMaterial(essay.id, id, content)
          }
          onInsert={insertMaterial}
          onSetUsed={(id, used) =>
            void actions.setMaterialUsed(essay.id, id, used)
          }
          onDelete={(id) => void actions.removeMaterial(essay.id, id)}
          onClose={onToggleMaterials}
        />
      )}
    </>
  );
}
