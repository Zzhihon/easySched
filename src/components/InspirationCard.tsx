import { useEffect, useRef, useState } from "react";
import {
  Check,
  CheckCircle2,
  Circle,
  Copy,
  ExternalLink,
  Image as ImageIcon,
  Lightbulb,
  Link2,
  ListPlus,
  Loader2,
  Maximize2,
  Pencil,
  Pin,
  RefreshCw,
  Trash2,
} from "lucide-react";
import type { Inspiration, ProjectBlock, UpdateInspirationInput } from "../mygo";
import { formatNoteTime } from "../lib/dates";
import {
  SOURCE_ACCENTS,
  displayURL,
  mediaSources,
  sourceOf,
} from "../lib/inspirations";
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
  onZoomImage: (id: string) => void;
  onCopyImage: (id: string) => Promise<void>;
  onPlanTask: (id: string, blockId: string) => Promise<void>;
  onClickTag: (tag: string) => void;
}

function DiagramImage({
  sources,
  alt,
  onClick,
}: {
  sources: string[];
  alt: string;
  onClick: () => void;
}) {
  const [srcIdx, setSrcIdx] = useState(0);
  const key = sources.join("\n");
  useEffect(() => setSrcIdx(0), [key]);
  const src = sources[srcIdx];

  if (!src) {
    return (
      <div
        className="w-full h-36 rounded-xl border flex flex-col items-center justify-center gap-1.5 text-xs"
        style={{
          background: "var(--bg-subtle)",
          borderColor: "var(--border-hairline)",
          color: "var(--text-muted)",
        }}
      >
        <ImageIcon className="w-5 h-5 opacity-60" />
        <span>图片文件已移动或缺失</span>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className="group/diagram relative block w-full overflow-hidden rounded-xl border cursor-zoom-in"
      style={{
        borderColor: "var(--border-hairline)",
        // Light warm paper matte keeps transparent PNG/SVG diagrams crisp in both themes.
        background: "var(--matte-light)",
      }}
      title="点击进入大图缩放查看"
    >
      <img
        src={src}
        alt={alt}
        loading="lazy"
        draggable={false}
        onError={() => setSrcIdx((i) => i + 1)}
        className="block w-full max-h-80 object-contain transition-transform duration-300 group-hover/diagram:scale-[1.015]"
      />
      <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10.5px] font-medium bg-black/62 text-white opacity-0 group-hover/diagram:opacity-100 transition-opacity backdrop-blur-sm">
        <Maximize2 className="w-3 h-3" />
        <span>查看大图</span>
      </span>
    </button>
  );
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
  onZoomImage,
  onCopyImage,
  onPlanTask,
  onClickTag,
}: InspirationCardProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(insp.note ?? "");
  const [refreshing, setRefreshing] = useState(false);
  const [copiedImg, setCopiedImg] = useState(false);
  const [planning, setPlanning] = useState(false);
  const [targetBlockId, setTargetBlockId] = useState("");
  const cardRef = useRef<HTMLElement | null>(null);

  const source = sourceOf(insp);
  const isImage = source === "image";
  const hasLink = Boolean(insp.url);
  const hasLocalImage = Boolean(insp.preview.imageFile);
  const diagramSources = mediaSources(
    insp.preview.imageFile,
    insp.preview.imageUrl,
  );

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
    // A text-only idea is nothing without its note; diagrams and links may have empty notes.
    if (!note && !hasLink && !isImage) return;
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

  const handleCopyImg = async () => {
    await onCopyImage(insp.id);
    setCopiedImg(true);
    window.setTimeout(() => setCopiedImg(false), 1600);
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
      {/* Architecture Diagram / Local Image Card */}
      {isImage && (
        <div className="mb-2.5 space-y-2">
          <DiagramImage
            sources={diagramSources}
            alt={insp.preview.title || insp.note || "架构图解"}
            onClick={() => onZoomImage(insp.id)}
          />
          {insp.preview.title && !insp.note && (
            <div className="flex items-center gap-1.5 text-[12.5px] font-semibold leading-snug">
              <ImageIcon
                className="w-3.5 h-3.5 shrink-0"
                style={{ color: SOURCE_ACCENTS.image }}
              />
              <span
                className="truncate"
                style={{ color: "var(--text-primary)" }}
              >
                {insp.preview.title}
              </span>
            </div>
          )}
        </div>
      )}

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
            placeholder={
              isImage
                ? "写下这张架构图的亮点、适用场景或 #标签"
                : "为什么觉得有意思？想怎么用？支持 #标签"
            }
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
          className={`mb-2 leading-[1.58] whitespace-pre-wrap break-words ${
            hasLink || isImage ? "text-[13px]" : "text-[13.5px]"
          }`}
          style={{ color: "var(--text-primary)" }}
        >
          {!hasLink && !isImage && (
            <Lightbulb
              className="inline w-3.5 h-3.5 mr-1 -mt-0.5"
              style={{ color: SOURCE_ACCENTS.text }}
            />
          )}
          {insp.note}
        </p>
      ) : null}

      {/* Optional source URL chip on a diagram card */}
      {isImage && hasLink && (
        <button
          type="button"
          onClick={() => onOpen(insp.url ?? "")}
          className="mb-2 inline-flex items-center gap-1 max-w-full px-2 py-0.5 rounded-md text-[11px] font-medium cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
          style={{
            background: "var(--bg-subtle)",
            color: "var(--accent-ink)",
          }}
          title={`打开原出处：${insp.url}`}
        >
          <Link2 className="w-3 h-3 shrink-0" />
          <span className="truncate">{displayURL(insp.url ?? "")}</span>
        </button>
      )}

      {/* Link preview card for web/GitHub/X inspirations */}
      {!isImage && hasLink && (
        <LinkPreviewCard
          url={insp.url ?? ""}
          source={source}
          preview={insp.preview}
          refreshing={refreshing}
          onOpen={() => onOpen(insp.url ?? "")}
          onRetry={() => void refresh()}
          onZoomImage={
            insp.preview.imageFile || insp.preview.imageUrl
              ? () => onZoomImage(insp.id)
              : undefined
          }
        />
      )}

      {/* Tags */}
      {insp.tags.length > 0 && !editing && (
        <div className="mt-2 flex flex-wrap gap-1">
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
          {isImage ? (
            <span
              className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-medium"
              style={{
                background: `${SOURCE_ACCENTS.image}1f`,
                color: SOURCE_ACCENTS.image,
              }}
            >
              <ImageIcon className="w-2.5 h-2.5" />
              <span>图解</span>
            </span>
          ) : (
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
          )}
          {insp.pinned && (
            <Pin
              className="w-3 h-3 shrink-0"
              style={{ color: "var(--pin-ink)", fill: "var(--pin-soft)" }}
            />
          )}
          <span className="truncate">{formatNoteTime(insp.createdAt)}</span>
        </div>

        <div className="reveal-on-hover flex items-center gap-0.5">
          {hasLocalImage && (
            <button
              type="button"
              onClick={() => void handleCopyImg()}
              className="btn btn-xs btn-icon"
              style={{
                color: copiedImg ? "var(--success-ink)" : "var(--text-muted)",
              }}
              title="复制原图到剪贴板"
              aria-label="复制原图"
            >
              {copiedImg ? (
                <Check className="w-3 h-3" />
              ) : (
                <Copy className="w-3 h-3" />
              )}
            </button>
          )}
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
            title="安排到今日任务去研究/试试"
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
          {!isImage && hasLink && (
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
            {isImage
              ? "把这张图解加入今天的哪个色块去研读？"
              : "加入今天的哪个色块？任务完成后会自动标记为「已试过」"}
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
