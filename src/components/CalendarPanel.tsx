import { useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Flag,
  Maximize2,
  Minimize2,
  Plus,
  X,
} from "lucide-react";
import type { DayMark, ProjectBlock, Task } from "../mygo";
import { BLOCK_PALETTES, getPalette, type PaletteKey } from "../lib/colors";
import {
  agendaOf,
  buildAgendaByDate,
  deadlineCountdown,
  shiftMonthKey,
  DEADLINE_TONE_INK,
  type DayAgenda,
} from "../lib/calendar";
import {
  formatDateHeader,
  getMonthGrid,
  getWeekDays,
  parseDateKey,
  shiftDateKey,
  todayKey,
} from "../lib/dates";
import { BlockChips } from "./BlockChips";

const WEEK_HEADERS = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"] as const;
const EXPANDED_STORAGE_KEY = "schednautix:calendar-expanded";

type MarkKind = "deadline" | "event";

interface CalendarPanelProps {
  selectedDate: string;
  tasks: Task[];
  dayMarks: DayMark[];
  blocks: ProjectBlock[];
  isDark: boolean;
  onSelectDate: (dateKey: string) => void;
  /** Adds a task due on that date (a DDL) to a color block. */
  onAddDeadline: (date: string, title: string, blockId: string) => Promise<void>;
  onSaveMark: (mark: {
    id?: string;
    date: string;
    title: string;
    color: PaletteKey;
    yearly: boolean;
  }) => Promise<void>;
  onDeleteMark: (id: string) => void;
}

