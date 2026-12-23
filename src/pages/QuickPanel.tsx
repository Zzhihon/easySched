import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Clock,
  ExternalLink,
  ImagePlus,
  Lightbulb,
  Link2,
  ListTodo,
  NotebookPen,
  PenLine,
  Plus,
  SendHorizontal,
  Terminal,
  X,
} from "lucide-react";
import type {
  ClipboardImageInfo,
  ProjectBlock,
  WorkspaceSnapshot,
} from "../mygo";
import {
  AppService,
  createBrowserPreviewSnapshot,
  events,
  inDesktopRuntime,
} from "../lib/bridge";
import { getPalette } from "../lib/colors";
import { todayKey } from "../lib/dates";
import { essayTitle, loadCurrentEssayId, sortEssays } from "../lib/essays";
import {
  displayURL,
  extractClipboardImages,
  findLink,
  readImageFileAsDataURL,
} from "../lib/inspirations";

type CaptureMode = "note" | "task" | "essay" | "inspiration" | "prompt";

/** Chosen instead of an existing essay to start a new one. */
const NEW_ESSAY = "new";

const MODES: {
  key: CaptureMode;
  label: string;
  Icon: typeof NotebookPen;
  placeholder: string;
  submitLabel: string;
}[] = [
  {
    key: "note",
    label: "随手记",
    Icon: NotebookPen,
    placeholder: "随时记下想法或备忘… 支持 #标签（Enter 保存，Shift+Enter 换行）",
    submitLabel: "记入随手记",
  },
  {
    key: "task",
    label: "今日任务",
    Icon: ListTodo,
    placeholder: "输入今日任务… 支持 #标签与 #ddl（Enter 直接加入所选色块）",
    submitLabel: "加入今日色块",
  },
  {
    key: "essay",
    label: "随笔",
    Icon: PenLine,
    placeholder: "为正在写的随笔攒一点素材…（Enter 保存，Shift+Enter 换行）",
    submitLabel: "存为素材",
  },
  {
    key: "inspiration",
    label: "灵感",
    Icon: Lightbulb,
    placeholder: "粘贴链接或直接 ⌘V 贴入架构图，可写备注与 #标签（Enter 收藏）",
    submitLabel: "收入灵感集",
  },
  {
    key: "prompt",
    label: "Prompt",
    Icon: Terminal,
    placeholder: "粘贴或输入优质 Prompt 正文，支持 {{变量}} 占位符（⌘↵ 保存）",
    submitLabel: "收入 Prompt 库",
  },
];

interface StagedImage {
  dataUrl: string;
  mimeType: string;
  title: string;
}

