import { ArrowRight, CalendarDays, Flag } from "lucide-react";
import type { DayMark, ProjectBlock } from "../mygo";
import {
  DEADLINE_TONE_INK,
  deadlineCountdown,
  type UpcomingItem,
} from "../lib/calendar";
import { getPalette } from "../lib/colors";
import {
  formatDateHeader,
  formatRelativeDayDistance,
  formatShortMonthDay,
} from "../lib/dates";

const MAX_UPCOMING = 4;

interface TodayBarProps {
  selectedDate: string;
  isToday: boolean;
  /** Annotations of the day on show. */
  marks: DayMark[];
  upcoming: UpcomingItem[];
  blocks: ProjectBlock[];
  isDark: boolean;
  onBackToToday: () => void;
  onToggleTask: (taskId: string) => void;
  /** Opens the calendar on a date. */
  onOpenCalendar: (date: string) => void;
}

/**
 * The slim editorial header above the task board: which day this is, what is
 * pinned to it, and what is coming up (deadlines with countdown + next events).
 */
export function TodayBar({
  selectedDate,
  isToday,
  marks,
  upcoming,
  blocks,
  isDark,
  onBackToToday,
  onToggleTask,
  onOpenCalendar,
}: TodayBarProps) {
  const { main, weekday } = formatDateHeader(selectedDate);
  const relative = formatRelativeDayDistance(selectedDate);
  const shown = upcoming.slice(0, MAX_UPCOMING);
  const hidden = upcoming.length - shown.length;

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      {/* Which day this is */}
      <div className="flex items-baseline gap-2">
        <h1
          className="font-display text-[21px] font-semibold leading-tight tabular-nums"
          style={{ color: "var(--text-primary)" }}
        >
          {main}
        </h1>
        <span
          className="text-[12.5px] font-medium"
          style={{ color: "var(--text-muted)" }}
        >
          {weekday}
        </span>
      </div>

      {!isToday && (
        <span
          className="inline-flex items-center gap-1.5 pl-2.5 pr-1 py-0.5 rounded-full text-[11.5px] font-medium"
          style={{
            background:
              relative.diffDays < 0
                ? "var(--tone-past-bg)"
                : "var(--tone-future-bg)",
            color:
              relative.diffDays < 0
                ? "var(--tone-past-ink)"
                : "var(--tone-future-ink)",
          }}
        >
          <span>
            {relative.diffDays < 0 ? "归档" : "未来"} · {relative.label}
          </span>
          <button
            type="button"
            onClick={onBackToToday}
            className="px-2 py-0.5 rounded-full font-semibold cursor-pointer transition-opacity hover:opacity-85"
            style={{
              background: "var(--bg-surface)",
              color: "var(--accent-ink)",
              boxShadow: "var(--shadow-xs)",
            }}
          >
            回到今天
          </button>
        </span>
      )}

      {marks.map((mark) => {
        const p = getPalette(mark.color);
        return (
          <button
            key={mark.id}
            type="button"
            onClick={() => onOpenCalendar(selectedDate)}
            className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11.5px] font-medium cursor-pointer transition-opacity hover:opacity-85"
            style={{
              background: isDark ? p.accentSoftDark : p.accentSoftLight,
              color: isDark ? p.headerInkDark : p.headerInkLight,
            }}
            title="在日历中查看"
          >
            <span
              className="w-1.5 h-1.5 rounded-full shrink-0"
              style={{ background: p.accent }}
            />
            <span>{mark.title}</span>
          </button>
        );
      })}

      {/* Coming up */}
      {isToday && shown.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 ml-auto">
          <span
            className="inline-flex items-center gap-1 text-[11px] font-medium mr-0.5"
            style={{ color: "var(--text-muted)" }}
          >
            <CalendarDays className="w-3 h-3" />
            <span>接下来</span>
          </span>
          {shown.map((item) => {
            if (item.type === "event") {
              const p = getPalette(item.mark.color);
              return (
                <button
                  key={`${item.mark.id}:${item.date}`}
                  type="button"
                  onClick={() => onOpenCalendar(item.date)}
                  className="inline-flex items-center gap-1.5 h-6 px-2.5 rounded-full border text-[11.5px] cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                  style={{
                    background: "var(--bg-surface)",
                    borderColor: "var(--border-hairline)",
                    boxShadow: "var(--shadow-xs)",
                  }}
                  title="在日历中查看"
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ background: p.accent }}
                  />
                  <span style={{ color: "var(--text-secondary)" }}>
                    {item.mark.title}
                  </span>
                  <span
                    className="tabular-nums text-[11px]"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {formatRelativeDayDistance(item.date).label}
                  </span>
                </button>
              );
            }
            const { task } = item;
            const { label, tone } = deadlineCountdown(task.date);
            const urgent = tone === "overdue" || tone === "today";
            const accent = getPalette(
              blocks.find((b) => b.id === task.blockId)?.color ?? "",
            ).accent;
            return (
              <span
                key={task.id}
                className="inline-flex items-center gap-1.5 h-6 pl-1.5 pr-2.5 rounded-full border text-[11.5px]"
                style={{
                  background: urgent ? "var(--danger-soft)" : "var(--bg-surface)",
                  borderColor: urgent
                    ? "color-mix(in srgb, var(--danger-ink) 30%, transparent)"
                    : "var(--border-hairline)",
                  boxShadow: urgent ? "none" : "var(--shadow-xs)",
                }}
              >
                <button
                  type="button"
                  onClick={() => onToggleTask(task.id)}
                  className="task-check w-3.5 h-3.5 rounded-full border-[1.5px] cursor-pointer hover:bg-[var(--bg-hover)]"
                  style={{ borderColor: urgent ? "var(--danger-ink)" : accent }}
                  title="标记为已完成"
                  aria-label={`完成：${task.title}`}
                />
                <button
                  type="button"
                  onClick={() => onOpenCalendar(task.date)}
                  className="inline-flex items-center gap-1.5 cursor-pointer hover:underline"
                  title={`${formatShortMonthDay(task.date)} 截止 · 在日历中查看`}
                >
                  <Flag
                    className="w-2.5 h-2.5 shrink-0"
                    style={{
                      color: urgent
                        ? DEADLINE_TONE_INK.overdue
                        : "var(--text-muted)",
                    }}
                  />
                  <span
                    className="font-medium max-w-[168px] truncate"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {task.title}
                  </span>
                  <span
                    className="tabular-nums font-semibold text-[11px]"
                    style={{ color: DEADLINE_TONE_INK[tone] }}
                  >
                    {label}
                  </span>
                </button>
              </span>
            );
          })}
          {hidden > 0 && (
            <button
              type="button"
              onClick={() => onOpenCalendar(selectedDate)}
              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[11px] font-medium tabular-nums cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
              style={{ color: "var(--text-muted)" }}
              title="在日历中查看全部临近事项"
            >
              <span>+{hidden}</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
