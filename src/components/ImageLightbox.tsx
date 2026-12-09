import { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  FolderOpen,
  ImagePlus,
  Maximize2,
  Moon,
  Pencil,
  Plus,
  Star,
  Sun,
  Trash2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { Inspiration } from "../mygo";
import {
  diagramImagesOf,
  displayURL,
  extractClipboardImages,
  mediaSources,
} from "../lib/inspirations";

interface ImageLightboxProps {
  items: Inspiration[];
  index: number;
  imageIndex: number;
  onChangeIndex: (next: number, nextImageIndex?: number) => void;
  onChangeImageIndex: (nextImageIndex: number) => void;
  onClose: () => void;
  onCopyImage: (id: string, imageId?: string) => Promise<void>;
  onRevealMedia: (id: string, imageId?: string) => Promise<void>;
  onAddSubImages: (id: string, files: File[]) => Promise<void>;
  onPasteClipboardSubImage: (id: string) => Promise<boolean>;
  onPickSubImages: (id: string) => Promise<void>;
  onUpdateImageCaption: (
    id: string,
    imageId: string,
    caption: string,
  ) => Promise<void>;
  onSetCoverImage: (id: string, imageId: string) => Promise<void>;
  onRemoveImage: (id: string, imageId: string) => Promise<void>;
  onOpenLink: (url: string) => void;
}

const MIN_SCALE = 0.25;
const MAX_SCALE = 5;

function FilmstripThumb({
  sources,
  alt,
  active,
  isCover,
  lightMatte,
  onClick,
}: {
  sources: string[];
  alt: string;
  active: boolean;
  isCover: boolean;
  lightMatte: boolean;
  onClick: () => void;
}) {
  const [srcIdx, setSrcIdx] = useState(0);
  const key = sources.join("\n");
  useEffect(() => setSrcIdx(0), [key]);
  const src = sources[srcIdx];

  return (
    <button
      type="button"
      onClick={onClick}
      className={`relative shrink-0 w-[68px] h-[44px] rounded-lg overflow-hidden p-0.5 cursor-pointer transition-all border ${
        active
          ? "opacity-100 scale-[1.03]"
          : "opacity-60 hover:opacity-95 border-white/15"
      }`}
      style={{
        background: lightMatte ? "var(--matte-light)" : "var(--matte-dark)",
        borderColor: active ? "var(--accent-solid)" : undefined,
        boxShadow: active ? "0 0 0 2px var(--accent-solid)" : "none",
      }}
      title={alt}
      aria-label={alt}
      aria-pressed={active}
    >
      {src && (
        <img
          src={src}
          alt={alt}
          draggable={false}
          onError={() => setSrcIdx((i) => i + 1)}
          className="w-full h-full object-contain rounded-[4px]"
        />
      )}
      {isCover && (
        <span className="absolute left-1 top-1 px-1 py-0.25 rounded text-[9px] font-semibold bg-black/68 text-white leading-tight">
          主图
        </span>
      )}
    </button>
  );
}

/**
 * Full-screen zoomable viewer for architecture diagrams (single or multi-figure sets)
 * and preview images. Supports wheel zoom, drag panning, 1:1 native view, matte toggle,
 * sub-diagram filmstrip navigation, inline caption editing, ⌘V/drag-drop append,
 * promote-to-cover, copy image and Finder reveal.
 */
export function ImageLightbox({
  items,
  index,
  imageIndex,
  onChangeIndex,
  onChangeImageIndex,
  onClose,
  onCopyImage,
  onRevealMedia,
  onAddSubImages,
  onPasteClipboardSubImage,
  onPickSubImages,
  onUpdateImageCaption,
  onSetCoverImage,
  onRemoveImage,
  onOpenLink,
}: ImageLightboxProps) {
  const current = items[index];
  const figures = current ? diagramImagesOf(current) : [];
  const safeImageIdx = Math.min(
    Math.max(0, imageIndex),
    Math.max(0, figures.length - 1),
  );
  const activeFigure = figures[safeImageIdx];
  const isDiagram = current?.kind === "image";

  const [scale, setScale] = useState(1);
  const [fitMode, setFitMode] = useState(true);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [lightMatte, setLightMatte] = useState(true);
  const [copied, setCopied] = useState(false);
  const [srcIndex, setSrcIndex] = useState(0);
  const [naturalWidth, setNaturalWidth] = useState<number | null>(null);
  const [editingCaption, setEditingCaption] = useState(false);
  const [captionDraft, setCaptionDraft] = useState("");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [dropActive, setDropActive] = useState(false);
  const dragOrigin = useRef({ x: 0, y: 0, ox: 0, oy: 0 });
  const dropDepth = useRef(0);
  const prevFigureCount = useRef(figures.length);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pasteTrapRef = useRef<HTMLTextAreaElement | null>(null);
  const lastPasteAt = useRef(0);

  const sources = activeFigure
    ? mediaSources(activeFigure.file, activeFigure.url)
    : [];
  const activeSrc = sources[srcIndex] ?? "";

  // Reset zoom, pan & transient edit states when switching card or sub-diagram.
  useEffect(() => {
    setScale(1);
    setFitMode(true);
    setOffset({ x: 0, y: 0 });
    setCopied(false);
    setSrcIndex(0);
    setNaturalWidth(null);
    setEditingCaption(false);
    setConfirmRemove(false);
  }, [current?.id, activeFigure?.id]);

  useEffect(() => {
    setNaturalWidth(null);
  }, [activeSrc]);

  // Jump automatically to the newest sub-diagram right after appending.
  useEffect(() => {
    if (figures.length > prevFigureCount.current) {
      onChangeImageIndex(figures.length - 1);
    }
    prevFigureCount.current = figures.length;
  }, [figures.length, onChangeImageIndex]);

  const zoomBy = (factor: number) => {
    setFitMode(false);
    setScale((s) =>
      Math.min(MAX_SCALE, Math.max(MIN_SCALE, Number((s * factor).toFixed(2)))),
    );
  };

  const resetFit = () => {
    setFitMode(true);
    setScale(1);
    setOffset({ x: 0, y: 0 });
  };

  const actualSize = () => {
    setFitMode(false);
    setScale(1);
    setOffset({ x: 0, y: 0 });
  };

  const multiFigure = figures.length > 1;
  const canGoPrev = multiFigure ? safeImageIdx > 0 : index > 0;
  const canGoNext = multiFigure
    ? safeImageIdx < figures.length - 1
    : index < items.length - 1;

  const goPrev = () => {
    if (multiFigure) {
      if (safeImageIdx > 0) onChangeImageIndex(safeImageIdx - 1);
    } else if (index > 0) {
      onChangeIndex(index - 1, 0);
    }
  };

  const goNext = () => {
    if (multiFigure) {
      if (safeImageIdx < figures.length - 1)
        onChangeImageIndex(safeImageIdx + 1);
    } else if (index < items.length - 1) {
      onChangeIndex(index + 1, 0);
    }
  };

  // Focus invisible editable trap while Lightbox is open so macOS WKWebView's
  // Edit -> Paste (⌘V) always dispatches a DOM paste event without a system beep.
  useEffect(() => {
    if (!isDiagram || editingCaption) return;
    pasteTrapRef.current?.focus({ preventScroll: true });
  }, [current?.id, isDiagram, editingCaption]);

  // Keyboard shortcuts
  useEffect(() => {
    if (!current) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        target &&
        target.dataset.pasteTrap !== "true" &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);
      if (typing) return;

      if (
        isDiagram &&
        (e.metaKey || e.ctrlKey) &&
        !e.altKey &&
        !e.shiftKey &&
        e.key.toLowerCase() === "v"
      ) {
        window.setTimeout(() => {
          if (Date.now() - lastPasteAt.current < 260) return;
          void pasteNativeRef.current(current.id);
        }, 60);
        return;
      }

      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "+" || e.key === "=") {
        e.preventDefault();
        zoomBy(1.25);
      } else if (e.key === "-") {
        e.preventDefault();
        zoomBy(0.8);
      } else if (e.key === "0") {
        e.preventDefault();
        resetFit();
      } else if (e.key === "1") {
        e.preventDefault();
        actualSize();
      } else if (e.key === "ArrowLeft" && canGoPrev) {
        e.preventDefault();
        goPrev();
      } else if (e.key === "ArrowRight" && canGoNext) {
        e.preventDefault();
        goNext();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    current?.id,
    index,
    items.length,
    safeImageIdx,
    figures.length,
    canGoPrev,
    canGoNext,
    onClose,
  ]);

  // ⌘V paste while viewing a diagram appends the pasted screenshot(s) as sub-diagrams.
  const addSubRef = useRef(onAddSubImages);
  addSubRef.current = onAddSubImages;
  const pasteNativeRef = useRef(onPasteClipboardSubImage);
  pasteNativeRef.current = onPasteClipboardSubImage;
  useEffect(() => {
    if (!current || !isDiagram) return;
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        target.dataset.pasteTrap !== "true" &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      lastPasteAt.current = Date.now();
      const pasted = extractClipboardImages(e.clipboardData);
      e.preventDefault();
      e.stopPropagation();
      void pasteNativeRef.current(current.id).then((handled) => {
        if (!handled && pasted.length > 0) {
          void addSubRef.current(current.id, pasted);
        }
      });
    };
    window.addEventListener("paste", onPaste, true);
    return () => window.removeEventListener("paste", onPaste, true);
  }, [current?.id, isDiagram]);

  if (!current || !activeFigure || !activeSrc) return null;

  const title =
    (current.note ? current.note.split("\n")[0] : "") ||
    activeFigure.caption ||
    current.preview.title ||
    "架构图解";

  const handleCopy = async () => {
    await onCopyImage(current.id, activeFigure.id);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const triggerPickSub = () => {
    void onPickSubImages(current.id).catch(() => fileInputRef.current?.click());
  };

  const startEditCaption = () => {
    setCaptionDraft(activeFigure.caption ?? "");
    setEditingCaption(true);
  };

  const saveCaption = async () => {
    await onUpdateImageCaption(current.id, activeFigure.id, captionDraft.trim());
    setEditingCaption(false);
  };

  const handlePromoteCover = async () => {
    await onSetCoverImage(current.id, activeFigure.id);
    onChangeImageIndex(0);
  };

  const handleRemoveCurrent = async () => {
    if (!confirmRemove) {
      setConfirmRemove(true);
      return;
    }
    const nextIdx = Math.max(0, safeImageIdx - 1);
    await onRemoveImage(current.id, activeFigure.id);
    setConfirmRemove(false);
    onChangeImageIndex(nextIdx);
  };

  const toolBtn =
    "inline-flex items-center justify-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium text-white/85 hover:text-white hover:bg-white/12 transition-colors cursor-pointer";

  const isSvg =
    activeSrc.startsWith("data:image/svg") ||
    /\.svg($|\?)/i.test(activeSrc) ||
    (activeFigure.file ?? "").toLowerCase().endsWith(".svg");
  // SVGs with only viewBox (no width/height attrs) collapse to 0x0 inside a
  // shrink-wrapped flex container unless given an explicit width ceiling.
  const useExplicitFitSize =
    isSvg || (naturalWidth !== null && naturalWidth === 0);
  const useExplicitZoomBase =
    (isSvg && (naturalWidth === null || naturalWidth <= 400)) ||
    (naturalWidth !== null && naturalWidth === 0);

  const imgClassName = fitMode
    ? useExplicitFitSize
      ? "block w-[min(84vw,980px)] h-auto max-h-[68vh] object-contain rounded-lg"
      : "block max-w-[86vw] max-h-[68vh] object-contain rounded-lg"
    : useExplicitZoomBase
      ? "block w-[min(84vw,980px)] h-auto max-w-none rounded-lg"
      : "block max-w-none rounded-lg";

  const hasLocalFile = Boolean(activeFigure.file);

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col backdrop-blur-md animate-fade-slide"
      style={{ background: "var(--lightbox-scrim)" }}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
      onDragEnter={
        isDiagram
          ? (e) => {
              if (!e.dataTransfer.types.includes("Files")) return;
              e.preventDefault();
              e.stopPropagation();
              dropDepth.current += 1;
              setDropActive(true);
            }
          : undefined
      }
      onDragOver={
        isDiagram
          ? (e) => {
              if (!e.dataTransfer.types.includes("Files")) return;
              e.preventDefault();
              e.stopPropagation();
              e.dataTransfer.dropEffect = "copy";
            }
          : undefined
      }
      onDragLeave={
        isDiagram
          ? (e) => {
              if (!e.dataTransfer.types.includes("Files")) return;
              e.preventDefault();
              e.stopPropagation();
              dropDepth.current = Math.max(0, dropDepth.current - 1);
              if (dropDepth.current === 0) setDropActive(false);
            }
          : undefined
      }
      onDrop={
        isDiagram
          ? (e) => {
              e.preventDefault();
              e.stopPropagation();
              dropDepth.current = 0;
              setDropActive(false);
              const files = Array.from(e.dataTransfer.files ?? []);
              if (files.length > 0) {
                void onAddSubImages(current.id, files);
              }
            }
          : undefined
      }
    >
      {isDiagram && (
        <>
          <textarea
            ref={pasteTrapRef}
            data-paste-trap="true"
            aria-hidden
            tabIndex={-1}
            onChange={(e) => {
              e.currentTarget.value = "";
            }}
            className="fixed top-0 left-0 w-px h-px opacity-0 pointer-events-none resize-none"
          />
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = "";
              if (files.length > 0) {
                void onAddSubImages(current.id, files);
              }
            }}
          />
        </>
      )}

      {/* Drop overlay inside Lightbox */}
      {dropActive && (
        <div
          className="fixed inset-6 z-50 rounded-2xl border-2 border-dashed flex flex-col items-center justify-center gap-2 pointer-events-none backdrop-blur-sm bg-black/65 text-white animate-fade-slide"
          style={{ borderColor: "var(--accent-solid)" }}
        >
          <Upload className="w-8 h-8" />
          <div className="text-sm font-semibold">松开追加为当前图解的子图</div>
        </div>
      )}

      {/* Top toolbar */}
      <div
        className="shrink-0 h-13 px-4 flex items-center justify-between gap-3 border-b border-white/10 bg-black/45"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-w-0 flex items-center gap-2.5">
          <span className="text-[13px] font-medium text-white/95 truncate max-w-[220px] lg:max-w-[320px]">
            {title}
          </span>
          {multiFigure ? (
            <span className="shrink-0 px-2 py-0.5 rounded-full text-[11px] font-medium tabular-nums bg-white/12 text-white/85">
              图 {safeImageIdx + 1} / {figures.length}
            </span>
          ) : (
            items.length > 1 && (
              <span className="shrink-0 px-2 py-0.5 rounded-full text-[11px] font-medium tabular-nums bg-white/10 text-white/75">
                {index + 1} / {items.length}
              </span>
            )
          )}
          {current.url && (
            <button
              type="button"
              onClick={() => onOpenLink(current.url!)}
              className="hidden xl:inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] text-white/75 hover:text-white hover:bg-white/10 transition-colors cursor-pointer max-w-[180px]"
              title={`打开来源：${current.url}`}
            >
              <ExternalLink className="w-3 h-3 shrink-0" />
              <span className="truncate">{displayURL(current.url)}</span>
            </button>
          )}
        </div>

        {/* Center zoom controls */}
        <div className="flex items-center gap-0.5 p-1 rounded-xl bg-white/8 border border-white/10">
          <button
            type="button"
            onClick={() => zoomBy(0.8)}
            className="inline-flex items-center justify-center w-7 h-7 rounded-lg text-white/80 hover:text-white hover:bg-white/12 cursor-pointer"
            title="缩小 (-)"
            aria-label="缩小"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={resetFit}
            className="px-2 h-7 rounded-lg text-[11.5px] font-medium tabular-nums text-white/90 hover:bg-white/12 cursor-pointer min-w-[52px]"
            title="适应窗口 (0)"
          >
            {fitMode ? "适应" : `${Math.round(scale * 100)}%`}
          </button>
          <button
            type="button"
            onClick={() => zoomBy(1.25)}
            className="inline-flex items-center justify-center w-7 h-7 rounded-lg text-white/80 hover:text-white hover:bg-white/12 cursor-pointer"
            title="放大 (+)"
            aria-label="放大"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <span className="mx-0.5 h-4 w-px bg-white/12" aria-hidden />
          <button
            type="button"
            onClick={actualSize}
            className={`px-2 h-7 rounded-lg text-[11px] font-medium cursor-pointer transition-colors ${
              !fitMode && scale === 1
                ? "bg-white/18 text-white"
                : "text-white/75 hover:text-white hover:bg-white/10"
            }`}
            title="原始 1:1 尺寸 (1)"
          >
            1:1
          </button>
          <button
            type="button"
            onClick={resetFit}
            className="inline-flex items-center justify-center w-7 h-7 rounded-lg text-white/80 hover:text-white hover:bg-white/12 cursor-pointer"
            title="适应窗口 (0)"
            aria-label="适应窗口"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Right actions */}
        <div className="flex items-center gap-1">
          {isDiagram && (
            <button
              type="button"
              onClick={triggerPickSub}
              className={toolBtn}
              title="添加子图（选文件，或在此直接 ⌘V 贴图 / 拖入图片）"
            >
              <ImagePlus className="w-3.5 h-3.5" />
              <span className="hidden md:inline">加子图</span>
            </button>
          )}

          {isDiagram && multiFigure && safeImageIdx > 0 && (
            <button
              type="button"
              onClick={() => void handlePromoteCover()}
              className={toolBtn}
              title="将当前子图设为卡片主图"
            >
              <Star className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">设为主图</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setLightMatte((v) => !v)}
            className={toolBtn}
            title={
              lightMatte
                ? "当前浅色画布衬底（点击切换深色，适合查看透明底浅色线条图）"
                : "当前深色画布衬底（点击切换浅色，适合查看透明底深色线条图）"
            }
            aria-label="切换画布衬底明暗"
          >
            {lightMatte ? (
              <Sun className="w-3.5 h-3.5" />
            ) : (
              <Moon className="w-3.5 h-3.5" />
            )}
            <span className="hidden xl:inline">
              {lightMatte ? "浅底" : "深底"}
            </span>
          </button>

          {hasLocalFile && (
            <>
              <button
                type="button"
                onClick={() => void handleCopy()}
                className={toolBtn}
                title="复制当前原图到剪贴板"
              >
                {copied ? (
                  <Check
                    className="w-3.5 h-3.5"
                    style={{ color: "var(--lightbox-success)" }}
                  />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span className="hidden lg:inline">
                  {copied ? "已复制" : "复制图片"}
                </span>
              </button>
              <button
                type="button"
                onClick={() => void onRevealMedia(current.id, activeFigure.id)}
                className={toolBtn}
                title="在访达中显示当前原图文件"
                aria-label="在访达中显示"
              >
                <FolderOpen className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          {isDiagram && multiFigure && (
            <button
              type="button"
              onClick={() => void handleRemoveCurrent()}
              className={`inline-flex items-center justify-center gap-1 h-8 px-2 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                confirmRemove
                  ? ""
                  : "text-white/75 hover:text-white hover:bg-white/12"
              }`}
              style={
                confirmRemove
                  ? {
                      background: "var(--danger-solid)",
                      color: "var(--on-accent)",
                    }
                  : undefined
              }
              title={confirmRemove ? "再次点击确认删除此子图" : "删除当前子图"}
              aria-label="删除当前子图"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {confirmRemove && <span>确认删子图</span>}
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-white/80 hover:text-white hover:bg-white/12 cursor-pointer ml-1"
            title="关闭 (Esc)"
            aria-label="关闭大图查看"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Interactive image stage */}
      <div
        className={`relative flex-1 min-h-0 flex items-center justify-center overflow-hidden select-none ${
          dragging ? "cursor-grabbing" : !fitMode ? "cursor-grab" : "cursor-zoom-in"
        }`}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
        onWheel={(e) => {
          e.preventDefault();
          const factor = e.deltaY < 0 ? 1.14 : 0.88;
          zoomBy(factor);
        }}
        onMouseDown={(e) => {
          if (e.button !== 0 || fitMode) return;
          e.preventDefault();
          setDragging(true);
          dragOrigin.current = {
            x: e.clientX,
            y: e.clientY,
            ox: offset.x,
            oy: offset.y,
          };
        }}
        onMouseMove={(e) => {
          if (!dragging) return;
          setOffset({
            x: dragOrigin.current.ox + (e.clientX - dragOrigin.current.x),
            y: dragOrigin.current.oy + (e.clientY - dragOrigin.current.y),
          });
        }}
        onMouseUp={() => setDragging(false)}
        onMouseLeave={() => setDragging(false)}
        onDoubleClick={(e) => {
          e.stopPropagation();
          if (fitMode) {
            setFitMode(false);
            setScale(1.8);
          } else {
            resetFit();
          }
        }}
      >
        {canGoPrev && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              goPrev();
            }}
            className="absolute left-4 z-10 w-10 h-10 rounded-full bg-black/55 border border-white/15 flex items-center justify-center text-white/85 hover:text-white hover:bg-black/75 cursor-pointer transition-colors"
            title={multiFigure ? "上一张子图 (←)" : "上一张 (←)"}
            aria-label={multiFigure ? "上一张子图" : "上一张"}
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}

        <div
          onClick={(e) => e.stopPropagation()}
          className="rounded-xl p-2 transition-colors"
          style={{
            background: lightMatte
              ? "var(--matte-light)"
              : "var(--matte-dark)",
            transform: fitMode
              ? undefined
              : `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
            transformOrigin: "center center",
            boxShadow: "var(--lightbox-shadow)",
          }}
        >
          <img
            src={activeSrc}
            alt={activeFigure.caption || title}
            draggable={false}
            onLoad={(e) => setNaturalWidth(e.currentTarget.naturalWidth)}
            onError={() => setSrcIndex((i) => i + 1)}
            className={imgClassName}
          />
        </div>

        {canGoNext && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              goNext();
            }}
            className="absolute right-4 z-10 w-10 h-10 rounded-full bg-black/55 border border-white/15 flex items-center justify-center text-white/85 hover:text-white hover:bg-black/75 cursor-pointer transition-colors"
            title={multiFigure ? "下一张子图 (→)" : "下一张 (→)"}
            aria-label={multiFigure ? "下一张子图" : "下一张"}
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Bottom caption + filmstrip bar */}
      <div
        className="shrink-0 border-t border-white/10 bg-black/55"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sub-diagram editable caption & card note/tags */}
        {(isDiagram || current.note || current.tags.length > 0) && (
          <div className="px-5 py-2.5 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1 flex flex-wrap items-center gap-2.5">
              {isDiagram && (
                editingCaption ? (
                  <div className="flex items-center gap-1.5 min-w-[240px] max-w-md flex-1">
                    <span className="shrink-0 px-1.5 py-0.5 rounded text-[10.5px] font-semibold tabular-nums bg-white/12 text-white/80">
                      图 {safeImageIdx + 1}
                    </span>
                    <input
                      type="text"
                      value={captionDraft}
                      onChange={(e) => setCaptionDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.nativeEvent.isComposing) return;
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void saveCaption();
                        } else if (e.key === "Escape") {
                          e.preventDefault();
                          e.stopPropagation();
                          setEditingCaption(false);
                        }
                      }}
                      autoFocus
                      placeholder="输入这张子图的说明（如：请求时序图 / 容灾拓扑）"
                      className="flex-1 min-w-0 h-7 px-2.5 rounded-lg text-[12px] bg-white/12 border border-white/20 text-white placeholder:text-white/45 outline-none focus:border-white/50"
                    />
                    <button
                      type="button"
                      onClick={() => void saveCaption()}
                      className="h-7 px-2.5 rounded-lg text-[11.5px] font-medium bg-white/20 hover:bg-white/28 text-white cursor-pointer"
                    >
                      保存
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingCaption(false)}
                      className="h-7 px-2 rounded-lg text-[11.5px] text-white/70 hover:text-white hover:bg-white/10 cursor-pointer"
                    >
                      取消
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={startEditCaption}
                    className="group/cap inline-flex items-center gap-1.5 px-2 py-1 -ml-2 rounded-lg text-[12.5px] text-white/90 hover:bg-white/10 cursor-pointer transition-colors"
                    title="点击编辑这张图的说明"
                  >
                    {multiFigure && (
                      <span className="shrink-0 px-1.5 py-0.5 rounded text-[10.5px] font-semibold tabular-nums bg-white/14 text-white/85">
                        图 {safeImageIdx + 1}
                      </span>
                    )}
                    <span
                      className={
                        activeFigure.caption
                          ? "font-medium text-white/95"
                          : "text-white/50"
                      }
                    >
                      {activeFigure.caption || "点击添加子图说明…"}
                    </span>
                    <Pencil className="w-3 h-3 text-white/45 opacity-0 group-hover/cap:opacity-100 transition-opacity" />
                  </button>
                )
              )}

              {current.note && (
                <p className="text-[12px] leading-relaxed text-white/70 truncate max-w-2xl">
                  {current.note}
                </p>
              )}
            </div>

            <div className="flex items-center gap-2 ml-auto shrink-0">
              {isDiagram && (
                <span className="hidden lg:inline-flex items-center gap-1 text-[11px] text-white/45">
                  <kbd className="px-1.5 py-0.5 rounded bg-white/10 text-white/70 font-mono text-[10px]">
                    ⌘V
                  </kbd>
                  <span>直接追加子图</span>
                </span>
              )}
              {current.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {current.tags.map((tag) => (
                    <span
                      key={tag}
                      className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-white/12 text-white/80"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Sub-diagram filmstrip */}
        {isDiagram && multiFigure && (
          <div className="px-4 py-2 border-t border-white/8 flex items-center justify-center gap-2 overflow-x-auto no-scrollbar">
            {figures.map((fig, idx) => (
              <FilmstripThumb
                key={fig.id}
                sources={mediaSources(fig.file, fig.url)}
                alt={fig.caption || `图 ${idx + 1}`}
                active={idx === safeImageIdx}
                isCover={idx === 0}
                lightMatte={lightMatte}
                onClick={() => onChangeImageIndex(idx)}
              />
            ))}
            <button
              type="button"
              onClick={triggerPickSub}
              className="shrink-0 w-[44px] h-[44px] rounded-lg border border-dashed border-white/25 hover:border-white/55 hover:bg-white/10 flex items-center justify-center text-white/70 hover:text-white cursor-pointer transition-colors"
              title="添加更多子图（也可直接 ⌘V 粘贴或拖入图片）"
              aria-label="添加更多子图"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
