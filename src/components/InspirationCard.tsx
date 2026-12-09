import { useEffect, useRef, useState } from "react";
import {
  Check,
  CheckCircle2,
  Circle,
  ClipboardPaste,
  Copy,
  ExternalLink,
  Image as ImageIcon,
  ImagePlus,
  Lightbulb,
  Link2,
  ListPlus,
  Loader2,
  Maximize2,
  Pencil,
  Pin,
  Plus,
  RefreshCw,
  Star,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type { Inspiration, ProjectBlock, UpdateInspirationInput } from "../mygo";
import { formatNoteTime } from "../lib/dates";
import {
  SOURCE_ACCENTS,
  diagramImagesOf,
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
  selected?: boolean;
  onSelect?: () => void;
  onDeselect?: () => void;
  onPasteClipboard?: () => Promise<void>;
  onUpdate: (input: UpdateInspirationInput) => Promise<void>;
  onDelete: (id: string) => void;
  onRefresh: (id: string) => Promise<void>;
  onOpen: (url: string) => void;
  onZoomImage: (id: string, imageIndex?: number) => void;
  onCopyImage: (id: string, imageId?: string) => Promise<void>;
  onAddSubImages: (id: string, files: File[]) => Promise<void>;
  onPickSubImages: (id: string) => Promise<void>;
  onSetCoverImage: (id: string, imageId: string) => Promise<void>;
  onRemoveImage: (id: string, imageId: string) => Promise<void>;
  onCardDragChange?: (active: boolean) => void;
  onPlanTask: (id: string, blockId: string) => Promise<void>;
  onClickTag: (tag: string) => void;
}

function DiagramImageFrame({
  sources,
  alt,
  selected,
  onSelectOrZoom,
  onZoom,
}: {
  sources: string[];
  alt: string;
  selected: boolean;
  onSelectOrZoom: () => void;
  onZoom: () => void;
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
    <div
      role="button"
      tabIndex={0}
      onClick={onSelectOrZoom}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onZoom();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onZoom();
        }
      }}
      className={`group/diagram relative block w-full overflow-hidden rounded-xl border ${
        selected ? "cursor-zoom-in" : "cursor-pointer"
      }`}
      style={{
        borderColor: "var(--border-hairline)",
        // Light warm paper matte keeps transparent PNG/SVG diagrams crisp in both themes.
        background: "var(--matte-light)",
      }}
      title={
        selected
          ? "已选中：直接按 ⌘V 追加子图，点击查看大图"
          : "点击选中卡片（选中后可直接 ⌘V 追加子图），双击查看大图"
      }
    >
      <img
        src={src}
        alt={alt}
        loading="lazy"
        draggable={false}
        onError={() => setSrcIdx((i) => i + 1)}
        className="block w-full max-h-80 object-contain transition-transform duration-300 group-hover/diagram:scale-[1.015]"
      />
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onZoom();
        }}
        className="absolute right-2 bottom-2 inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10.5px] font-medium bg-black/62 hover:bg-black/78 text-white opacity-0 group-hover/diagram:opacity-100 transition-opacity backdrop-blur-sm cursor-pointer"
        title="进入大图缩放查看"
      >
        <Maximize2 className="w-3 h-3" />
        <span>查看大图</span>
      </button>
    </div>
  );
}

