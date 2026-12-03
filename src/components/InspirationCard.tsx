import { useEffect, useRef, useState } from "react";
import {
  Check,
  CheckCircle2,
  Circle,
  ExternalLink,
  Lightbulb,
  ListPlus,
  Loader2,
  Pencil,
  Pin,
  RefreshCw,
  Trash2,
} from "lucide-react";
import type { Inspiration, ProjectBlock, UpdateInspirationInput } from "../mygo";
import { formatNoteTime } from "../lib/dates";
import { SOURCE_ACCENTS, sourceOf } from "../lib/inspirations";
import { BlockChips } from "./BlockChips";
import { LinkPreviewCard } from "./LinkPreviewCard";

interface InspirationCardProps {
  inspiration: Inspiration;
  blocks: ProjectBlock[];
  isDark: boolean;
  highlighted: boolean;
  onUpdate: (input: UpdateInspirationInput) => Promise<void>;
  onDelete: (id: string) => void;
  onRefresh: (id: string) => Promise<void>;
  onOpen: (url: string) => void;
  onPlanTask: (id: string, blockId: string) => Promise<void>;
  onClickTag: (tag: string) => void;
}

export function InspirationCard({
  inspiration: insp,
  blocks,
  isDark,
  highlighted,
  onUpdate,
  onDelete,
  onRefresh,
  onOpen,
  onPlanTask,
  onClickTag,
}: InspirationCardProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(insp.note ?? "");
  const [refreshing, setRefreshing] = useState(false);
  const [planning, setPlanning] = useState(false);
  const [targetBlockId, setTargetBlockId] = useState("");
  const cardRef = useRef<HTMLElement | null>(null);

  const source = sourceOf(insp);
  const hasLink = Boolean(insp.url);

  useEffect(() => {
    if (highlighted) {
      cardRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [highlighted]);

  const patch = (changes: Partial<UpdateInspirationInput>) =>
    onUpdate({
      id: insp.id,
      note: insp.note ?? "",
      tags: insp.tags,
      pinned: Boolean(insp.pinned),
      tried: Boolean(insp.tried),
      ...changes,
    });

  const startEdit = () => {
    setDraft(insp.note ?? "");
    setEditing(true);
    setPlanning(false);
  };

  const saveEdit = async () => {
    const note = draft.trim();
    // A text-only idea is nothing without its note.
    if (!note && !hasLink) return;
    await patch({ note });
    setEditing(false);
  };

  const refresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await onRefresh(insp.id);
    } finally {
      setRefreshing(false);
    }
  };

  const confirmPlan = async () => {
    if (!targetBlockId) return;
    await onPlanTask(insp.id, targetBlockId);
    setPlanning(false);
  };

  return (
    <article
      ref={cardRef}
      className={`surface-card reveal-host rounded-2xl p-3.5 transition-[border-color,box-shadow,opacity] duration-150 hover:border-[var(--border-strong)] ${
        highlighted ? "animate-inspiration-flash" : ""
      }`}
      style={{
        borderColor: insp.pinned ? "var(--pin-border)" : undefined,
        opacity: insp.tried ? 0.8 : 1,
      }}
    >
      {/* Personal note */}
      {editing ? (
        <div className="space-y-2 mb-2.5">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                void saveEdit();
              } else if (e.key === "Escape") {
                setEditing(false);
              }
            }}
            rows={3}
            autoFocus
            placeholder="为什么觉得有意思？想怎么用？支持 #标签"
            className="field !h-auto !py-1.5 !text-[13px] leading-relaxed resize-none"
          />
          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="btn btn-xs"
            >
              取消
            </button>
            <button
              type="button"
              onClick={() => void saveEdit()}
              className="btn btn-xs btn-primary"
            >
              <Check className="w-3 h-3" />
              <span>保存</span>
            </button>
          </div>
        </div>
      ) : insp.note ? (
        <p
          onDoubleClick={startEdit}
          className={`mb-2.5 leading-[1.58] whitespace-pre-wrap break-words ${
            hasLink ? "text-[13px]" : "text-[13.5px]"
          }`}
          style={{ color: "var(--text-primary)" }}
        >
          {!hasLink && (
            <Lightbulb
              className="inline w-3.5 h-3.5 mr-1 -mt-0.5"
              style={{ color: SOURCE_ACCENTS.text }}
            />
          )}
          {insp.note}
        </p>
      ) : null}

      {hasLink && (
        <LinkPreviewCard
          url={insp.url ?? ""}
          source={source}
          preview={insp.preview}
          refreshing={refreshing}
          onOpen={() => onOpen(insp.url ?? "")}
          onRetry={() => void refresh()}
        />
      )}

      {/* Tags */}
      {insp.tags.length > 0 && !editing && (
        <div className="mt-2.5 flex flex-wrap gap-1">
          {insp.tags.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => onClickTag(tag)}
              className="px-1.5 py-0.5 rounded-md text-[11px] font-medium cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
              style={{
                background: "var(--bg-subtle)",
                color: "var(--text-secondary)",
              }}
            >
              #{tag}
            </button>
          ))}
        </div>
      )}

      {/* Footer: status, time and hover actions */}
      <div className="mt-2.5 flex items-center justify-between gap-2 min-h-[24px]">
        <div
          className="flex items-center gap-1.5 text-[11px] min-w-0 tabular-nums"
          style={{ color: "var(--text-muted)" }}
        >
          <button
            type="button"
            onClick={() => void patch({ tried: !insp.tried })}
            className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-medium cursor-pointer transition-opacity hover:opacity-85"
            style={{
              background: insp.tried
                ? "var(--tone-future-bg)"
                : "var(--tone-past-bg)",
              color: insp.tried
                ? "var(--tone-future-ink)"
                : "var(--tone-past-ink)",
            }}
            title={insp.tried ? "标记回「想试试」" : "标记为「已试过」"}
          >
            {insp.tried ? (
              <CheckCircle2 className="w-3 h-3" />
            ) : (
              <Circle className="w-3 h-3" />
            )}
            <span>{insp.tried ? "已试过" : "想试试"}</span>
          </button>
          {insp.pinned && (
            <Pin
              className="w-3 h-3 shrink-0"
              style={{ color: "var(--pin-ink)", fill: "var(--pin-soft)" }}
            />
          )}
          <span className="truncate">{formatNoteTime(insp.createdAt)}</span>
        </div>

        <div className="reveal-on-hover flex items-center gap-0.5">
          {hasLink && (
            <button
              type="button"
              onClick={() => onOpen(insp.url ?? "")}
              className="btn btn-xs btn-icon"
              title="在浏览器中打开"
              aria-label="在浏览器中打开"
            >
              <ExternalLink className="w-3 h-3" />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setTargetBlockId(blocks[0]?.id ?? "");
              setPlanning((v) => !v);
              setEditing(false);
            }}
            className="btn btn-xs btn-icon"
            style={{ color: "var(--accent-ink)" }}
            title="安排到今日任务去试试"
            aria-label="安排到今日任务"
          >
            <ListPlus className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => void patch({ pinned: !insp.pinned })}
            className="btn btn-xs btn-icon"
            style={{
              color: insp.pinned ? "var(--pin-ink)" : "var(--text-muted)",
            }}
            title={insp.pinned ? "取消置顶" : "置顶"}
            aria-label={insp.pinned ? "取消置顶" : "置顶"}
          >
            <Pin className="w-3 h-3" />
          </button>
          {hasLink && (
            <button
              type="button"
              onClick={() => void refresh()}
              disabled={refreshing}
              className="btn btn-xs btn-icon"
              title="重新获取内容卡片"
              aria-label="重新获取内容卡片"
            >
              {refreshing ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <RefreshCw className="w-3 h-3" />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={startEdit}
            className="btn btn-xs btn-icon"
            title={insp.note ? "编辑备注" : "添加备注"}
            aria-label={insp.note ? "编辑备注" : "添加备注"}
          >
            <Pencil className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(insp.id)}
            className="btn btn-xs btn-icon btn-danger"
            title="删除"
            aria-label="删除灵感"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Plan a task to try it */}
      {planning && (
        <div
          className="mt-2.5 pt-2.5 border-t space-y-2.5 animate-fade-slide"
          style={{ borderColor: "var(--border-hairline)" }}
        >
          <div
            className="text-[11.5px] font-medium"
            style={{ color: "var(--text-secondary)" }}
          >
            加入今天的哪个色块？任务完成后会自动标记为「已试过」
          </div>
          <BlockChips
            blocks={blocks}
            selectedId={targetBlockId}
            isDark={isDark}
            onSelect={setTargetBlockId}
          />
          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setPlanning(false)}
              className="btn btn-xs"
            >
              取消
            </button>
            <button
              type="button"
              onClick={() => void confirmPlan()}
              disabled={!targetBlockId}
              className="btn btn-xs btn-primary"
            >
              加入今日任务
            </button>
          </div>
        </div>
      )}
    </article>
  );
}