function loadExpanded(): boolean {
  try {
    return window.localStorage.getItem(EXPANDED_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * The calendar above the task board. Each day shows what is pinned to it:
 * deadlines (tasks due that day), annotations such as a birthday or a release
 * day, and how many ordinary tasks are open or done. One week by default, the
 * whole month when expanded.
 */
export function CalendarPanel({
  selectedDate,
  tasks,
  dayMarks,
  blocks,
  isDark,
  onSelectDate,
  onAddDeadline,
  onSaveMark,
  onDeleteMark,
}: CalendarPanelProps) {
  const [expanded, setExpanded] = useState(loadExpanded);
  const [composing, setComposing] = useState(false);
  const [kind, setKind] = useState<MarkKind>("deadline");
  const [title, setTitle] = useState("");
  const [blockId, setBlockId] = useState("");
  const [color, setColor] = useState<PaletteKey>("rose");
  const [yearly, setYearly] = useState(false);
  const [editingMarkId, setEditingMarkId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const today = todayKey();
  const agendaByDate = useMemo(
    () => buildAgendaByDate(tasks, dayMarks),
    [tasks, dayMarks],
  );
  const blockById = useMemo(
    () => new Map(blocks.map((b) => [b.id, b])),
    [blocks],
  );

  const selected = parseDateKey(selectedDate);
  const cells = expanded
    ? getMonthGrid(selected.getFullYear(), selected.getMonth())
    : getWeekDays(selectedDate).map((d) => ({
        dateKey: d.dateKey,
        day: d.day,
        inMonth: true,
      }));
  const monthLabel = `${selected.getFullYear()}年${selected.getMonth() + 1}月`;
  const selectedInfo = formatDateHeader(selectedDate);
  const selectedAgenda = agendaOf(agendaByDate, selectedDate);

  useEffect(() => {
    if (composing) inputRef.current?.focus();
  }, [composing, selectedDate, kind]);

  const toggleExpanded = () => {
    setExpanded((v) => {
      try {
        window.localStorage.setItem(EXPANDED_STORAGE_KEY, v ? "0" : "1");
      } catch {
        // Only a remembered preference.
      }
      return !v;
    });
  };

  const step = (direction: -1 | 1) =>
    onSelectDate(
      expanded
        ? shiftMonthKey(selectedDate, direction)
        : shiftDateKey(selectedDate, direction * 7),
    );

  const openComposer = (date: string) => {
    if (date !== selectedDate) onSelectDate(date);
    setEditingMarkId(null);
    setTitle("");
    setBlockId((curr) => curr || blocks[0]?.id || "");
    setComposing(true);
  };

  const editMark = (mark: DayMark) => {
    setEditingMarkId(mark.id);
    setKind("event");
    setTitle(mark.title);
    setColor(getPalette(mark.color).key);
    setYearly(Boolean(mark.yearly));
    setComposing(true);
  };

  const closeComposer = () => {
    setComposing(false);
    setEditingMarkId(null);
    setTitle("");
  };

  const submit = async () => {
    const trimmed = title.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    try {
      if (kind === "deadline" && !editingMarkId) {
        await onAddDeadline(selectedDate, trimmed, blockId || blocks[0]?.id || "");
      } else {
        await onSaveMark({
          id: editingMarkId ?? undefined,
          date: selectedDate,
          title: trimmed,
          color,
          yearly,
        });
      }
      // Stay open for the next one: marking a calendar tends to come in runs.
      setTitle("");
      setEditingMarkId(null);
      setYearly(false);
    } finally {
      setSaving(false);
    }
  };

  const navButton =
    "p-1.5 rounded-lg transition-colors hover:bg-[var(--bg-hover)]";

  return (
    <section
      className="rounded-2xl border px-3 py-2.5"
      style={{
        background: "var(--bg-surface)",
        borderColor: "var(--border-hairline)",
      }}
    >
      {/* Header: month, navigation, view size */}
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => step(-1)}
            className={navButton}
            style={{ color: "var(--text-muted)" }}
            title={expanded ? "上个月" : "上一周"}
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <span
            className="px-1 text-[13px] font-semibold tabular-nums"
            style={{ color: "var(--text-primary)" }}
          >
            {monthLabel}
          </span>
          <button
            type="button"
            onClick={() => step(1)}
            className={navButton}
            style={{ color: "var(--text-muted)" }}
            title={expanded ? "下个月" : "下一周"}
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
          {selectedDate !== today && (
            <button
              type="button"
              onClick={() => onSelectDate(today)}
              className="ml-1 px-2 py-1 rounded-lg text-xs font-medium transition-colors hover:bg-[var(--bg-hover)]"
              style={{ color: "var(--accent-ink)" }}
            >
              回到今天
            </button>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => (composing ? closeComposer() : openComposer(selectedDate))}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium transition-colors hover:bg-[var(--bg-hover)]"
            style={{
              background: composing ? "var(--bg-hover)" : undefined,
              color: "var(--text-secondary)",
            }}
            title="给选中的日期添加 DDL 或事件标注"
          >
            <Flag className="w-3.5 h-3.5" />
            <span>标注</span>
          </button>
          <button
            type="button"
            onClick={toggleExpanded}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium transition-colors hover:bg-[var(--bg-hover)]"
            style={{ color: "var(--text-secondary)" }}
            title={expanded ? "收起为一周" : "展开整月"}
          >
            {expanded ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
            <span>{expanded ? "收起" : "整月"}</span>
          </button>
        </div>
      </div>

      {/* Weekday header and day cells */}
      <div className="grid grid-cols-7 gap-1">
        {WEEK_HEADERS.map((name) => (
          <div
            key={name}
            className="px-1.5 text-[10.5px] font-medium"
            style={{ color: "var(--text-muted)" }}
          >
            {name}
          </div>
        ))}
        {cells.map((cell) => (
          <DayCell
            key={cell.dateKey}
            dateKey={cell.dateKey}
            day={cell.day}
            inMonth={cell.inMonth}
            isToday={cell.dateKey === today}
            isSelected={cell.dateKey === selectedDate}
            agenda={agendaOf(agendaByDate, cell.dateKey)}
            blockById={blockById}
            isDark={isDark}
            maxItems={2}
            compact={expanded}
            onSelect={() => onSelectDate(cell.dateKey)}
            onAdd={() => openComposer(cell.dateKey)}
          />
        ))}
      </div>

      {/* The selected day's annotations, and the composer */}
      {(selectedAgenda.marks.length > 0 || composing) && (
        <div
          className="mt-2.5 pt-2.5 border-t space-y-2"
          style={{ borderColor: "var(--border-hairline)" }}
        >
          {selectedAgenda.marks.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className="inline-flex items-center gap-1 text-[11px]"
                style={{ color: "var(--text-muted)" }}
              >
                <CalendarDays className="w-3 h-3" />
                {selectedInfo.main} {selectedInfo.weekday}
              </span>
              {selectedAgenda.marks.map((mark) => {
                const p = getPalette(mark.color);
                return (
                  <span
                    key={mark.id}
                    className="group/mark inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-full text-[11.5px] font-medium"
                    style={{
                      background: isDark ? p.accentSoftDark : p.accentSoftLight,
                      color: isDark ? p.headerInkDark : p.headerInkLight,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => editMark(mark)}
                      title="点击修改"
                    >
                      {mark.title}
                      {mark.yearly ? " · 每年" : ""}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteMark(mark.id)}
                      className="p-0.5 rounded-full opacity-50 hover:opacity-100 hover:bg-[var(--bg-hover)]"
                      title="删除标注"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </span>
                );
              })}
            </div>
          )}

          {composing && (
            <div className="space-y-2 animate-fade-slide">
              <div className="flex items-center gap-2">
                {!editingMarkId && (
                  <div
                    className="shrink-0 inline-flex items-center p-0.5 rounded-xl border"
                    style={{
                      background: "var(--bg-subtle)",
                      borderColor: "var(--border-hairline)",
                    }}
                  >
                    {(
                      [
                        { key: "deadline", label: "DDL" },
                        { key: "event", label: "事件" },
                      ] as const
                    ).map((option) => {
                      const active = kind === option.key;
                      return (
                        <button
                          key={option.key}
                          type="button"
                          onClick={() => setKind(option.key)}
                          className="px-2 py-1 rounded-lg text-[11.5px] font-medium transition-all"
                          style={{
                            background: active ? "var(--bg-surface)" : "transparent",
                            color: active ? "var(--text-primary)" : "var(--text-muted)",
                            boxShadow: active ? "var(--shadow-card)" : "none",
                          }}
                        >
                          {option.label}
                        </button>
                      );
                    })}
                  </div>
                )}
                <input
                  ref={inputRef}
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing) return;
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void submit();
                    } else if (e.key === "Escape") {
                      e.stopPropagation();
                      closeComposer();
                    }
                  }}
                  placeholder={
                    kind === "deadline" && !editingMarkId
                      ? `${selectedInfo.main}截止的事项，例如「交论文终稿」——会成为当天色块里的任务`
                      : `${selectedInfo.main}的事件，例如「发版日」「妈妈生日」`
                  }
                  className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl border text-[13px] bg-transparent outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)]"
                  style={{
                    borderColor: "var(--border-hairline)",
                    color: "var(--text-primary)",
                  }}
                />
                <button
                  type="button"
                  onClick={() => void submit()}
                  disabled={!title.trim() || saving}
                  className="shrink-0 px-2.5 py-1.5 rounded-xl text-xs font-medium transition-opacity disabled:opacity-35 hover:opacity-90"
                  style={{ background: "var(--text-primary)", color: "var(--bg-canvas)" }}
                >
                  {editingMarkId ? "保存" : "添加"}
                </button>
                <button
                  type="button"
                  onClick={closeComposer}
                  className="shrink-0 p-1.5 rounded-lg hover:bg-[var(--bg-hover)]"
                  style={{ color: "var(--text-muted)" }}
                  title="收起 (Esc)"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              {kind === "deadline" && !editingMarkId ? (
                <BlockChips
                  blocks={blocks}
                  selectedId={blockId}
                  isDark={isDark}
                  onSelect={setBlockId}
                />
              ) : (
                <div className="flex items-center gap-1.5">
                  {BLOCK_PALETTES.map((p) => (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => setColor(p.key)}
                      className="w-4 h-4 rounded-full transition-transform hover:scale-110"
                      style={{
                        background: p.accent,
                        boxShadow:
                          color === p.key
                            ? "0 0 0 2px var(--bg-surface), 0 0 0 3.5px var(--text-primary)"
                            : "none",
                      }}
                      title={p.label}
                      aria-label={`颜色：${p.label}`}
                    />
                  ))}
                  <label
                    className="ml-2 inline-flex items-center gap-1.5 text-[11.5px] cursor-pointer"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    <input
                      type="checkbox"
                      checked={yearly}
                      onChange={(e) => setYearly(e.target.checked)}
                      className="rounded"
                    />
                    <span>每年重复（生日、纪念日）</span>
                  </label>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

interface DayCellProps {
  dateKey: string;
  day: number;
  inMonth: boolean;
  isToday: boolean;
  isSelected: boolean;
  agenda: DayAgenda;
  blockById: Map<string, ProjectBlock>;
  isDark: boolean;
  maxItems: number;
  /** Shorter cells, for the month grid. */
  compact: boolean;
  onSelect: () => void;
  onAdd: () => void;
}

function DayCell({
  dateKey,
  day,
  inMonth,
  isToday,
  isSelected,
  agenda,
  blockById,
  isDark,
  maxItems,
  compact,
  onSelect,
  onAdd,
}: DayCellProps) {
  const items = [
    ...agenda.deadlines.map((task) => ({ type: "deadline" as const, task })),
    ...agenda.marks.map((mark) => ({ type: "event" as const, mark })),
  ];
  const shown = items.slice(0, maxItems);
  const hidden = items.length - shown.length;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onDoubleClick={onAdd}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      }}
      className={`group/cell relative ${compact ? "min-h-[50px]" : "min-h-[68px]"} rounded-xl border px-1.5 py-1 text-left cursor-pointer transition-colors hover:bg-[var(--bg-hover)]`}
      style={{
        background: isSelected ? "var(--bg-subtle)" : "transparent",
        borderColor: isSelected ? "var(--text-primary)" : "transparent",
        opacity: inMonth ? 1 : 0.4,
      }}
      title="单击查看当天任务，双击添加标注"
    >
      <div className="flex items-center justify-between">
        <span
          className="inline-flex items-center justify-center min-w-[20px] h-5 px-1 rounded-full text-[12px] tabular-nums"
          style={{
            background: isToday ? "var(--accent-ink)" : "transparent",
            color: isToday ? "#fff" : "var(--text-primary)",
            fontWeight: isToday || isSelected ? 600 : 500,
          }}
        >
          {day}
        </span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onAdd();
          }}
          className="p-0.5 rounded-md opacity-0 group-hover/cell:opacity-100 focus:opacity-100 transition-opacity hover:bg-[var(--bg-hover)]"
          style={{ color: "var(--text-muted)" }}
          title="添加 DDL 或事件标注"
        >
          <Plus className="w-3 h-3" />
        </button>
      </div>

      <div className="mt-0.5 space-y-0.5">
        {shown.map((item) => {
          if (item.type === "deadline") {
            const { task } = item;
            const tone = deadlineCountdown(dateKey).tone;
            const accent = getPalette(blockById.get(task.blockId)?.color ?? "").accent;
            return (
              <div
                key={task.id}
                className="flex items-center gap-1 text-[10.5px] leading-tight font-medium"
                style={{
                  color: task.done
                    ? "var(--text-muted)"
                    : tone === "overdue" || tone === "today"
                      ? DEADLINE_TONE_INK.overdue
                      : "var(--text-primary)",
                  textDecoration: task.done ? "line-through" : "none",
                }}
                title={`DDL：${task.title}`}
              >
                <Flag
                  className="w-2.5 h-2.5 shrink-0"
                  style={{ color: task.done ? "var(--text-muted)" : accent, fill: "currentColor" }}
                />
                <span className="truncate">{task.title}</span>
              </div>
            );
          }
          const p = getPalette(item.mark.color);
          return (
            <div
              key={item.mark.id}
              className="px-1 rounded text-[10.5px] leading-tight truncate"
              style={{
                background: isDark ? p.accentSoftDark : p.accentSoftLight,
                color: isDark ? p.headerInkDark : p.headerInkLight,
              }}
              title={item.mark.title}
            >
              {item.mark.title}
            </div>
          );
        })}
        {hidden > 0 && (
          <div className="text-[10px] leading-tight" style={{ color: "var(--text-muted)" }}>
            还有 {hidden} 项
          </div>
        )}
      </div>

      {(agenda.open > 0 || agenda.done > 0) && (
        <div
          className="mt-0.5 flex items-center gap-1.5 text-[10px] leading-tight tabular-nums"
          style={{ color: "var(--text-muted)" }}
        >
          {agenda.open > 0 && (
            <span className="inline-flex items-center gap-0.5" title={`${agenda.open} 项未完成`}>
              <span className="w-1.5 h-1.5 rounded-full" style={{ background: "var(--accent-ink)" }} />
              {agenda.open}
            </span>
          )}
          {agenda.done > 0 && (
            <span className="inline-flex items-center gap-0.5" title={`${agenda.done} 项已完成`}>
              <span className="w-1.5 h-1.5 rounded-full" style={{ background: "#6FA38A" }} />
              {agenda.done}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
