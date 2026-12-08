import { useEffect, useMemo, useRef, useState } from "react";
import {
  ImagePlus,
  Lightbulb,
  Link2,
  Search,
  SendHorizontal,
  Upload,
  X,
} from "lucide-react";
import type {
  AddInspirationImagesInput,
  CreateImageInspirationInput,
  ImagePayload,
  Inspiration,
  ProjectBlock,
  UpdateInspirationInput,
} from "../mygo";
import {
  SOURCE_LABELS,
  diagramImagesOf,
  estimateCardWeight,
  extractClipboardImages,
  findLink,
  readImageFileAsDataURL,
  searchableText,
  sourceOf,
  type InspirationSource,
} from "../lib/inspirations";
import { ImageLightbox } from "./ImageLightbox";
import { InspirationCard } from "./InspirationCard";

type SourceFilter = "all" | InspirationSource;
type StatusFilter = "all" | "todo" | "tried";

const SOURCE_ORDER: InspirationSource[] = [
  "image",
  "github",
  "x",
  "link",
  "text",
];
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
  onCreateImage: (input: CreateImageInspirationInput) => Promise<void>;
  onAddSubImages: (input: AddInspirationImagesInput) => Promise<void>;
  onPickImages: () => Promise<void>;
  onPickSubImages: (id: string) => Promise<void>;
  onUpdateImageCaption: (
    id: string,
    imageId: string,
    caption: string,
  ) => Promise<void>;
  onSetCoverImage: (id: string, imageId: string) => Promise<void>;
  onRemoveImage: (id: string, imageId: string) => Promise<void>;
  onUpdate: (input: UpdateInspirationInput) => Promise<void>;
  onDelete: (id: string) => void;
  onRefresh: (id: string) => Promise<void>;
  onOpen: (url: string) => void;
  onCopyImage: (id: string, imageId?: string) => Promise<void>;
  onRevealMedia: (id: string, imageId?: string) => Promise<void>;
  onPlanTask: (id: string, blockId: string) => Promise<void>;
}

