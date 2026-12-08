import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  GitFork,
  Globe,
  Heart,
  Loader2,
  Maximize2,
  MessageCircle,
  Play,
  RefreshCw,
  Star,
} from "lucide-react";
import type { LinkPreview } from "../mygo";
import {
  SOURCE_ACCENTS,
  displayURL,
  formatCount,
  formatPublishedDate,
  mediaSources,
  type InspirationSource,
} from "../lib/inspirations";

/** Brand marks: lucide ships no brand icons. */
function GitHubMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="currentColor" aria-hidden>
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
    </svg>
  );
}

function XMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231 5.45-6.231Zm-1.161 17.52h1.833L7.084 4.126H5.117l11.966 15.644Z" />
    </svg>
  );
}

export function SourceIcon({
  source,
  className,
}: {
  source: InspirationSource;
  className?: string;
}) {
  if (source === "github") return <GitHubMark className={className} />;
  if (source === "x") return <XMark className={className} />;
  return <Globe className={className} />;
}

/**
 * An image that tries each source in turn (the cached copy, then the remote
 * original) and renders nothing when none loads.
 */
function FallbackImage({
  sources,
  className,
  alt,
  onExhausted,
}: {
  sources: string[];
  className?: string;
  alt: string;
  onExhausted?: () => void;
}) {
  const [index, setIndex] = useState(0);
  const key = sources.join("\n");
  useEffect(() => setIndex(0), [key]);

  const src = sources[index];
  const exhausted = !src;
  useEffect(() => {
    if (exhausted) onExhausted?.();
  }, [exhausted, onExhausted]);
  if (!src) return null;
  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      draggable={false}
      className={className}
      onError={() => setIndex((i) => i + 1)}
    />
  );
}

function Stat({
  Icon,
  value,
  title,
}: {
  Icon: typeof Star;
  value: number;
  title: string;
}) {
  return (
    <span className="inline-flex items-center gap-1" title={`${title} ${value.toLocaleString()}`}>
      <Icon className="w-3 h-3" />
      <span className="tabular-nums">{formatCount(value)}</span>
    </span>
  );
}

interface LinkPreviewCardProps {
  url: string;
  source: InspirationSource;
  preview: LinkPreview;
  refreshing?: boolean;
  onOpen: () => void;
  onRetry: () => void;
  onZoomImage?: () => void;
}

/**
 * The content card of a link, in the manner of a chat app's link preview: an
 * accent bar, the site and author, the title and text, the picture, then counts.
 */