function SubImageThumb({
  sources,
  alt,
  active,
  title,
  onClick,
  onRemove,
}: {
  sources: string[];
  alt: string;
  active: boolean;
  title: string;
  onClick: () => void;
  onRemove?: () => void;
}) {
  const [srcIdx, setSrcIdx] = useState(0);
  const key = sources.join("\n");
  useEffect(() => setSrcIdx(0), [key]);
  const src = sources[srcIdx];

  return (
    <div className="group/thumb relative shrink-0">
      <button
        type="button"
        onClick={onClick}
        className={`block w-[54px] h-[38px] rounded-lg border overflow-hidden cursor-pointer transition-all p-0.5 ${
          active ? "opacity-100" : "opacity-72 hover:opacity-100"
        }`}
        style={{
          background: "var(--matte-light)",
          borderColor: active ? "var(--accent-ink)" : "var(--border-hairline)",
          boxShadow: active ? "0 0 0 2px var(--accent-soft)" : "none",
        }}
        title={title}
        aria-label={title}
        aria-pressed={active}
      >
        {src ? (
          <img
            src={src}
            alt={alt}
            loading="lazy"
            draggable={false}
            onError={() => setSrcIdx((i) => i + 1)}
            className="w-full h-full object-contain rounded-[4px]"
          />
        ) : (
          <span
            className="w-full h-full flex items-center justify-center"
            style={{ color: "var(--text-muted)" }}
          >
            <ImageIcon className="w-3 h-3" />
          </span>
        )}
      </button>
      {onRemove && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          className="absolute -top-1 -right-1 w-4 h-4 rounded-full flex items-center justify-center opacity-0 group-hover/thumb:opacity-100 focus:opacity-100 transition-opacity cursor-pointer shadow-xs"
          style={{
            background: "var(--danger-solid)",
            color: "var(--on-accent)",
          }}
          title="删除这张子图"
          aria-label="删除这张子图"
        >
          <X className="w-2.5 h-2.5" />
        </button>
      )}
    </div>
  );
}

