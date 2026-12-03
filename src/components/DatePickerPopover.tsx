import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  getMonthGrid,
  parseDateKey,
  shiftDateKey,
  todayKey,
  type DayTaskStat,
} from "../lib/dates";

const WEEK_HEADERS = ["一", "二", "三", "四", "五", "六", "日"] as const;

interface MiniCalendarProps {
  selectedDate: string;
  taskStatsByDate?: Map<string, DayTaskStat>;
  onSelectDate: (dateKey: string) => void;
  showQuickFooter?: boolean;
  compact?: boolean;
}

export function MiniCalendar({
  selectedDate,
  taskStatsByDate,
  onSelectDate,
  showQuickFooter = true,
  compact = false,
}: MiniCalendarProps) {
  const initial = parseDateKey(selectedDate);
  const [viewYear, setViewYear] = useState(initial.getFullYear());
  const [viewMonth, setViewMonth] = useState(initial.getMonth());

  // Sync displayed month when selectedDate changes externally
  useEffect(() => {
    const dt = parseDateKey(selectedDate);
    setViewYear(dt.getFullYear());
    setViewMonth(dt.getMonth());
  }, [selectedDate]);

  const cells = useMemo(
    () => getMonthGrid(viewYear, viewMonth),
    [viewYear, viewMonth],
  );

  const today = todayKey();
  const yesterday = shiftDateKey(today, -1);
  const tomorrow = shiftDateKey(today, 1);

  const goMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  return (
    <div className={compact ? "w-[236px]" : "w-[272px]"}>
      {/* Month Header */}
      <div className="flex items-center justify-between mb-2 px-0.5">
        <button
          type="button"
          onClick={() => goMonth(-1)}
          className="p-1 rounded-lg transition-colors hover:bg-[var(--bg-hover)]"
          style={{ color: "var(--text-secondary)" }}
          title="上个月"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <div
          className="text-[13px] font-semibold tracking-tight tabular-nums"
          style={{ color: "var(--text-primary)" }}
        >
          {viewYear} 年 {viewMonth + 1} 月
        </div>

        <button
          type="button"
          onClick={() => goMonth(1)}
          className="p-1 rounded-lg transition-colors hover:bg-[var(--bg-hover)]"
          style={{ color: "var(--text-secondary)" }}
          title="下个月"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* Weekday Labels */}
      <div className="grid grid-cols-7 mb-1">
        {WEEK_HEADERS.map((wd) => (
          <div
            key={wd}
            className="text-center text-[11px] font-medium py-1"
            style={{ color: "var(--text-muted)" }}
          >
            {wd}
          </div>
        ))}
      </div>

      {/* Day Grid */}
      <div className="grid grid-cols-7 gap-0.5">
        {cells.map((cell) => {
          const isSelected = cell.dateKey === selectedDate;
          const isToday = cell.dateKey === today;
          const stat = taskStatsByDate?.get(cell.dateKey);
          const hasOpen = (stat?.open ?? 0) > 0;
          const hasAllDone = (stat?.total ?? 0) > 0 && stat?.open === 0;

          let titleText = cell.dateKey;
          if (stat && stat.total > 0) {
            titleText =
              stat.open > 0
                ? `${cell.dateKey} · ${stat.open} 项待完成（共 ${stat.total} 项）`
                : `${cell.dateKey} · ${stat.total} 项已全部完成`;
          }

          return (
            <button
              key={cell.dateKey}
              type="button"
              onClick={() => onSelectDate(cell.dateKey)}
              title={titleText}
              className={`relative flex flex-col items-center justify-center rounded-xl transition-all tabular-nums ${
                compact ? "h-8 text-xs" : "h-9 text-[12.5px]"
              }`}
              style={{
                background: isSelected
                  ? "var(--text-primary)"
                  : isToday
                    ? "var(--bg-subtle)"
                    : "transparent",
                color: isSelected
                  ? "var(--bg-canvas)"
                  : !cell.inMonth
                    ? "var(--text-muted)"
                    : isToday
                      ? "var(--accent-ink)"
                      : "var(--text-primary)",
                opacity: !cell.inMonth && !isSelected ? 0.45 : 1,
                fontWeight: isSelected || isToday ? 600 : 400,
                boxShadow:
                  isToday && !isSelected
                    ? "inset 0 0 0 1px var(--border-strong)"
                    : "none",
              }}
            >
              <span className="leading-none">{cell.day}</span>
              {/* Subtle activity dot showing days that have tasks */}
              <span className="mt-1 h-1 flex items-center justify-center">
                {hasOpen ? (
                  <span
                    className="w-1 h-1 rounded-full"
                    style={{
                      background: isSelected
                        ? "var(--bg-canvas)"
                        : "var(--accent-ink)",
                    }}
                  />
                ) : hasAllDone ? (
                  <span
                    className="w-1 h-1 rounded-full"
                    style={{
                      background: isSelected ? "var(--bg-canvas)" : "var(--success-ink)",
                      opacity: isSelected ? 0.75 : 0.9,
                    }}
                  />
                ) : null}
              </span>
            </button>
          );
        })}
      </div>

      {/* Quick Footer + Legend */}
      {showQuickFooter && (
        <div
          className="mt-2.5 pt-2.5 border-t flex items-center justify-between gap-2"
          style={{ borderColor: "var(--border-hairline)" }}
        >
          <div className="flex items-center gap-1">
            {[
              { key: yesterday, label: "昨天" },
              { key: today, label: "今天" },
              { key: tomorrow, label: "明天" },
            ].map((item) => {
              const active = selectedDate === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => onSelectDate(item.key)}
                  className="px-2 py-1 rounded-lg text-[11px] font-medium transition-colors hover:bg-[var(--bg-hover)]"
                  style={{
                    background: active ? "var(--bg-subtle)" : "transparent",
                    color: active ? "var(--accent-ink)" : "var(--text-secondary)",
                  }}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          <div
            className="flex items-center gap-2 text-[10.5px]"
            style={{ color: "var(--text-muted)" }}
            title="蓝点表示该日有未完成任务，绿点表示已全部完成"
          >
            <span className="inline-flex items-center gap-1">
              <span
                className="w-1.5 h-1.5 rounded-full"
                style={{ background: "var(--accent-ink)" }}
              />
              待办
            </span>
            <span className="inline-flex items-center gap-1">
              <span
                className="w-1.5 h-1.5 rounded-full"
                style={{ background: "var(--success-ink)" }}
              />
              已毕
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
