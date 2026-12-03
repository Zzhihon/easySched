import { useEffect, useRef, useState } from "react";
import {
  Check,
  Clock,
  ExternalLink,
  Lightbulb,
  Link2,
  NotebookPen,
  ListTodo,
  SendHorizontal,
  X,
} from "lucide-react";
import type { ProjectBlock, WorkspaceSnapshot } from "../mygo";
import {
  AppService,
  createBrowserPreviewSnapshot,
  events,
  inDesktopRuntime,
} from "../lib/bridge";
import { getPalette } from "../lib/colors";
import { todayKey } from "../lib/dates";
import { displayURL, findLink } from "../lib/inspirations";

type CaptureMode = "note" | "task" | "inspiration";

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
    key: "inspiration",
    label: "灵感",
    Icon: Lightbulb,
    placeholder: "粘贴 X / GitHub / 网页链接，后面可写备注和 #标签（Enter 收藏）",
    submitLabel: "收入灵感集",
  },
];

export function QuickPanel() {
  const [workspace, setWorkspace] = useState<WorkspaceSnapshot | null>(null);
  const [mode, setMode] = useState<CaptureMode>("note");
  // A link waiting on the clipboard that is not collected yet.
  const [clipboardLink, setClipboardLink] = useState("");
  const [text, setText] = useState("");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [selectedBlockId, setSelectedBlockId] = useState<string>("");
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

  const handleSubmit = async (collectLink = "") => {
    // Collecting the clipboard link takes what is typed as its note.
    const trimmed = `${collectLink} ${text}`.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    try {
      if (inDesktopRuntime()) {
        if (collectLink || mode === "inspiration") {
          await AppService.createInspiration({
            text: trimmed,
            tags: selectedTags,
          });
          setClipboardLink("");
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
      setText("");
      setSelectedTags([]);
      setReminderTime("");
      setSavedFlash(true);
      window.setTimeout(() => {
        setSavedFlash(false);
        hidePanel();
      }, 260);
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
  const blocks: ProjectBlock[] = [...(workspace?.blocks ?? [])].sort(
    (a, b) => a.order - b.order,
  );
  const knownTags = workspace?.knownTags ?? [];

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
      {/* Compact draggable header (Raycast-inspired command bar chrome) */}
      <div
        className="px-4 py-2.5 border-b flex items-center justify-between gap-2"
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
                className="segmented-item !h-[26px] !px-2.5"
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
          className="flex items-center gap-2 text-[11px]"
          style={{
            color: "var(--text-muted)",
            ["--app-region" as string]: "no-drag",
          }}
        >
          <span className="inline-flex items-center gap-1">
            <kbd className="kbd">Esc</kbd>
            <span>收起</span>
          </span>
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
      <div className="flex-1 px-4 pt-3.5 pb-2 flex flex-col">
        <textarea
          ref={inputRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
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
          placeholder={activeMode.placeholder}
          className="flex-1 w-full text-[14.5px] leading-relaxed bg-transparent outline-none resize-none placeholder:text-[var(--text-muted)]"
          style={{ color: "var(--text-primary)" }}
        />

        {/* Context strip: Block selector (task mode) OR Tag chips (note/inspiration mode) */}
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
        ) : (
          knownTags.length > 0 && (
            <div className="pt-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
              {knownTags.slice(0, 8).map((tag) => {
                const active = selectedTags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleTag(tag)}
                    className="chip !h-[22px] !text-[11px]"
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
        className="px-4 py-2.5 border-t flex items-center justify-between gap-2"
        style={{
          borderColor: "var(--border-hairline)",
          background: "var(--bg-sidebar)",
        }}
      >
        {clipboardLink && !savedFlash ? (
          <button
            type="button"
            onClick={() => void handleSubmit(clipboardLink)}
            disabled={submitting}
            className="min-w-0 inline-flex items-center gap-1.5 h-7 px-2.5 rounded-lg text-[11px] font-medium border cursor-pointer transition-opacity hover:opacity-85"
            style={{
              background: "var(--accent-soft)",
              borderColor: "color-mix(in srgb, var(--accent-ink) 28%, transparent)",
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
            <span>支持 #标签</span>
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
            <span>{mode === "inspiration" ? "已收藏" : "已记录"}</span>
          </span>
        ) : (
          <button
            type="button"
            disabled={!text.trim() || submitting}
            onClick={() => void handleSubmit()}
            className="btn btn-sm btn-primary"
          >
            <SendHorizontal className="w-3.5 h-3.5" />
            <span>{activeMode.submitLabel}</span>
          </button>
        )}
      </div>
    </div>
  );
}