export function InspirationCard({
  inspiration: insp,
  blocks,
  isDark,
  highlighted,
  selected = false,
  onSelect,
  onDeselect,
  onPasteClipboard,
  onUpdate,
  onDelete,
  onRefresh,
  onOpen,
  onZoomImage,
  onCopyImage,
  onAddSubImages,
  onPickSubImages,
  onSetCoverImage,
  onRemoveImage,
  onCardDragChange,
  onPlanTask,
  onClickTag,
}: InspirationCardProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(insp.note ?? "");
  const [refreshing, setRefreshing] = useState(false);
  const [copiedImg, setCopiedImg] = useState(false);
  const [planning, setPlanning] = useState(false);
  const [targetBlockId, setTargetBlockId] = useState("");
  const [activeImgIdx, setActiveImgIdx] = useState(0);
  const [cardDragOver, setCardDragOver] = useState(false);
  const cardDragDepth = useRef(0);
  const cardRef = useRef<HTMLElement | null>(null);
  const subFileInputRef = useRef<HTMLInputElement | null>(null);

  const source = sourceOf(insp);
  const isImage = source === "image";
  const hasLink = Boolean(insp.url);
  const figures = diagramImagesOf(insp);
  const prevFigureCount = useRef(figures.length);
  const safeImgIdx = Math.min(activeImgIdx, Math.max(0, figures.length - 1));
  const activeFigure = figures[safeImgIdx];
  const hasLocalImage = Boolean(activeFigure?.file || insp.preview.imageFile);
  const activeDiagramSources = activeFigure
    ? mediaSources(activeFigure.file, activeFigure.url)
    : [];

  // Switch preview automatically to newly appended sub-diagram, and clamp on delete.
  useEffect(() => {
    if (figures.length > prevFigureCount.current) {
      setActiveImgIdx(figures.length - 1);
    } else if (activeImgIdx >= figures.length && figures.length > 0) {
      setActiveImgIdx(figures.length - 1);
    }
    prevFigureCount.current = figures.length;
  }, [activeImgIdx, figures.length]);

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
    await onCopyImage(insp.id, activeFigure?.id);
    setCopiedImg(true);
    window.setTimeout(() => setCopiedImg(false), 1600);
  };

  const triggerPickSubImages = () => {
    void onPickSubImages(insp.id).catch(() => subFileInputRef.current?.click());
  };

  const confirmPlan = async () => {
    if (!targetBlockId) return;
    await onPlanTask(insp.id, targetBlockId);
    setPlanning(false);
  };

  return (
    <article
      ref={cardRef}
      data-diagram-card={isImage ? insp.id : undefined}
      onClick={
        isImage
          ? (e) => {
              e.stopPropagation();
              if (editing) return;
              if (window.getSelection()?.toString()) return;
              const target = e.target as HTMLElement | null;
              if (target?.closest("button, a, input, textarea")) return;
              onSelect?.();
            }
          : undefined
      }
      onDragEnter={
        isImage
          ? (e) => {
              if (!e.dataTransfer.types.includes("Files")) return;
              e.preventDefault();
              e.stopPropagation();
              cardDragDepth.current += 1;
              setCardDragOver(true);
              onCardDragChange?.(true);
            }
          : undefined
      }
      onDragOver={
        isImage
          ? (e) => {
              if (!e.dataTransfer.types.includes("Files")) return;
              e.preventDefault();
              e.stopPropagation();
              e.dataTransfer.dropEffect = "copy";
            }
          : undefined
      }
      onDragLeave={
        isImage
          ? (e) => {
              if (!e.dataTransfer.types.includes("Files")) return;
              e.preventDefault();
              e.stopPropagation();
              cardDragDepth.current = Math.max(0, cardDragDepth.current - 1);
              if (cardDragDepth.current === 0) {
                setCardDragOver(false);
                onCardDragChange?.(false);
              }
            }
          : undefined
      }
      onDrop={
        isImage
          ? (e) => {
              if (!e.dataTransfer.types.includes("Files")) return;
              e.preventDefault();
              e.stopPropagation();
              cardDragDepth.current = 0;
              setCardDragOver(false);
              onCardDragChange?.(false);
              const files = Array.from(e.dataTransfer.files ?? []);
              if (files.length > 0) {
                void onAddSubImages(insp.id, files);
              }
            }
          : undefined
      }
      className={`relative surface-card reveal-host rounded-2xl p-3.5 transition-[border-color,box-shadow,opacity] duration-150 hover:border-[var(--border-strong)] ${
        highlighted ? "animate-inspiration-flash" : ""
      }`}
      style={{
        borderColor:
          cardDragOver || selected
            ? "var(--accent-ink)"
            : insp.pinned
              ? "var(--pin-border)"
              : undefined,
        boxShadow:
          cardDragOver || selected
            ? "0 0 0 2px var(--accent-soft)"
            : undefined,
        opacity: insp.tried ? 0.8 : 1,
      }}
    >
      {isImage && (
        <input
          ref={subFileInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = "";
            if (files.length > 0) {
              void onAddSubImages(insp.id, files);
            }
          }}
        />
      )}

      {cardDragOver && (
        <div
          className="absolute inset-1.5 z-20 rounded-xl border-2 border-dashed flex flex-col items-center justify-center gap-1.5 pointer-events-none backdrop-blur-xs animate-fade-slide"
          style={{
            background:
              "color-mix(in srgb, var(--bg-surface) 90%, transparent)",
            borderColor: "var(--accent-ink)",
            color: "var(--accent-ink)",
          }}
        >
          <Upload className="w-5 h-5" />
          <span className="text-xs font-semibold">松开添加为子图</span>
        </div>
      )}

      {/* Selected card paste-target banner */}
      {isImage && selected && (
        <div
          className="mb-2.5 flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border text-[11px] animate-fade-slide"
          style={{
            background: "var(--accent-soft)",
            borderColor:
              "color-mix(in srgb, var(--accent-ink) 28%, transparent)",
            color: "var(--accent-ink)",
          }}
        >
          <span className="inline-flex items-center gap-1.5 font-medium min-w-0">
            <ClipboardPaste className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              已选中 · 直接按 <kbd className="kbd mx-0.5">⌘V</kbd> 粘贴子图
            </span>
          </span>
          <div className="shrink-0 flex items-center gap-1">
            {onPasteClipboard && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void onPasteClipboard();
                }}
                className="px-1.5 py-0.5 rounded-md text-[10.5px] font-semibold cursor-pointer transition-opacity hover:opacity-80"
                style={{
                  background: "var(--accent-solid)",
                  color: "var(--on-accent)",
                }}
                title="立即从剪贴板粘贴图片作为子图"
              >
                粘贴
              </button>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDeselect?.();
              }}
              className="p-0.5 rounded hover:bg-[var(--bg-hover)] cursor-pointer"
              title="取消选中 (Esc)"
              aria-label="取消选中"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}

      {/* Architecture Diagram / Local Image Card */}
      {isImage && (
        <div className="mb-2.5 space-y-2">
          <DiagramImageFrame
            sources={activeDiagramSources}
            alt={activeFigure?.caption || insp.preview.title || insp.note || "架构图解"}
            selected={selected}
            onSelectOrZoom={() => {
              if (selected) {
                onZoomImage(insp.id, safeImgIdx);
              } else {
                onSelect?.();
              }
            }}
            onZoom={() => {
              onSelect?.();
              onZoomImage(insp.id, safeImgIdx);
            }}
          />

          {/* Sub-diagram thumbnail strip (shown when a diagram has multiple figures) */}
          {figures.length > 1 && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1.5 pb-1 px-0.5 pr-1.5">
              {figures.map((fig, idx) => (
                <SubImageThumb
                  key={fig.id}
                  sources={mediaSources(fig.file, fig.url)}
                  alt={fig.caption || `图 ${idx + 1}`}
                  active={idx === safeImgIdx}
                  title={
                    fig.caption
                      ? `${fig.caption}（点击切换，再点放大）`
                      : `图 ${idx + 1}（点击切换，再点放大）`
                  }
                  onClick={() => {
                    onSelect?.();
                    if (idx === safeImgIdx) {
                      onZoomImage(insp.id, idx);
                    } else {
                      setActiveImgIdx(idx);
                    }
                  }}
                  onRemove={() => {
                    void onRemoveImage(insp.id, fig.id);
                  }}
                />
              ))}
              <button
                type="button"
                onClick={triggerPickSubImages}
                className="shrink-0 w-[38px] h-[38px] rounded-lg border border-dashed flex items-center justify-center cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                style={{
                  borderColor: "var(--border-strong)",
                  color: "var(--text-muted)",
                }}
                title="继续添加子图（选文件，或直接拖入图片到卡片）"
                aria-label="添加子图"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Active sub-diagram caption & quick actions (or single-image title when note is empty) */}
          {figures.length > 1 ? (
            <div
              className="flex items-center justify-between gap-2 text-[11.5px] font-medium leading-snug"
              style={{ color: "var(--text-secondary)" }}
            >
              <div className="min-w-0 flex items-center gap-1.5">
                <span
                  className="shrink-0 px-1.5 py-0.5 rounded text-[10px] font-semibold tabular-nums"
                  style={{
                    background: "var(--bg-subtle)",
                    color: "var(--text-muted)",
                  }}
                >
                  图 {safeImgIdx + 1}/{figures.length}
                </span>
                {activeFigure?.caption && (
                  <span className="truncate">{activeFigure.caption}</span>
                )}
              </div>
              {activeFigure && (
                <div className="reveal-on-hover shrink-0 flex items-center gap-0.5">
                  {safeImgIdx > 0 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void onSetCoverImage(insp.id, activeFigure.id);
                        setActiveImgIdx(0);
                      }}
                      className="btn btn-xs btn-icon"
                      title="将当前子图设为卡片主图"
                      aria-label="设为主图"
                    >
                      <Star className="w-3 h-3" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void onRemoveImage(insp.id, activeFigure.id);
                    }}
                    className="btn btn-xs btn-icon btn-danger"
                    title="删除当前子图"
                    aria-label="删除当前子图"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>
          ) : activeFigure?.caption && !insp.note ? (
            <div className="flex items-center gap-1.5 text-[12.5px] font-semibold leading-snug">
              <ImageIcon
                className="w-3.5 h-3.5 shrink-0"
                style={{ color: SOURCE_ACCENTS.image }}
              />
              <span
                className="truncate"
                style={{ color: "var(--text-primary)" }}
              >
                {activeFigure.caption}
              </span>
            </div>
          ) : null}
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
              className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-medium tabular-nums"
              style={{
                background: `${SOURCE_ACCENTS.image}1f`,
                color: SOURCE_ACCENTS.image,
              }}
            >
              <ImageIcon className="w-2.5 h-2.5" />
              <span>
                {figures.length > 1 ? `图解 · ${figures.length} 张` : "图解"}
              </span>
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
          {isImage && (
            <button
              type="button"
              onClick={triggerPickSubImages}
              className="btn btn-xs btn-icon"
              style={{ color: "var(--accent-ink)" }}
              title="添加子图（选文件，或直接把图片拖到卡片上）"
              aria-label="添加子图"
            >
              <ImagePlus className="w-3 h-3" />
            </button>
          )}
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
