import { useLayoutEffect, useRef, useState } from "react";
import {
  Bell,
  CalendarDays,
  Lightbulb,
  ListTodo,
  Monitor,
  Moon,
  Plus,
  Sparkles,
  Sun,
  Terminal,
} from "lucide-react";
import { formatShortcutDisplay } from "../lib/dates";

export type MainView = "tasks" | "calendar" | "inspirations" | "prompts";

const VIEW_TABS: { key: MainView; label: string; Icon: typeof ListTodo }[] = [
  { key: "tasks", label: "任务", Icon: ListTodo },
  { key: "calendar", label: "日历", Icon: CalendarDays },
  { key: "inspirations", label: "灵感集", Icon: Lightbulb },
  { key: "prompts", label: "Prompt", Icon: Terminal },
];

/**
 * The section switcher: a segmented control whose thumb slides to the active
 * section instead of jumping.
 */
function SectionTabs({
  view,
  onChangeView,
  inspirationCount,
  promptCount,
}: {
  view: MainView;
  onChangeView: (view: MainView) => void;
  inspirationCount: number;
  promptCount: number;
}) {
  const tabRefs = useRef(new Map<MainView, HTMLButtonElement>());
  const [thumb, setThumb] = useState<{ left: number; width: number } | null>(
    null,
  );

  // Measured rather than computed: labels differ in width, and the count changes it.
  useLayoutEffect(() => {
    const el = tabRefs.current.get(view);
    if (el) setThumb({ left: el.offsetLeft, width: el.offsetWidth });
  }, [view, inspirationCount, promptCount]);

  return (
    <div
      className="relative inline-flex items-center h-8 p-[3px] rounded-[11px]"
      style={{
        background: "var(--bg-subtle)",
        boxShadow: "inset 0 0 0 1px var(--border-hairline)",
      }}
      role="tablist"
      aria-label="板块"
    >
      {thumb && (
        <span
          aria-hidden
          className="section-tab-thumb absolute top-[3px] bottom-[3px] rounded-lg"
          style={{
            left: thumb.left,
            width: thumb.width,
            background: "var(--bg-surface)",
            boxShadow:
              "0 0 0 1px var(--border-hairline), inset 0 1px 0 var(--surface-highlight), var(--shadow-xs)",
          }}
        />
      )}
      {VIEW_TABS.map(({ key, label, Icon }) => {
        const active = view === key;
        const count =
          key === "inspirations"
            ? inspirationCount
            : key === "prompts"
              ? promptCount
              : 0;
        return (
          <button
            key={key}
            ref={(el) => {
              if (el) tabRefs.current.set(key, el);
              else tabRefs.current.delete(key);
            }}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChangeView(key)}
            className="section-tab relative z-10 inline-flex items-center gap-1.5 h-full px-3 rounded-lg text-[12.5px] leading-none cursor-pointer"
            style={{
              color: active ? "var(--text-primary)" : "var(--text-muted)",
              fontWeight: active ? 600 : 500,
            }}
          >
            <Icon
              className="w-[14px] h-[14px]"
              strokeWidth={active ? 2.2 : 1.85}
              style={{ color: active ? "var(--accent-ink)" : "currentColor" }}
            />
            <span>{label}</span>
            {count > 0 && (
              <span
                className="count-badge"
                style={
                  active
                    ? undefined
                    : {
                        background: "var(--bg-hover)",
                        color: "var(--text-muted)",
                      }
                }
              >
                {count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

interface TopBarProps {
  view: MainView;
  onChangeView: (view: MainView) => void;
  inspirationCount: number;
  promptCount: number;
  activeReminderCount: number;
  hasUpdate?: boolean;
  quickShortcut: string;
  themeMode: string;
  onCycleTheme: () => void;
  onOpenNewBlock: () => void;
  onOpenNewPrompt: () => void;
  onOpenReminders: () => void;
  onSummonQuickPanel: () => void;
}

export function TopBar({
  view,
  onChangeView,
  inspirationCount,
  promptCount,
  activeReminderCount,
  hasUpdate,
  quickShortcut,
  themeMode,
  onCycleTheme,
  onOpenNewBlock,
  onOpenNewPrompt,
  onOpenReminders,
  onSummonQuickPanel,
}: TopBarProps) {
  const ThemeIcon =
    themeMode === "dark" ? Moon : themeMode === "light" ? Sun : Monitor;
  const themeTitle =
    themeMode === "dark"
      ? "深色模式（点击切换）"
      : themeMode === "light"
        ? "浅色模式（点击切换）"
        : "跟随系统外观（点击切换）";

  const hasPrimaryAction = view === "tasks" || view === "prompts";

  return (
    <header
      className="titlebar-drag relative z-30 shrink-0 h-12 flex items-center justify-between border-b"
      style={{
        borderColor: "var(--border-hairline)",
        background: "var(--bg-canvas)",
      }}
    >
      {/* Left: section switcher */}
      <div className="titlebar-nodrag flex items-center">
        <SectionTabs
          view={view}
          onChangeView={onChangeView}
          inspirationCount={inspirationCount}
          promptCount={promptCount}
        />
      </div>

      {/* Right: the view's one filled action, then quiet global actions. */}
      <div className="titlebar-nodrag flex items-center gap-1">
        {hasPrimaryAction && (
          <>
            {view === "tasks" ? (
              <button
                type="button"
                onClick={onOpenNewBlock}
                className="btn btn-primary"
              >
                <Plus className="w-3.5 h-3.5" strokeWidth={2.4} />
                <span>新建色块</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenNewPrompt}
                className="btn btn-primary"
              >
                <Plus className="w-3.5 h-3.5" strokeWidth={2.4} />
                <span>新建 Prompt</span>
              </button>
            )}
            <span
              className="mx-1.5 h-4 w-px"
              style={{ background: "var(--border-hairline)" }}
              aria-hidden
            />
          </>
        )}

        <button
          type="button"
          onClick={onSummonQuickPanel}
          className="btn"
          title={`随时呼出悬浮速记框 (${formatShortcutDisplay(quickShortcut)})`}
        >
          <Sparkles
            className="w-3.5 h-3.5"
            style={{ color: "var(--pin-ink)" }}
          />
          <span>速记</span>
          <kbd className="kbd hidden md:inline-flex">
            {formatShortcutDisplay(quickShortcut)}
          </kbd>
        </button>

        <button
          type="button"
          onClick={onOpenReminders}
          className="btn relative"
          title={
            hasUpdate
              ? "有新版本可用 · 点击配置定时提醒、偏好与更新"
              : "配置 Tag 定时提醒、快捷键与本地备份"
          }
        >
          <Bell className="w-3.5 h-3.5" />
          <span>提醒</span>
          {activeReminderCount > 0 && (
            <span className="count-badge">{activeReminderCount}</span>
          )}
          {hasUpdate && (
            <span
              className="w-1.5 h-1.5 rounded-full"
              style={{ background: "var(--accent-solid)" }}
              aria-label="有新版本"
            />
          )}
        </button>

        <button
          type="button"
          onClick={onCycleTheme}
          className="btn btn-icon"
          title={themeTitle}
          aria-label={themeTitle}
        >
          <ThemeIcon className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );
}