export function QuickPanel() {
  const [workspace, setWorkspace] = useState<WorkspaceSnapshot | null>(null);
  const [mode, setMode] = useState<CaptureMode>("note");
  // Waiting link or image on the system clipboard.
  const [clipboardLink, setClipboardLink] = useState("");
  const [clipboardImage, setClipboardImage] = useState<ClipboardImageInfo>({
    hasImage: false,
  });
  const [stagedImages, setStagedImages] = useState<StagedImage[]>([]);
  const [promptTitle, setPromptTitle] = useState("");
  const [text, setText] = useState("");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [selectedBlockId, setSelectedBlockId] = useState<string>("");
  const [selectedEssayId, setSelectedEssayId] = useState(
    () => loadCurrentEssayId() ?? "",
  );
  const [reminderTime, setReminderTime] = useState<string>("");
  const [savedFlash, setSavedFlash] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    document.body.classList.add("quick-panel-body");
    return () => document.body.classList.remove("quick-panel-body");
  }, []);

  useEffect(() => {
    const load = async () => {
      if (!inDesktopRuntime()) {
        const snap = createBrowserPreviewSnapshot();
        setWorkspace(snap);
        setSelectedBlockId(snap.blocks[0]?.id ?? "");
        return;
      }
      const snap = await AppService.getWorkspace();
      setWorkspace(snap);
      setSelectedBlockId((curr) => curr || snap.blocks[0]?.id || "");
    };
    void load();

    if (!inDesktopRuntime()) return;

    const sniffClipboard = () => {
      AppService.clipboardLink().then(setClipboardLink, () =>
        setClipboardLink(""),
      );
      AppService.clipboardImage().then(setClipboardImage, () =>
        setClipboardImage({ hasImage: false }),
      );
    };
    sniffClipboard();

    const offWs = events.workspaceChanged.on((snap) => {
      setWorkspace(snap);
      setSelectedBlockId((curr) =>
        snap.blocks.some((b) => b.id === curr)
          ? curr
          : (snap.blocks[0]?.id ?? ""),
      );
    });

    const offOpen = events.quickpanelOpened.on(() => {
      setSavedFlash(false);
      // Ideas most likely belong to the essay last open in the main window.
      setSelectedEssayId(loadCurrentEssayId() ?? "");
      sniffClipboard();
      window.setTimeout(() => {
        inputRef.current?.focus();
      }, 30);
    });

    return () => {
      offWs();
      offOpen();
    };
  }, []);

  const themeMode = workspace?.settings.themeMode ?? "system";
  useEffect(() => {
    const root = document.documentElement;
    if (themeMode === "dark" || themeMode === "light") {
      root.setAttribute("data-theme", themeMode);
    } else {
      root.removeAttribute("data-theme");
    }
  }, [themeMode]);

  const hidePanel = () => {
    if (inDesktopRuntime()) {
      void AppService.hideQuickPanel();
    }
  };

  const finishSave = () => {
    setText("");
    setPromptTitle("");
    setStagedImages([]);
    setSelectedTags([]);
    setReminderTime("");
    setSavedFlash(true);
    window.setTimeout(() => {
      setSavedFlash(false);
      hidePanel();
    }, 260);
  };

  const handleCollectClipboardImage = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      if (inDesktopRuntime()) {
        await AppService.createImageInspirationFromClipboard({
          note: text.trim(),
          tags: selectedTags,
        });
        setClipboardImage({ hasImage: false });
      }
      finishSave();
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (collectLink = "") => {
    if (submitting) return;

    // Pasted diagram image(s) take priority when staged.
    if (stagedImages.length > 0 && !collectLink) {
      setSubmitting(true);
      try {
        if (inDesktopRuntime()) {
          const [first, ...rest] = stagedImages;
          if (first) {
            await AppService.createImageInspiration({
              dataBase64: first.dataUrl,
              mimeType: first.mimeType,
              title: first.title,
              note: text.trim(),
              tags: selectedTags,
              extraImages:
                rest.length > 0
                  ? rest.map((img) => ({
                      dataBase64: img.dataUrl,
                      mimeType: img.mimeType,
                      caption: img.title,
                    }))
                  : undefined,
            });
          }
        }
        finishSave();
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const trimmed = `${collectLink} ${text}`.trim();
    if (!trimmed) return;
    setSubmitting(true);
    try {
      if (inDesktopRuntime()) {
        if (collectLink || mode === "inspiration") {
          await AppService.createInspiration({
            text: trimmed,
            tags: selectedTags,
          });
          setClipboardLink("");
        } else if (mode === "prompt") {
          await AppService.createPrompt({
            title: promptTitle.trim(),
            content: trimmed,
            tags: selectedTags,
          });
        } else if (mode === "essay") {
          if (targetEssay) {
            await AppService.addEssayMaterial({
              essayId: targetEssay.id,
              content: trimmed,
            });
          } else {
            await AppService.createEssay({ content: trimmed });
          }
        } else if (mode === "note") {
          await AppService.createNote({
            content: trimmed,
            tags: selectedTags,
          });
        } else {
          await AppService.createTask({
            blockId: selectedBlockId || workspace?.blocks[0]?.id || "",
            date: todayKey(),
            title: trimmed,
            tags: selectedTags,
            reminderTime: reminderTime || undefined,
          });
        }
      }
      finishSave();
    } finally {
      setSubmitting(false);
    }
  };

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  };

  const activeMode = MODES.find((o) => o.key === mode) ?? MODES[0]!;
  const essays = useMemo(
    () => sortEssays(workspace?.essays ?? []),
    [workspace?.essays],
  );
  const targetEssay =
    selectedEssayId === NEW_ESSAY
      ? undefined
      : (essays.find((e) => e.id === selectedEssayId) ?? essays[0]);
  const submitLabel =
    mode === "essay" && !targetEssay ? "新建随笔" : activeMode.submitLabel;
  const blocks: ProjectBlock[] = [...(workspace?.blocks ?? [])].sort(
    (a, b) => a.order - b.order,
  );

  // Suggest prompt-specific tags in prompt mode; workspace known tags elsewhere.
  const suggestedTags = useMemo(() => {
    if (mode === "prompt") {
      const seen = new Map<string, string>();
      for (const p of workspace?.prompts ?? []) {
        for (const t of p.tags) {
          if (!seen.has(t.toLowerCase())) seen.set(t.toLowerCase(), t);
        }
      }
      if (seen.size > 0) return [...seen.values()];
    }
    return workspace?.knownTags ?? [];
  }, [mode, workspace?.prompts, workspace?.knownTags]);

  const hasStagedImages = stagedImages.length > 0;
  const canSubmit = Boolean(hasStagedImages || text.trim()) && !submitting;

  return (
    <div
      className="h-full w-full flex flex-col rounded-[18px] border overflow-hidden"
      style={{
        background: "var(--bg-surface)",
        borderColor: "var(--border-strong)",
        boxShadow: "inset 0 1px 0 var(--surface-highlight)",
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          hidePanel();
        }
      }}
    >
      {/* Compact draggable header */}
      <div
        className="px-3.5 py-2 border-b flex items-center justify-between gap-2"
        style={{
          borderColor: "var(--border-hairline)",
          ["--app-region" as string]: "drag",
        }}
      >
        <div
          className="segmented"
          style={{ ["--app-region" as string]: "no-drag" }}
          role="tablist"
          aria-label="速记模式"
        >
          {MODES.map(({ key, label, Icon }) => {
            const active = mode === key;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setMode(key);
                  inputRef.current?.focus();
                }}
                className="segmented-item !h-[26px] !px-2"
              >
                <Icon
                  className="w-3.5 h-3.5"
                  style={{
                    color: active ? "var(--accent-ink)" : "currentColor",
                  }}
                />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        <div
          className="flex items-center gap-1.5 text-[11px] shrink-0"
          style={{
            color: "var(--text-muted)",
            ["--app-region" as string]: "no-drag",
          }}
        >
          <kbd className="kbd" title="按 Esc 收起">
            Esc
          </kbd>
          <button
            type="button"
            onClick={() => {
              if (inDesktopRuntime()) {
                void AppService.openMainWindow();
                void AppService.hideQuickPanel();
              }
            }}
            className="btn btn-xs"
            title="打开主界面"
          >
            <ExternalLink className="w-3 h-3" />
            <span>主界面</span>
          </button>
        </div>
      </div>

      {/* Main Capture Input */}
      <div className="flex-1 min-h-0 px-4 pt-3 pb-2 flex flex-col">
        {mode === "prompt" && (
          <input
            type="text"
            value={promptTitle}
            onChange={(e) => setPromptTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === "Enter") {
                e.preventDefault();
                inputRef.current?.focus();
              } else if (e.key === "Tab" && !e.shiftKey) {
                e.preventDefault();
                setMode("note");
              }
            }}
            placeholder="Prompt 标题（可选，留空自动取正文首行）"
            className="mb-1.5 pb-1.5 border-b text-[13px] font-semibold bg-transparent outline-none placeholder:font-normal placeholder:text-[var(--text-muted)]"
            style={{
              borderColor: "var(--border-hairline)",
              color: "var(--text-primary)",
            }}
          />
        )}

        <textarea
          ref={inputRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (mode === "prompt") {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                void handleSubmit();
              } else if (e.key === "Tab" && !e.shiftKey) {
                e.preventDefault();
                setMode("note");
              }
              return;
            }
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void handleSubmit();
            } else if (e.key === "Tab" && !e.shiftKey) {
              e.preventDefault();
              setMode((m) => {
                const next = MODES.findIndex((o) => o.key === m) + 1;
                return MODES[next % MODES.length]?.key ?? "note";
              });
            }
          }}
          onPaste={(e) => {
            const pastedImages = extractClipboardImages(e.clipboardData);
            if (pastedImages.length > 0) {
              e.preventDefault();
              setMode("inspiration");
              void Promise.all(
                pastedImages.map((f) => readImageFileAsDataURL(f)),
              ).then(
                (items) => setStagedImages((prev) => [...prev, ...items]),
                () => {},
              );
              return;
            }
            // A link pasted into an empty note is most likely an inspiration.
            if (
              mode === "note" &&
              !text.trim() &&
              findLink(e.clipboardData.getData("text/plain"))
            ) {
              setMode("inspiration");
            }
          }}
          autoFocus
          placeholder={
            hasStagedImages
              ? "为这组架构图写一句说明或 #标签（可继续 ⌘V 追加子图，Enter 一起保存）"
              : activeMode.placeholder
          }
          className="flex-1 min-h-0 w-full text-[14px] leading-relaxed bg-transparent outline-none resize-none placeholder:text-[var(--text-muted)]"
          style={{ color: "var(--text-primary)" }}
        />

        {/* Staged pasted image preview strip */}
        {hasStagedImages && (
          <div className="mt-1.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 animate-fade-slide">
            {stagedImages.map((img, idx) => (
              <div
                key={`${img.title}_${idx}`}
                className="relative shrink-0 inline-flex items-center gap-1.5 p-1 pr-1.5 rounded-xl border"
                style={{
                  background: "var(--bg-subtle)",
                  borderColor: "var(--border-hairline)",
                }}
              >
                <img
                  src={img.dataUrl}
                  alt={img.title || `图 ${idx + 1}`}
                  className="w-8 h-8 rounded-lg object-contain"
                  style={{ background: "var(--matte-light)" }}
                />
                {stagedImages.length === 1 && (
                  <span
                    className="text-[11.5px] font-medium max-w-[160px] truncate"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {img.title || "已粘贴剪贴板图片"}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() =>
                    setStagedImages((prev) => prev.filter((_, i) => i !== idx))
                  }
                  className="p-0.5 rounded hover:bg-[var(--bg-hover)] cursor-pointer"
                  style={{ color: "var(--text-muted)" }}
                  title="移除此图"
                  aria-label="移除已粘贴的图片"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
            <span
              className="shrink-0 text-[11px] tabular-nums ml-0.5"
              style={{ color: "var(--text-muted)" }}
            >
              {stagedImages.length > 1
                ? `共 ${stagedImages.length} 张（可继续 ⌘V 加子图）`
                : "可继续 ⌘V 追加子图"}
            </span>
          </div>
        )}

        {/* Context strip: Block selector (task mode) OR Tag chips (other modes) */}
        {mode === "task" ? (
          <div className="pt-2 flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 pr-3 [mask-image:linear-gradient(to_right,black_calc(100%-16px),transparent)]">
              {blocks.map((b) => {
                const p = getPalette(b.color);
                const active = selectedBlockId === b.id;
                return (
                  <button
                    key={b.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedBlockId(b.id)}
                    className="shrink-0 inline-flex items-center gap-1.5 h-6 px-2.5 rounded-lg border text-[11.5px] font-medium cursor-pointer transition-all hover:bg-[var(--bg-hover)]"
                    style={{
                      background: active ? `${p.accent}20` : "var(--bg-subtle)",
                      borderColor: active ? p.accent : "transparent",
                      color: active ? p.accent : "var(--text-secondary)",
                    }}
                  >
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ background: p.accent }}
                    />
                    <span>{b.name}</span>
                  </button>
                );
              })}
            </div>

            <div className="shrink-0 flex items-center gap-1">
              <div
                className="inline-flex items-center gap-1 h-6 px-2 rounded-lg border"
                style={{
                  background: reminderTime
                    ? "var(--accent-soft)"
                    : "var(--bg-subtle)",
                  borderColor: reminderTime
                    ? "color-mix(in srgb, var(--accent-ink) 30%, transparent)"
                    : "var(--border-hairline)",
                }}
              >
                <Clock
                  className="w-3 h-3 shrink-0"
                  style={{
                    color: reminderTime
                      ? "var(--accent-ink)"
                      : "var(--text-muted)",
                  }}
                />
                <input
                  type="time"
                  value={reminderTime}
                  onChange={(e) => setReminderTime(e.target.value)}
                  className="bg-transparent text-[11px] font-medium tabular-nums outline-none"
                  style={{
                    color: reminderTime
                      ? "var(--accent-ink)"
                      : "var(--text-secondary)",
                  }}
                  title="可选：单任务提醒时间"
                  aria-label="单任务提醒时间"
                />
                {reminderTime && (
                  <button
                    type="button"
                    onClick={() => setReminderTime("")}
                    className="p-0.5 rounded hover:bg-[var(--bg-hover)] cursor-pointer"
                    style={{ color: "var(--accent-ink)" }}
                    title="清除提醒时间"
                    aria-label="清除提醒时间"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : mode === "essay" ? (
          <div className="pt-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 pr-3 [mask-image:linear-gradient(to_right,black_calc(100%-16px),transparent)]">
            {[
              // The target comes first, so it is never scrolled out of sight.
              ...(targetEssay ? [targetEssay] : []),
              ...essays.filter((e) => e !== targetEssay),
            ]
              .slice(0, 8)
              .map((e) => (
                <button
                  key={e.id}
                  type="button"
                  aria-pressed={e === targetEssay}
                  onClick={() => setSelectedEssayId(e.id)}
                  className="chip shrink-0 !h-[22px] !text-[11px]"
                >
                  <span className="max-w-[150px] truncate">{essayTitle(e)}</span>
                </button>
              ))}
            <button
              type="button"
              aria-pressed={!targetEssay}
              onClick={() => setSelectedEssayId(NEW_ESSAY)}
              className="chip shrink-0 !h-[22px] !text-[11px]"
            >
              <Plus className="w-3 h-3" />
              <span>新随笔</span>
            </button>
          </div>
        ) : (
          suggestedTags.length > 0 && (
            <div className="pt-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 pr-3 [mask-image:linear-gradient(to_right,black_calc(100%-16px),transparent)]">
              {suggestedTags.slice(0, 8).map((tag) => {
                const active = selectedTags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleTag(tag)}
                    className="chip shrink-0 !h-[22px] !text-[11px]"
                  >
                    #{tag}
                  </button>
                );
              })}
            </div>
          )
        )}
      </div>

      {/* Footer */}
      <div
        className="px-4 py-2 border-t flex items-center justify-between gap-2"
        style={{
          borderColor: "var(--border-hairline)",
          background: "var(--bg-sidebar)",
        }}
      >
        {clipboardImage.hasImage && !hasStagedImages && !savedFlash ? (
          <button
            type="button"
            onClick={() => void handleCollectClipboardImage()}
            disabled={submitting}
            className="min-w-0 inline-flex items-center gap-1.5 h-7 px-2.5 rounded-lg text-[11px] font-medium border cursor-pointer transition-opacity hover:opacity-85"
            style={{
              background: "var(--accent-soft)",
              borderColor:
                "color-mix(in srgb, var(--accent-ink) 28%, transparent)",
              color: "var(--accent-ink)",
            }}
            title="把剪贴板里的图片收入灵感集「图解」（已输入的文字会作为说明）"
          >
            <ImagePlus className="w-3.5 h-3.5 shrink-0" />
            <span className="shrink-0">收藏剪贴板图片</span>
            {clipboardImage.fileName && (
              <span className="truncate opacity-75">
                {clipboardImage.fileName}
              </span>
            )}
          </button>
        ) : clipboardLink && !hasStagedImages && !savedFlash ? (
          <button
            type="button"
            onClick={() => void handleSubmit(clipboardLink)}
            disabled={submitting}
            className="min-w-0 inline-flex items-center gap-1.5 h-7 px-2.5 rounded-lg text-[11px] font-medium border cursor-pointer transition-opacity hover:opacity-85"
            style={{
              background: "var(--accent-soft)",
              borderColor:
                "color-mix(in srgb, var(--accent-ink) 28%, transparent)",
              color: "var(--accent-ink)",
            }}
            title={`把剪贴板里的链接收入灵感集（已输入的文字作为备注）\n${clipboardLink}`}
          >
            <Link2 className="w-3 h-3 shrink-0" />
            <span className="shrink-0">收藏剪贴板链接</span>
            <span className="truncate opacity-75">
              {displayURL(clipboardLink)}
            </span>
          </button>
        ) : (
          <span
            className="inline-flex items-center gap-1.5 text-[11px]"
            style={{ color: "var(--text-muted)" }}
          >
            <kbd className="kbd">Tab</kbd>
            <span>切换模式</span>
            <span className="opacity-45">·</span>
            {mode === "prompt" ? (
              <>
                <kbd className="kbd">⌘↵</kbd>
                <span>保存</span>
              </>
            ) : (
              <span>
                {mode === "essay"
                  ? "先攒素材，写的时候再用"
                  : "支持 #标签与 ⌘V 贴图"}
              </span>
            )}
          </span>
        )}

        {savedFlash ? (
          <span
            className="inline-flex items-center gap-1 h-7 px-3 rounded-lg text-xs font-semibold animate-fade-slide"
            style={{
              background: "var(--success-soft)",
              color: "var(--success-ink)",
            }}
          >
            <Check className="w-3.5 h-3.5" />
            <span>
              {hasStagedImages
                ? "已收图解"
                : mode === "inspiration"
                  ? "已收藏"
                  : mode === "prompt"
                    ? "已存 Prompt"
                    : mode === "essay"
                      ? "已存入随笔"
                      : "已记录"}
            </span>
          </span>
        ) : (
          <button
            type="button"
            disabled={!canSubmit}
            onClick={() => void handleSubmit()}
            className="btn btn-sm btn-primary"
          >
            <SendHorizontal className="w-3.5 h-3.5" />
            <span>
              {hasStagedImages
                ? stagedImages.length > 1
                  ? `收入图解 (${stagedImages.length})`
                  : "收入图解"
                : submitLabel}
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
