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
} from "lucide-react";
import { formatShortcutDisplay } from "../lib/dates";

type MainView = "tasks" | "calendar" | "inspirations";

const VIEW_TABS: { key: MainView; label: string; Icon: typeof ListTodo }[] = [
  { key: "tasks", label: "任务", Icon: ListTodo },
  { key: "calendar", label: "日历", Icon: CalendarDays },
  { key: "inspirations", label: "灵感集", Icon: Lightbulb },
];

/**
 * The section switcher: a segmented control whose thumb slides to the active
 * section instead of jumping.
 */
function SectionTabs({
  view,
  onChangeView,
  inspirationCount,
}: {
  view: MainView;
  onChangeView: (view: MainView) => void;
  inspirationCount: number;
}) {
  const tabRefs = useRef(new Map<MainView, HTMLButtonElement>());
  const [thumb, setThumb] = useState<{ left: number; width: number } | null>(
    null,
  );

  // Measured rather than computed: labels differ in width, and the count changes it.
  useLayoutEffect(() => {
    const el = tabRefs.current.get(view);
    if (el) setThumb({ left: el.offsetLeft, width: el.offsetWidth });
  }, [view, inspirationCount]);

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
              "0 0 0 1px var(--border-hairline), 0 1px 2px rgba(0, 0, 0, 0.08)",
          }}
        />
      )}
      {VIEW_TABS.map(({ key, label, Icon }) => {
        const active = view === key;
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
            className="section-tab relative z-10 inline-flex items-center gap-1.5 h-full px-3 rounded-lg text-[12.5px] leading-none"
            style={{
              color: active ? "var(--text-primary)" : "var(--text-muted)",
              fontWeight: active ? 600 : 500,
            }}
          >
            <Icon
              className="w-[14px] h-[14px]"
              strokeWidth={active ? 2.2 : 1.9}
              style={{ color: active ? "var(--accent-ink)" : "currentColor" }}
            />
            <span>{label}</span>
            {key === "inspirations" && inspirationCount > 0 && (
              <span
                className="min-w-[16px] h-4 px-1 inline-flex items-center justify-center rounded-full text-[10px] font-semibold tabular-nums"
                style={{
                  background: active
                    ? "rgba(86, 119, 163, 0.14)"
                    : "var(--bg-hover)",
                  color: active ? "var(--accent-ink)" : "var(--text-muted)",
                }}
              >
                {inspirationCount}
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
  activeReminderCount: number;
  quickShortcut: string;
  themeMode: string;
  onCycleTheme: () => void;
  onOpenNewBlock: () => void;
  onOpenReminders: () => void;
  onSummonQuickPanel: () => void;
}

export function TopBar({
  view,
  onChangeView,
  inspirationCount,
  activeReminderCount,
  quickShortcut,
  themeMode,
  onCycleTheme,
  onOpenNewBlock,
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
        />
      </div>

      {/* Right: Core lightweight actions */}
      <div className="titlebar-nodrag flex items-center gap-1.5">
        <button
          type="button"
          onClick={onSummonQuickPanel}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors hover:bg-[var(--bg-hover)]"
          style={{
            borderColor: "var(--border-hairline)",
            background: "var(--bg-surface)",
            color: "var(--text-secondary)",
          }}
          title={`随时呼出悬浮速记框 (${formatShortcutDisplay(quickShortcut)})`}
        >
          <Sparkles className="w-3.5 h-3.5 text-amber-500" />
          <span>悬浮速记</span>
          <kbd
            className="hidden sm:inline-block px-1 py-0.5 rounded text-[10px] font-mono"
            style={{
              background: "var(--bg-subtle)",
              color: "var(--text-muted)",
            }}
          >
            {formatShortcutDisplay(quickShortcut)}
          </kbd>
        </button>

        <button
          type="button"
          onClick={onOpenNewBlock}
          hidden={view !== "tasks"}
          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-opacity hover:opacity-90"
          style={{
            background: "var(--text-primary)",
            color: "var(--bg-canvas)",
          }}
        >
          <Plus className="w-3.5 h-3.5" />
          <span>新建色块</span>
        </button>

        <button
          type="button"
          onClick={onOpenReminders}
          className="relative flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors hover:bg-[var(--bg-hover)]"
          style={{
            borderColor: "var(--border-hairline)",
            background: "var(--bg-surface)",
            color: "var(--text-primary)",
          }}
          title="配置 Tag 定时提醒、快捷键与本地备份"
        >
          <Bell className="w-3.5 h-3.5" />
          <span>提醒</span>
          {activeReminderCount > 0 && (
            <span
              className="inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full text-[10px] font-semibold"
              style={{
                background: "rgba(86, 119, 163, 0.14)",
                color: "var(--accent-ink)",
              }}
            >
              {activeReminderCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onCycleTheme}
          className="p-1.5 rounded-lg border transition-colors hover:bg-[var(--bg-hover)]"
          style={{
            borderColor: "var(--border-hairline)",
            background: "var(--bg-surface)",
            color: "var(--text-secondary)",
          }}
          title={themeTitle}
        >
          <ThemeIcon className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );
}
