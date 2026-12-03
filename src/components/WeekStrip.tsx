import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import {
  formatDateHeader,
  getWeekDays,
  parseDateKey,
  shiftDateKey,
  todayKey,
  type DayTaskStat,
} from "../lib/dates";
import { MiniCalendar } from "./DatePickerPopover";

interface WeekStripProps {
  selectedDate: string;
  taskStatsByDate: Map<string, DayTaskStat>;
  onSelectDate: (dateKey: string) => void;
}

export function WeekStrip({
  selectedDate,
  taskStatsByDate,
  onSelectDate,
}: WeekStripProps) {
  const days = getWeekDays(selectedDate);
  const today = todayKey();
  const [calendarOpen, setCalendarOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement | null>(null);

  // The strip shows day numbers only: the month (and a year other than this
  // one) is its label, and opens the month calendar.
  const selected = parseDateKey(selectedDate);
  const monthLabel =
    selected.getFullYear() === parseDateKey(today).getFullYear()
      ? `${selected.getMonth() + 1}月`
      : `${selected.getFullYear()}年${selected.getMonth() + 1}月`;

  // Close on an outside click or Escape
  useEffect(() => {
    if (!calendarOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (!pickerRef.current?.contains(e.target as Node)) {
        setCalendarOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setCalendarOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [calendarOpen]);

  return (
    <div
      className="relative z-20 flex items-center gap-1.5 rounded-2xl border px-2 py-1.5"
      style={{
        background: "var(--bg-surface)",
        borderColor: "var(--border-hairline)",
      }}
    >
      <div ref={pickerRef} className="relative shrink-0">
        <button
          type="button"
          onClick={() => setCalendarOpen((v) => !v)}
          aria-expanded={calendarOpen}
          className="flex items-center gap-1 pl-2.5 pr-1.5 py-2 rounded-xl text-[13px] font-semibold tabular-nums transition-colors hover:bg-[var(--bg-hover)]"
          style={{
            background: calendarOpen ? "var(--bg-hover)" : undefined,
            color: "var(--text-primary)",
          }}
          title="展开月历，跳到任意日期"
        >
          <span>{monthLabel}</span>
          <ChevronDown
            className={`w-3.5 h-3.5 opacity-55 transition-transform duration-150 ${
              calendarOpen ? "rotate-180" : ""
            }`}
          />
        </button>

        {calendarOpen && (
          <div
            className="absolute left-0 top-full mt-2 z-50 p-3 rounded-2xl border animate-fade-slide"
            style={{
              background: "var(--bg-surface)",
              borderColor: "var(--border-hairline)",
              boxShadow: "var(--shadow-float)",
            }}
          >
            <MiniCalendar
              selectedDate={selectedDate}
              taskStatsByDate={taskStatsByDate}
              onSelectDate={(nextDate) => {
                onSelectDate(nextDate);
                setCalendarOpen(false);
              }}
            />
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={() => onSelectDate(shiftDateKey(selectedDate, -7))}
        className="shrink-0 p-1.5 rounded-xl transition-colors hover:bg-[var(--bg-hover)]"
        style={{ color: "var(--text-muted)" }}
        title="上一周"
      >
        <ChevronLeft className="w-3.5 h-3.5" />
      </button>

      <div className="flex-1 grid grid-cols-7 gap-1">
        {days.map((d) => {
          const isSelected = d.dateKey === selectedDate;
          const isToday = d.dateKey === today;
          const stat = taskStatsByDate.get(d.dateKey);
          const hasOpen = (stat?.open ?? 0) > 0;
          const hasAllDone = (stat?.total ?? 0) > 0 && stat?.open === 0;
          const { main, weekday } = formatDateHeader(d.dateKey);

          const tooltip =
            stat && stat.total > 0
              ? stat.open > 0
                ? `${main} ${weekday} · ${stat.open} 项未完成 / 共 ${stat.total} 项`
                : `${main} ${weekday} · ${stat.total} 项全部完成`
              : `${main} ${weekday} · 暂无安排`;

          return (
            <button
              key={d.dateKey}
              type="button"
              onClick={() => onSelectDate(d.dateKey)}
              title={tooltip}
              className="group relative flex flex-col items-center justify-center py-1.5 px-1 rounded-xl transition-all"
              style={{
                background: isSelected
                  ? "var(--text-primary)"
                  : isToday
                    ? "var(--bg-subtle)"
                    : "transparent",
                color: isSelected
                  ? "var(--bg-canvas)"
                  : isToday
                    ? "var(--accent-ink)"
                    : "var(--text-secondary)",
                boxShadow: isSelected
                  ? "var(--shadow-card)"
                  : isToday
                    ? "inset 0 0 0 1px var(--border-strong)"
                    : "none",
              }}
            >
              <span
                className="text-[10.5px] leading-none font-medium"
                style={{
                  opacity: isSelected ? 0.78 : 0.75,
                }}
              >
                {isToday ? "今" : `周${d.weekdayShort}`}
              </span>

              <span
                className="mt-1 text-[13px] leading-none tabular-nums"
                style={{
                  fontWeight: isSelected || isToday ? 600 : 500,
                  color: isSelected
                    ? "var(--bg-canvas)"
                    : isToday
                      ? "var(--accent-ink)"
                      : "var(--text-primary)",
                }}
              >
                {d.day}
              </span>

              {/* Tiny task count / status dot */}
              <span className="mt-1 h-1.5 flex items-center justify-center gap-0.5">
                {hasOpen ? (
                  <>
                    <span
                      className="w-1.5 h-1.5 rounded-full"
                      style={{
                        background: isSelected
                          ? "var(--bg-canvas)"
                          : "var(--accent-ink)",
                      }}
                    />
                    {(stat?.open ?? 0) > 1 && (
                      <span
                        className="text-[9px] leading-none font-semibold tabular-nums"
                        style={{
                          color: isSelected
                            ? "var(--bg-canvas)"
                            : "var(--accent-ink)",
                          opacity: 0.9,
                        }}
                      >
                        {stat!.open}
                      </span>
                    )}
                  </>
                ) : hasAllDone ? (
                  <span
                    className="w-1.5 h-1.5 rounded-full"
                    style={{
                      background: isSelected ? "var(--bg-canvas)" : "#6FA38A",
                    }}
                  />
                ) : null}
              </span>
            </button>
          );
        })}
      </div>

      <button
        type="button"
        onClick={() => onSelectDate(shiftDateKey(selectedDate, 7))}
        className="shrink-0 p-1.5 rounded-xl transition-colors hover:bg-[var(--bg-hover)]"
        style={{ color: "var(--text-muted)" }}
        title="下一周"
      >
        <ChevronRight className="w-3.5 h-3.5" />
      </button>

      {selectedDate !== today && (
        <button
          type="button"
          onClick={() => onSelectDate(today)}
          className="shrink-0 px-2.5 py-1.5 rounded-xl text-xs font-medium transition-colors hover:bg-[var(--bg-hover)]"
          style={{ color: "var(--accent-ink)" }}
          title="跳回今天"
        >
          回到今天
        </button>
      )}
    </div>
  );
}
