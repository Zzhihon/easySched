import { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  FolderOpen,
  Maximize2,
  Moon,
  Sun,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { Inspiration } from "../mygo";
import { displayURL, mediaSources } from "../lib/inspirations";

interface ImageLightboxProps {
  items: Inspiration[];
  index: number;
  onChangeIndex: (next: number) => void;
  onClose: () => void;
  onCopyImage: (id: string) => Promise<void>;
  onRevealMedia: (id: string) => Promise<void>;
  onOpenLink: (url: string) => void;
}

const MIN_SCALE = 0.25;
const MAX_SCALE = 5;

/**
 * Full-screen zoomable viewer for architecture diagrams and preview images.
 * Supports wheel zoom, drag panning, 1:1 native pixel view, light/dark matte
 * background toggle (for transparent PNG/SVG diagrams), copy image and Finder reveal.
 */
export function ImageLightbox({
  items,
  index,
  onChangeIndex,
  onClose,
  onCopyImage,
  onRevealMedia,
  onOpenLink,
}: ImageLightboxProps) {
  const current = items[index];
  const [scale, setScale] = useState(1);
  const [fitMode, setFitMode] = useState(true);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [lightMatte, setLightMatte] = useState(true);
  const [copied, setCopied] = useState(false);
  const [srcIndex, setSrcIndex] = useState(0);
  const [naturalWidth, setNaturalWidth] = useState<number | null>(null);
  const dragOrigin = useRef({ x: 0, y: 0, ox: 0, oy: 0 });

  const sources = current
    ? mediaSources(current.preview.imageFile, current.preview.imageUrl)
    : [];
  const activeSrc = sources[srcIndex] ?? "";

  // Reset zoom & pan when switching diagrams.
  useEffect(() => {
    setScale(1);
    setFitMode(true);
    setOffset({ x: 0, y: 0 });
    setCopied(false);
    setSrcIndex(0);
    setNaturalWidth(null);
  }, [current?.id]);

  useEffect(() => {
    setNaturalWidth(null);
  }, [activeSrc]);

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

  useEffect(() => {
    if (!current) return;
    const onKeyDown = (e: KeyboardEvent) => {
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
      } else if (e.key === "ArrowLeft" && index > 0) {
        e.preventDefault();
        onChangeIndex(index - 1);
      } else if (e.key === "ArrowRight" && index < items.length - 1) {
        e.preventDefault();
        onChangeIndex(index + 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [current, index, items.length, onChangeIndex, onClose]);

  if (!current || !activeSrc) return null;

  const title =
    current.preview.title ||
    (current.note ? current.note.split("\n")[0] : "") ||
    "架构图解";

  const handleCopy = async () => {
    await onCopyImage(current.id);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const toolBtn =
    "inline-flex items-center justify-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium text-white/85 hover:text-white hover:bg-white/12 transition-colors cursor-pointer";

  const isSvg =
    activeSrc.startsWith("data:image/svg") ||
    /\.svg($|\?)/i.test(activeSrc) ||
    (current.preview.imageFile ?? "").toLowerCase().endsWith(".svg");
  // SVGs with only viewBox (no width/height attrs) collapse to 0x0 inside a
  // shrink-wrapped flex container unless given an explicit width ceiling.
  const useExplicitFitSize =
    isSvg || (naturalWidth !== null && naturalWidth === 0);
  const useExplicitZoomBase =
    (isSvg && (naturalWidth === null || naturalWidth <= 400)) ||
    (naturalWidth !== null && naturalWidth === 0);

  const imgClassName = fitMode
    ? useExplicitFitSize
      ? "block w-[min(86vw,1040px)] h-auto max-h-[76vh] object-contain rounded-lg"
      : "block max-w-[88vw] max-h-[76vh] object-contain rounded-lg"
    : useExplicitZoomBase
      ? "block w-[min(86vw,1040px)] h-auto max-w-none rounded-lg"
      : "block max-w-none rounded-lg";

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col backdrop-blur-md animate-fade-slide"
      style={{ background: "var(--lightbox-scrim)" }}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      {/* Top toolbar */}
      <div
        className="shrink-0 h-13 px-4 flex items-center justify-between gap-3 border-b border-white/10 bg-black/45"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-w-0 flex items-center gap-2.5">
          <span className="text-[13px] font-medium text-white/95 truncate max-w-[260px] lg:max-w-[360px]">
            {title}
          </span>
          {items.length > 1 && (
            <span className="shrink-0 px-2 py-0.5 rounded-full text-[11px] font-medium tabular-nums bg-white/10 text-white/75">
              {index + 1} / {items.length}
            </span>
          )}
          {current.url && (
            <button
              type="button"
              onClick={() => onOpenLink(current.url!)}
              className="hidden md:inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] text-white/75 hover:text-white hover:bg-white/10 transition-colors cursor-pointer max-w-[200px]"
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
            <span className="hidden lg:inline">
              {lightMatte ? "浅底" : "深底"}
            </span>
          </button>

          {current.preview.imageFile && (
            <>
              <button
                type="button"
                onClick={() => void handleCopy()}
                className={toolBtn}
                title="复制原图到剪贴板"
              >
                {copied ? (
                  <Check
                    className="w-3.5 h-3.5"
                    style={{ color: "var(--lightbox-success)" }}
                  />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copied ? "已复制" : "复制图片"}</span>
              </button>
              <button
                type="button"
                onClick={() => void onRevealMedia(current.id)}
                className={toolBtn}
                title="在访达中显示原图文件"
                aria-label="在访达中显示"
              >
                <FolderOpen className="w-3.5 h-3.5" />
              </button>
            </>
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
        {index > 0 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChangeIndex(index - 1);
            }}
            className="absolute left-4 z-10 w-10 h-10 rounded-full bg-black/55 border border-white/15 flex items-center justify-center text-white/85 hover:text-white hover:bg-black/75 cursor-pointer transition-colors"
            title="上一张 (←)"
            aria-label="上一张"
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
            alt={title}
            draggable={false}
            onLoad={(e) => setNaturalWidth(e.currentTarget.naturalWidth)}
            onError={() => setSrcIndex((i) => i + 1)}
            className={imgClassName}
          />
        </div>

        {index < items.length - 1 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChangeIndex(index + 1);
            }}
            className="absolute right-4 z-10 w-10 h-10 rounded-full bg-black/55 border border-white/15 flex items-center justify-center text-white/85 hover:text-white hover:bg-black/75 cursor-pointer transition-colors"
            title="下一张 (→)"
            aria-label="下一张"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Bottom caption bar */}
      {(current.note || current.tags.length > 0) && (
        <div
          className="shrink-0 px-5 py-3 border-t border-white/10 bg-black/50 flex flex-wrap items-center justify-between gap-3"
          onClick={(e) => e.stopPropagation()}
        >
          {current.note && (
            <p className="text-[12.5px] leading-relaxed text-white/88 whitespace-pre-wrap max-w-3xl">
              {current.note}
            </p>
          )}
          {current.tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5 ml-auto">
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
      )}
    </div>
  );
}