export function LinkPreviewCard({
  url,
  source,
  preview,
  refreshing,
  onOpen,
  onRetry,
  onZoomImage,
}: LinkPreviewCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [imageGone, setImageGone] = useState(false);
  const imageKey = `${preview.imageFile ?? ""}|${preview.imageUrl ?? ""}`;
  useEffect(() => setImageGone(false), [imageKey]);
  const hideImage = useCallback(() => setImageGone(true), []);
  const accent = SOURCE_ACCENTS[source];
  const frame =
    "relative rounded-xl border pl-3.5 pr-2.5 py-2.5 overflow-hidden";
  const bar = (
    <span
      className="absolute left-0 top-0 bottom-0 w-[3px]"
      style={{ background: accent }}
    />
  );

  if (preview.state !== "ready") {
    const pending = preview.state === "pending";
    return (
      <div
        className={frame}
        style={{
          background: "var(--bg-subtle)",
          borderColor: "var(--border-hairline)",
        }}
      >
        {bar}
        <div
          className="flex items-center gap-1.5 text-[11.5px] font-medium"
          style={{ color: accent }}
        >
          <SourceIcon source={source} className="w-3 h-3" />
          <button
            type="button"
            onClick={onOpen}
            className="truncate hover:underline"
            title="在浏览器中打开"
          >
            {displayURL(url)}
          </button>
        </div>
        {pending ? (
          <div className="mt-2 space-y-1.5" aria-label="正在获取链接内容">
            <div className="h-2.5 w-3/4 rounded-full preview-shimmer" />
            <div className="h-2.5 w-1/2 rounded-full preview-shimmer" />
            <div className="h-20 w-full rounded-lg preview-shimmer" />
          </div>
        ) : (
          <div
            className="mt-1.5 flex items-start justify-between gap-2 text-[11.5px] leading-relaxed"
            style={{ color: "var(--text-muted)" }}
          >
            <span className="inline-flex items-start gap-1 min-w-0">
              <AlertCircle className="w-3 h-3 mt-0.5 shrink-0" />
              <span className="break-words">
                没能获取内容卡片{preview.error ? `：${preview.error}` : ""}
              </span>
            </span>
            <button
              type="button"
              onClick={onRetry}
              disabled={refreshing}
              className="shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md font-medium hover:bg-[var(--bg-hover)] disabled:opacity-50"
              style={{ color: "var(--accent-ink)" }}
            >
              {refreshing ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <RefreshCw className="w-3 h-3" />
              )}
              <span>重试</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  const avatarSources = mediaSources(preview.avatarFile, preview.avatarUrl);
  const imageSources = mediaSources(preview.imageFile, preview.imageUrl);
  const description = preview.description ?? "";
  const long = description.length > 220 || description.split("\n").length > 7;
  const published = formatPublishedDate(preview.publishedAt);
  const hasStats =
    Boolean(preview.stars || preview.forks || preview.likes || preview.replies) ||
    Boolean(preview.language) ||
    (source === "x" && Boolean(published));

  return (
    <div
      className={frame}
      style={{
        background: "var(--bg-subtle)",
        borderColor: "var(--border-hairline)",
      }}
    >
      {bar}

      {/* Site and author */}
      <div className="flex items-center gap-1.5 min-w-0 text-[11.5px]">
        {avatarSources.length > 0 ? (
          <FallbackImage
            sources={avatarSources}
            alt=""
            className={`w-4 h-4 shrink-0 object-cover ${source === "github" ? "rounded-[5px]" : "rounded-full"}`}
          />
        ) : null}
        <span className="inline-flex items-center gap-1 font-semibold shrink-0" style={{ color: accent }}>
          <SourceIcon source={source} className="w-3 h-3" />
          <span className="truncate max-w-[150px]">
            {source === "x" && preview.authorName
              ? preview.authorName
              : preview.siteName || displayURL(url)}
          </span>
        </span>
        {source === "x" && preview.authorHandle && (
          <span className="truncate" style={{ color: "var(--text-muted)" }}>
            @{preview.authorHandle}
          </span>
        )}
        {source === "link" && preview.authorName && (
          <span className="truncate" style={{ color: "var(--text-muted)" }}>
            {preview.authorName}
          </span>
        )}
      </div>

      {/* Title */}
      {preview.title && (
        <button
          type="button"
          onClick={onOpen}
          className="mt-1 block text-left text-[13px] font-semibold leading-snug break-words hover:underline"
          style={{ color: "var(--text-primary)" }}
          title="在浏览器中打开"
        >
          {preview.title}
        </button>
      )}

      {/* Text */}
      {description && (
        <p
          className={`mt-1 text-[12.5px] leading-[1.55] whitespace-pre-wrap break-words select-text ${
            long && !expanded ? "line-clamp-6" : ""
          }`}
          style={{ color: preview.title ? "var(--text-secondary)" : "var(--text-primary)" }}
        >
          {description}
        </p>
      )}
      {long && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="mt-0.5 text-[11.5px] font-medium hover:underline"
          style={{ color: "var(--accent-ink)" }}
        >
          {expanded ? "收起" : "展开全文"}
        </button>
      )}

      {/* Topics */}
      {preview.topics && preview.topics.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {preview.topics.map((topic) => (
            <span
              key={topic}
              className="px-1.5 py-px rounded-full text-[10.5px]"
              style={{ background: `${accent}22`, color: accent }}
            >
              {topic}
            </span>
          ))}
        </div>
      )}

      {/* Picture */}
      {imageSources.length > 0 && !imageGone && (
        <button
          type="button"
          onClick={onZoomImage ?? onOpen}
          className="group/img relative mt-2 block w-full overflow-hidden rounded-lg border cursor-pointer"
          style={{ borderColor: "var(--border-hairline)" }}
          title={onZoomImage ? "点击查看大图" : "在浏览器中打开"}
        >
          <FallbackImage
            sources={imageSources}
            alt={preview.title || "链接配图"}
            className="block w-full max-h-72 object-cover transition-transform duration-300 group-hover/img:scale-[1.015]"
            onExhausted={hideImage}
          />
          {onZoomImage && !preview.hasVideo && (
            <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10.5px] font-medium bg-black/60 text-white opacity-0 group-hover/img:opacity-100 transition-opacity backdrop-blur-sm">
              <Maximize2 className="w-3 h-3" />
              <span>大图</span>
            </span>
          )}
          {preview.hasVideo && (
            <span className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <span className="w-9 h-9 rounded-full bg-black/55 flex items-center justify-center">
                <Play className="w-4 h-4 text-white fill-white translate-x-px" />
              </span>
            </span>
          )}
        </button>
      )}

      {/* Counts */}
      {hasStats && (
        <div
          className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]"
          style={{ color: "var(--text-muted)" }}
        >
          {preview.stars ? <Stat Icon={Star} value={preview.stars} title="Star" /> : null}
          {preview.forks ? <Stat Icon={GitFork} value={preview.forks} title="Fork" /> : null}
          {preview.likes ? <Stat Icon={Heart} value={preview.likes} title="喜欢" /> : null}
          {preview.replies ? (
            <Stat Icon={MessageCircle} value={preview.replies} title="回复" />
          ) : null}
          {preview.language && (
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full" style={{ background: accent }} />
              <span>{preview.language}</span>
            </span>
          )}
          {source === "x" && published && <span>{published}</span>}
        </div>
      )}
    </div>
  );
}