/** The inspiration collection ("灵感集"): architecture diagrams, link cards and ideas. */
export function InspirationBoard({
  inspirations,
  blocks,
  isDark,
  highlightedId,
  onCreate,
  onCreateImage,
  onAddSubImages,
  onPickImages,
  onPickSubImages,
  onUpdateImageCaption,
  onSetCoverImage,
  onRemoveImage,
  onUpdate,
  onDelete,
  onRefresh,
  onOpen,
  onCopyImage,
  onRevealMedia,
  onPlanTask,
}: InspirationBoardProps) {
  const [draft, setDraft] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [query, setQuery] = useState("");
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [columnCount, setColumnCount] = useState(3);
  const [dragActive, setDragActive] = useState(false);
  const [cardDragActive, setCardDragActive] = useState(false);
  const [lightboxState, setLightboxState] = useState<{
    id: string;
    imageIndex: number;
  } | null>(null);
  const dragDepth = useRef(0);
  const wallRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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

  const filterImageFiles = (files: File[]) =>
    files.filter(
      (f) =>
        f.type.startsWith("image/") ||
        /\.(png|jpe?g|webp|gif|svg|avif)$/i.test(f.name),
    );

  const ingestImageFiles = async (files: File[], attachDraft = false) => {
    const images = filterImageFiles(files);
    if (images.length === 0 || submitting) return;
    setSubmitting(true);
    try {
      const note = attachDraft ? draft.trim() : "";
      if (attachDraft && note && images.length > 1) {
        // When user wrote a shared caption/note and pasted/dropped multiple images,
        // bundle them into a single multi-figure diagram card.
        const decoded = await Promise.all(
          images.map((f) => readImageFileAsDataURL(f)),
        );
        const [first, ...rest] = decoded;
        if (first) {
          await onCreateImage({
            dataBase64: first.dataUrl,
            mimeType: first.mimeType,
            title: first.title,
            note,
            extraImages: rest.map((r) => ({
              dataBase64: r.dataUrl,
              mimeType: r.mimeType,
              caption: r.title,
            })),
          });
          setDraft("");
        }
      } else {
        for (let i = 0; i < images.length; i++) {
          const f = images[i]!;
          const { dataUrl, mimeType, title } = await readImageFileAsDataURL(f);
          await onCreateImage({
            dataBase64: dataUrl,
            mimeType,
            title,
            note: i === 0 ? note : "",
          });
        }
        if (attachDraft && note) setDraft("");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddSubImages = async (inspirationId: string, files: File[]) => {
    const images = filterImageFiles(files);
    if (images.length === 0 || submitting) return;
    setSubmitting(true);
    try {
      const payloads: ImagePayload[] = [];
      for (const f of images) {
        const { dataUrl, mimeType, title } = await readImageFileAsDataURL(f);
        payloads.push({
          dataBase64: dataUrl,
          mimeType,
          caption: title,
        });
      }
      await onAddSubImages({ inspirationId, images: payloads });
    } finally {
      setSubmitting(false);
    }
  };

  // Global paste on the board: supports both screenshots/images AND links.
  const submitRef = useRef(submit);
  submitRef.current = submit;
  const ingestRef = useRef(ingestImageFiles);
  ingestRef.current = ingestImageFiles;
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const lightboxOpenRef = useRef(false);
  lightboxOpenRef.current = lightboxState !== null;

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      // While Lightbox is open, ⌘V appends sub-diagrams to the viewed card instead.
      if (lightboxOpenRef.current) return;
      const pastedImages = extractClipboardImages(e.clipboardData);
      if (pastedImages.length > 0) {
        e.preventDefault();
        // If user was typing a caption in the top bar, attach it to the pasted diagram.
        void ingestRef.current(pastedImages, Boolean(draftRef.current.trim()));
        return;
      }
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
      image: 0,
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

  // All visible entries that carry an inspectable image for Lightbox prev/next browsing.
  const zoomableItems = useMemo(
    () => visible.filter((insp) => diagramImagesOf(insp).length > 0),
    [visible],
  );
  const lightboxIndex = lightboxState
    ? zoomableItems.findIndex((i) => i.id === lightboxState.id)
    : -1;

  // Balanced masonry columns, newest-first from top.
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
    <main
      className="relative flex-1 min-w-0 h-full overflow-y-auto px-5 py-4 space-y-3.5"
      onDragEnter={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        dragDepth.current += 1;
        setDragActive(true);
      }}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
      }}
      onDragLeave={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (dragDepth.current === 0) setDragActive(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        dragDepth.current = 0;
        setDragActive(false);
        const files = Array.from(e.dataTransfer.files ?? []);
        if (files.length > 0) {
          void ingestImageFiles(files, Boolean(draft.trim()));
        }
      }}
    >
      {/* Hidden browser fallback file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length > 0) void ingestImageFiles(files, Boolean(draft.trim()));
        }}
      />

      {/* Drag-and-drop diagram overlay */}
      {dragActive && !cardDragActive && !lightboxState && (
        <div
          className="fixed inset-4 z-40 rounded-2xl border-2 border-dashed flex flex-col items-center justify-center gap-2 pointer-events-none backdrop-blur-sm animate-fade-slide"
          style={{
            background: "color-mix(in srgb, var(--bg-surface) 88%, transparent)",
            borderColor: "var(--accent-ink)",
            color: "var(--accent-ink)",
          }}
        >
          <Upload className="w-8 h-8" />
          <div className="text-sm font-semibold">松开即可收入新图解</div>
          <div className="text-xs" style={{ color: "var(--text-secondary)" }}>
            拖到空白处新建图解；拖到已有图解卡片上可直接添加为子图
          </div>
        </div>
      )}

      {/* Capture bar */}
      <div className="surface-card flex items-center gap-2 rounded-2xl pl-3.5 pr-2 py-2 transition-shadow focus-within:border-[var(--accent-ink)] focus-within:ring-2 focus-within:ring-[var(--accent-soft)]">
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
          placeholder="粘贴链接或直接 ⌘V 贴入架构图/截图（可先写说明和 #标签再粘贴），也支持拖入图片"
          className="flex-1 min-w-0 text-[13px] bg-transparent outline-none placeholder:text-[var(--text-muted)]"
          style={{ color: "var(--text-primary)" }}
        />
        {!draft.trim() && (
          <span
            className="hidden lg:inline-flex items-center gap-1 text-[11px] shrink-0 mr-0.5"
            style={{ color: "var(--text-muted)" }}
            title="在本页面任意位置按 ⌘V 可直接粘贴架构图截图或链接"
          >
            <kbd className="kbd">⌘V</kbd>
            <span>贴图 / 链接</span>
          </span>
        )}
        <button
          type="button"
          onClick={() => {
            void onPickImages().catch(() => fileInputRef.current?.click());
          }}
          disabled={submitting}
          className="btn btn-sm"
          title="从本地选择架构图 / 图解图片"
        >
          <ImagePlus className="w-3.5 h-3.5" style={{ color: "var(--accent-ink)" }} />
          <span className="hidden sm:inline">存图解</span>
        </button>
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
          {sourceFilter !== "image" && (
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
          )}

          <div className="search-field w-44">
            <Search
              className="w-3.5 h-3.5 shrink-0"
              style={{ color: "var(--text-muted)" }}
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索灵感或图解…"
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
              <span>没有符合筛选条件的灵感或图解</span>
            ) : (
              <>
                <span
                  className="text-[13.5px] font-semibold"
                  style={{ color: "var(--text-primary)" }}
                >
                  收藏架构设计图、图解与好项目
                </span>
                <span className="mt-1.5 inline-flex flex-wrap items-center justify-center gap-1">
                  <span>截屏或复制链接后直接按</span>
                  <kbd className="kbd">⌘V</kbd>
                  <span>，或将图片拖入窗口，支持本地缓存与大图缩放查看</span>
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
                    onZoomImage={(id, imageIndex = 0) =>
                      setLightboxState({ id, imageIndex })
                    }
                    onCopyImage={onCopyImage}
                    onAddSubImages={handleAddSubImages}
                    onPickSubImages={onPickSubImages}
                    onCardDragChange={(active) => {
                      setCardDragActive(active);
                      if (!active) {
                        dragDepth.current = 0;
                        setDragActive(false);
                      }
                    }}
                    onPlanTask={onPlanTask}
                    onClickTag={toggleTag}
                  />
                ))}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Full-screen zoomable diagram Lightbox */}
      {lightboxIndex >= 0 && lightboxState && (
        <ImageLightbox
          items={zoomableItems}
          index={lightboxIndex}
          imageIndex={lightboxState.imageIndex}
          onChangeIndex={(next, nextImageIndex = 0) => {
            const target = zoomableItems[next];
            if (target) {
              setLightboxState({ id: target.id, imageIndex: nextImageIndex });
            }
          }}
          onChangeImageIndex={(nextImageIndex) =>
            setLightboxState((curr) =>
              curr ? { ...curr, imageIndex: nextImageIndex } : null,
            )
          }
          onClose={() => setLightboxState(null)}
          onCopyImage={onCopyImage}
          onRevealMedia={onRevealMedia}
          onAddSubImages={handleAddSubImages}
          onPickSubImages={onPickSubImages}
          onUpdateImageCaption={onUpdateImageCaption}
          onSetCoverImage={onSetCoverImage}
          onRemoveImage={onRemoveImage}
          onOpenLink={onOpen}
        />
      )}
    </main>
  );
}
