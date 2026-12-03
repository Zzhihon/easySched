import { useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Flag,
  Repeat,
  X,
} from "lucide-react";
import type { DayMark, ProjectBlock, Task } from "../mygo";
import { BLOCK_PALETTES, getPalette, type PaletteKey } from "../lib/colors";
import {
  agendaOf,
  deadlineCountdown,
  shiftMonthKey,
  DEADLINE_TONE_INK,
  type DayAgenda,
} from "../lib/calendar";
import {
  formatDateHeader,
  formatRelativeDayDistance,
  getMonthGrid,
  parseDateKey,
  todayKey,
} from "../lib/dates";
import { BlockChips } from "./BlockChips";

const WEEK_HEADERS = [
  "周一",
  "周二",
  "周三",
  "周四",
  "周五",
  "周六",
  "周日",
] as const;
const MAX_CELL_ITEMS = 3;

type EntryKind = "deadline" | "event" | "task";

const ENTRY_KINDS: { key: EntryKind; label: string; hint: string }[] = [
  { key: "deadline", label: "DDL", hint: "这一天截止的事项，例如「交论文终稿」" },
  {
    key: "event",
    label: "事件",
    hint: "不需要勾选的标注，例如「发版日」「妈妈生日」",
  },
  { key: "task", label: "任务", hint: "提前排到这一天的普通任务" },
];

interface CalendarViewProps {
  /** The day the calendar has selected: its own, apart from the task board's. */
  date: string;
  onChangeDate: (dateKey: string) => void;
  tasks: Task[];
  agendaByDate: Map<string, DayAgenda>;
  blocks: ProjectBlock[];
  isDark: boolean;
  onAddTask: (
    date: string,
    title: string,
    blockId: string,
    deadline: boolean,
  ) => Promise<void>;
  onSaveMark: (mark: {
    id?: string;
    date: string;
    title: string;
    color: PaletteKey;
    yearly: boolean;
  }) => Promise<void>;
  onDeleteMark: (id: string) => void;
  onToggleTask: (taskId: string) => void;
  onOpenInTasks: (dateKey: string) => void;
}

/**
 * The calendar section: a unified hairline month sheet to plan ahead and look
 * back on, paired with a calm right-hand detail pane for the selected day.
 */
export function CalendarView({
  date,
  onChangeDate,
  tasks,
  agendaByDate,
  blocks,
  isDark,
  onAddTask,
  onSaveMark,
  onDeleteMark,
  onToggleTask,
  onOpenInTasks,
}: CalendarViewProps) {
  const [kind, setKind] = useState<EntryKind>("deadline");
  const [title, setTitle] = useState("");
  const [blockId, setBlockId] = useState("");
  const [color, setColor] = useState<PaletteKey>("rose");
  const [yearly, setYearly] = useState(false);
  const [editingMarkId, setEditingMarkId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const today = todayKey();
  const selected = parseDateKey(date);
  const monthPrefix = date.slice(0, 7);
  const cells = useMemo(
    () => getMonthGrid(selected.getFullYear(), selected.getMonth()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [monthPrefix],
  );
  const blockById = useMemo(
    () => new Map(blocks.map((b) => [b.id, b])),
    [blocks],
  );
  const agenda = agendaOf(agendaByDate, date);
  const dayTasks = useMemo(
    () =>
      tasks
        .filter((t) => t.date === date)
        .sort(
          (a, b) =>
            Number(a.done) - Number(b.done) ||
            Number(b.deadline) - Number(a.deadline),
        ),
    [tasks, date],
  );

  // Subtle month overview for the header.
  const monthStats = useMemo(() => {
    let openDeadlines = 0;
    let marks = 0;
    for (const c of cells) {
      if (!c.inMonth) continue;
      const a = agendaOf(agendaByDate, c.dateKey);
      openDeadlines += a.deadlines.filter((t) => !t.done).length;
      marks += a.marks.length;
    }
    return { openDeadlines, marks };
  }, [cells, agendaByDate]);

  const info = formatDateHeader(date);
  const relative = formatRelativeDayDistance(date);
  const isPast = date < today;
  const activeBlockId = blocks.some((b) => b.id === blockId)
    ? blockId
    : (blocks[0]?.id ?? "");
  const entersMark = kind === "event" || editingMarkId !== null;

  // Another day starts a fresh entry.
  useEffect(() => {
    setEditingMarkId(null);
    setTitle("");
    setYearly(false);
  }, [date]);

  const editMark = (mark: DayMark) => {
    setEditingMarkId(mark.id);
    setTitle(mark.title);
    setColor(getPalette(mark.color).key);
    setYearly(Boolean(mark.yearly));
    inputRef.current?.focus();
  };

  const cancelEdit = () => {
    setEditingMarkId(null);
    setTitle("");
    setYearly(false);
  };

  const submit = async () => {
    const trimmed = title.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    try {
      if (entersMark) {
        await onSaveMark({
          id: editingMarkId ?? undefined,
          date,
          title: trimmed,
          color,
          yearly,
        });
      } else {
        await onAddTask(date, trimmed, activeBlockId, kind === "deadline");
      }
      cancelEdit();
    } finally {
      setSaving(false);
    }
  };

  const rowCount = cells.length / 7;

  return (
    <div className="flex-1 min-h-0 flex overflow-hidden">
      {/* Month sheet */}
      <main className="flex-1 min-w-0 h-full flex flex-col px-5 py-4">
        <div className="flex items-center justify-between gap-3 mb-3">
          <div className="flex items-baseline gap-3 min-w-0">
            <h1
              className="font-display text-[21px] font-semibold leading-tight tabular-nums"
              style={{ color: "var(--text-primary)" }}
            >
              {selected.getFullYear()}年{selected.getMonth() + 1}月
            </h1>
            {(monthStats.openDeadlines > 0 || monthStats.marks > 0) && (
              <div
                className="flex items-center gap-2 text-[11.5px] tabular-nums"
                style={{ color: "var(--text-muted)" }}
              >
                {monthStats.openDeadlines > 0 && (
                  <span className="inline-flex items-center gap-1">
                    <Flag
                      className="w-2.5 h-2.5"
                      style={{ color: "var(--danger-ink)" }}
                    />
                    <span>{monthStats.openDeadlines} 个待办 DDL</span>
                  </span>
                )}
                {monthStats.marks > 0 && (
                  <span>{monthStats.marks} 项事件</span>
                )}
              </div>
            )}
          </div>

          {/* Grouped month navigation cluster (Cal.com / Apple Calendar inspired) */}
          <div
            className="inline-flex items-center rounded-[10px] border overflow-hidden"
            style={{
              background: "var(--bg-surface)",
              borderColor: "var(--border-hairline)",
              boxShadow:
                "inset 0 1px 0 var(--surface-highlight), var(--shadow-xs)",
            }}
          >
            <button
              type="button"
              onClick={() => onChangeDate(shiftMonthKey(date, -1))}
              className="inline-flex items-center justify-center w-8 h-7 cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
              style={{ color: "var(--text-secondary)" }}
              title="上个月"
              aria-label="上个月"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onChangeDate(today)}
              disabled={date === today}
              className="px-2.5 h-7 text-[12px] font-medium border-x cursor-pointer transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-45 disabled:cursor-default"
              style={{
                borderColor: "var(--border-hairline)",
                color:
                  date === today
                    ? "var(--text-muted)"
                    : "var(--text-primary)",
              }}
              title="回到今天"
            >
              今天
            </button>
            <button
              type="button"
              onClick={() => onChangeDate(shiftMonthKey(date, 1))}
              className="inline-flex items-center justify-center w-8 h-7 cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
              style={{ color: "var(--text-secondary)" }}
              title="下个月"
              aria-label="下个月"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Unified architectural calendar sheet */}
        <div className="calendar-sheet flex-1 min-h-0 flex flex-col">
          {/* Weekday header row */}
          <div
            className="grid grid-cols-7 border-b shrink-0"
            style={{
              borderColor: "var(--border-hairline)",
              background: "var(--bg-sidebar)",
            }}
          >
            {WEEK_HEADERS.map((name, i) => {
              const isWeekend = i >= 5;
              return (
                <div
                  key={name}
                  className="px-2.5 py-2 text-[11px] font-semibold tracking-[0.02em]"
                  style={{
                    color: isWeekend
                      ? "var(--text-muted)"
                      : "var(--text-secondary)",
                    opacity: isWeekend ? 0.78 : 1,
                  }}
                >
                  {name}
                </div>
              );
            })}
          </div>

          {/* Hairline-ruled day grid */}
          <div
            className="flex-1 min-h-0 grid grid-cols-7"
            style={{
              gridTemplateRows: `repeat(${rowCount}, minmax(0, 1fr))`,
            }}
          >
            {cells.map((cell, idx) => {
              const col = idx % 7;
              const row = Math.floor(idx / 7);
              return (
                <DayCell
                  key={cell.dateKey}
                  dateKey={cell.dateKey}
                  day={cell.day}
                  inMonth={cell.inMonth}
                  isWeekend={col >= 5}
                  hasRightBorder={col < 6}
                  hasTopBorder={row > 0}
                  isToday={cell.dateKey === today}
                  isSelected={cell.dateKey === date}
                  agenda={agendaOf(agendaByDate, cell.dateKey)}
                  blockById={blockById}
                  isDark={isDark}
                  onSelect={() => onChangeDate(cell.dateKey)}
                />
              );
            })}
          </div>
        </div>
      </main>

      {/* The selected day detail sidebar */}
      <aside
        className="w-[332px] lg:w-[356px] shrink-0 h-full flex flex-col border-l"
        style={{
          borderColor: "var(--border-hairline)",
          background: "var(--bg-sidebar)",
        }}
      >
        <div className="px-4 pt-4 pb-2.5 flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-2 min-w-0">
            <h2
              className="text-[15px] font-semibold tracking-tight tabular-nums"
              style={{ color: "var(--text-primary)" }}
            >
              {info.main}
            </h2>
            <span
              className="text-[11.5px]"
              style={{ color: "var(--text-muted)" }}
            >
              {info.weekday} · {relative.label}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onOpenInTasks(date)}
            className="btn btn-xs shrink-0"
            style={{ color: "var(--accent-ink)" }}
            title="在任务页打开这一天，使用完整的色块面板"
          >
            <span>色块面板</span>
            <ArrowUpRight className="w-3 h-3" />
          </button>
        </div>

        {/* Entry composer */}
        <div className="px-3.5 pb-3">
          <div className="surface-card rounded-2xl p-3 space-y-2.5 transition-shadow focus-within:ring-2 focus-within:ring-[var(--accent-soft)] focus-within:border-[var(--accent-ink)]">
            {editingMarkId ? (
              <div
                className="flex items-center justify-between text-[11.5px] font-medium"
                style={{ color: "var(--text-secondary)" }}
              >
                <span>修改事件标注</span>
                <button
                  type="button"
                  onClick={cancelEdit}
                  className="btn btn-xs btn-icon"
                  title="取消修改"
                  aria-label="取消修改"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ) : (
              <div className="segmented" role="group" aria-label="添加的类型">
                {ENTRY_KINDS.map((option) => {
                  const active = kind === option.key;
                  return (
                    <button
                      key={option.key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setKind(option.key);
                        inputRef.current?.focus();
                      }}
                      className="segmented-item"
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
                } else if (e.key === "Escape" && editingMarkId) {
                  cancelEdit();
                }
              }}
              placeholder={
                ENTRY_KINDS.find((o) => o.key === (entersMark ? "event" : kind))
                  ?.hint
              }
              className="w-full text-[13px] bg-transparent outline-none placeholder:text-[var(--text-muted)]"
              style={{ color: "var(--text-primary)" }}
            />

            {entersMark ? (
              <div className="flex flex-wrap items-center gap-1.5">
                {BLOCK_PALETTES.map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => setColor(p.key)}
                    className="w-4 h-4 rounded-full cursor-pointer transition-transform hover:scale-110"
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
                <button
                  type="button"
                  aria-pressed={yearly}
                  onClick={() => setYearly((v) => !v)}
                  className="chip ml-auto !h-[22px] !text-[11px]"
                >
                  <Repeat className="w-2.5 h-2.5" />
                  <span>每年</span>
                </button>
              </div>
            ) : (
              <BlockChips
                blocks={blocks}
                selectedId={activeBlockId}
                isDark={isDark}
                onSelect={setBlockId}
              />
            )}

            <div className="flex items-center justify-between pt-0.5">
              <span
                className="inline-flex items-center gap-1 text-[10.5px]"
                style={{ color: "var(--text-muted)" }}
              >
                <kbd className="kbd">↵</kbd>
                <span>提交</span>
              </span>
              <button
                type="button"
                onClick={() => void submit()}
                disabled={!title.trim() || saving}
                className="btn btn-sm btn-primary"
              >
                {editingMarkId ? "保存" : `添加到 ${info.main}`}
              </button>
            </div>
          </div>
        </div>

        {/* What the day holds */}
        <div className="flex-1 overflow-y-auto px-3.5 pb-4 space-y-3">
          {agenda.marks.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {agenda.marks.map((mark) => {
                const p = getPalette(mark.color);
                return (
                  <span
                    key={mark.id}
                    className="inline-flex items-center gap-1.5 pl-2.5 pr-1 py-0.5 rounded-full text-[11.5px] font-medium"
                    style={{
                      background: isDark ? p.accentSoftDark : p.accentSoftLight,
                      color: isDark ? p.headerInkDark : p.headerInkLight,
                    }}
                  >
                    <span
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{ background: p.accent }}
                    />
                    <button
                      type="button"
                      onClick={() => editMark(mark)}
                      className="cursor-pointer hover:underline"
                      title="点击修改"
                    >
                      {mark.title}
                      {mark.yearly ? " · 每年" : ""}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteMark(mark.id)}
                      className="p-0.5 rounded-full opacity-55 cursor-pointer hover:opacity-100 hover:bg-[var(--bg-hover)]"
                      title="删除标注"
                      aria-label={`删除标注「${mark.title}」`}
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </span>
                );
              })}
            </div>
          )}

          {dayTasks.length === 0 ? (
            agenda.marks.length === 0 && (
              <div
                className="text-center py-10 px-4 text-xs leading-relaxed"
                style={{ color: "var(--text-muted)" }}
              >
                {isPast
                  ? "这一天没有留下记录"
                  : "这一天还没有安排，在上方添加 DDL、事件或任务"}
              </div>
            )
          ) : (
            <div>
              <div
                className="flex items-center gap-1.5 mb-1.5 px-1 text-[11px] font-medium tabular-nums"
                style={{ color: "var(--text-muted)" }}
              >
                {isPast && <Archive className="w-3 h-3" />}
                <span>
                  {isPast ? "当天记录" : "当天任务"} · 已完成{" "}
                  {dayTasks.filter((t) => t.done).length} / {dayTasks.length}
                </span>
              </div>
              <ul className="space-y-0.5">
                {dayTasks.map((task) => {
                  const block = blockById.get(task.blockId);
                  const accent = getPalette(block?.color ?? "").accent;
                  const countdown =
                    task.deadline && !task.done
                      ? deadlineCountdown(task.date)
                      : null;
                  return (
                    <li
                      key={task.id}
                      className="flex items-start gap-2.5 px-2 py-2 rounded-xl transition-colors hover:bg-[var(--bg-hover)]"
                    >
                      <button
                        type="button"
                        onClick={() => onToggleTask(task.id)}
                        className={`task-check mt-0.5 shrink-0 w-4 h-4 rounded-full border-[1.5px] flex items-center justify-center cursor-pointer ${
                          task.done ? "animate-check-pop" : ""
                        }`}
                        style={{
                          borderColor: accent,
                          background: task.done ? accent : "transparent",
                        }}
                        title={task.done ? "标记为未完成" : "标记为已完成"}
                        aria-label={task.title}
                      >
                        {task.done && (
                          <Check
                            className="w-2.5 h-2.5 text-white"
                            strokeWidth={3}
                          />
                        )}
                      </button>
                      <div className="min-w-0 flex-1">
                        <div
                          className={`text-[13px] leading-snug break-words ${
                            task.done ? "line-through opacity-45" : ""
                          }`}
                          style={{ color: "var(--text-primary)" }}
                        >
                          {task.title}
                        </div>
                        <div
                          className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[10.5px] tabular-nums"
                          style={{ color: "var(--text-muted)" }}
                        >
                          {block && (
                            <span className="inline-flex items-center gap-1">
                              <span
                                className="w-1.5 h-1.5 rounded-full"
                                style={{ background: accent }}
                              />
                              <span>{block.name}</span>
                            </span>
                          )}
                          {task.deadline && (
                            <span
                              className="inline-flex items-center gap-0.5 font-semibold"
                              style={{
                                color: countdown
                                  ? DEADLINE_TONE_INK[countdown.tone]
                                  : "var(--text-muted)",
                              }}
                            >
                              <Flag className="w-2.5 h-2.5" />
                              {countdown ? countdown.label : "DDL"}
                            </span>
                          )}
                          {task.reminderTime && <span>{task.reminderTime}</span>}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}

interface DayCellProps {
  dateKey: string;
  day: number;
  inMonth: boolean;
  isWeekend: boolean;
  hasRightBorder: boolean;
  hasTopBorder: boolean;
  isToday: boolean;
  isSelected: boolean;
  agenda: DayAgenda;
  blockById: Map<string, ProjectBlock>;
  isDark: boolean;
  onSelect: () => void;
}

function DayCell({
  dateKey,
  day,
  inMonth,
  isWeekend,
  hasRightBorder,
  hasTopBorder,
  isToday,
  isSelected,
  agenda,
  blockById,
  isDark,
  onSelect,
}: DayCellProps) {
  const items = [
    ...agenda.deadlines.map((task) => ({ type: "deadline" as const, task })),
    ...agenda.marks.map((mark) => ({ type: "event" as const, mark })),
  ];
  const shown = items.slice(0, MAX_CELL_ITEMS);
  const hidden = items.length - shown.length;
  const urgent = ["overdue", "today"].includes(deadlineCountdown(dateKey).tone);

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`relative min-h-0 overflow-hidden px-2 py-1.5 text-left flex flex-col cursor-pointer transition-colors hover:bg-[var(--bg-hover)] ${
        hasRightBorder ? "border-r" : ""
      } ${hasTopBorder ? "border-t" : ""}`}
      style={{
        borderColor: "var(--border-hairline)",
        background: isSelected
          ? "var(--accent-soft)"
          : isWeekend
            ? "color-mix(in srgb, var(--bg-subtle) 42%, transparent)"
            : "transparent",
        boxShadow: isSelected
          ? "inset 0 0 0 1.5px var(--accent-ink)"
          : "none",
      }}
    >
      <div
        className="flex items-center justify-between w-full"
        style={{ opacity: inMonth ? 1 : 0.36 }}
      >
        <span
          className="inline-flex items-center justify-center min-w-[22px] h-[22px] px-1 rounded-full text-[12px] tabular-nums"
          style={{
            background: isToday ? "var(--accent-solid)" : "transparent",
            color: isToday
              ? "var(--on-accent)"
              : isSelected
                ? "var(--accent-ink)"
                : "var(--text-primary)",
            fontWeight: isToday || isSelected ? 600 : 500,
          }}
        >
          {day}
        </span>
        {(agenda.open > 0 || agenda.done > 0) && (
          <span
            className="flex items-center gap-1.5 text-[10px] tabular-nums"
            style={{ color: "var(--text-muted)" }}
          >
            {agenda.open > 0 && (
              <span
                className="inline-flex items-center gap-0.5"
                title={`${agenda.open} 项未完成`}
              >
                <span
                  className="w-1.5 h-1.5 rounded-full"
                  style={{ background: "var(--accent-ink)" }}
                />
                {agenda.open}
              </span>
            )}
            {agenda.done > 0 && (
              <span
                className="inline-flex items-center gap-0.5"
                title={`${agenda.done} 项已完成`}
              >
                <span
                  className="w-1.5 h-1.5 rounded-full"
                  style={{ background: "var(--success-ink)" }}
                />
                {agenda.done}
              </span>
            )}
          </span>
        )}
      </div>

      <div
        className="mt-1 w-full space-y-0.5 min-h-0"
        style={{ opacity: inMonth ? 1 : 0.42 }}
      >
        {shown.map((item) => {
          if (item.type === "deadline") {
            const { task } = item;
            const accent = getPalette(
              blockById.get(task.blockId)?.color ?? "",
            ).accent;
            return (
              <div
                key={task.id}
                className="flex items-center gap-1 px-1 py-px rounded text-[11px] leading-tight font-medium"
                style={{
                  background:
                    !task.done && urgent ? "var(--danger-soft)" : "transparent",
                  color: task.done
                    ? "var(--text-muted)"
                    : urgent
                      ? DEADLINE_TONE_INK.overdue
                      : "var(--text-primary)",
                  textDecoration: task.done ? "line-through" : "none",
                }}
              >
                <Flag
                  className="w-2.5 h-2.5 shrink-0"
                  style={{
                    color: task.done
                      ? "var(--text-muted)"
                      : urgent
                        ? DEADLINE_TONE_INK.overdue
                        : accent,
                    fill: "currentColor",
                  }}
                />
                <span className="truncate">{task.title}</span>
              </div>
            );
          }
          const p = getPalette(item.mark.color);
          return (
            <div
              key={item.mark.id}
              className="px-1.5 py-px rounded text-[11px] leading-tight truncate font-medium"
              style={{
                background: isDark ? p.accentSoftDark : p.accentSoftLight,
                color: isDark ? p.headerInkDark : p.headerInkLight,
                boxShadow: isSelected
                  ? `inset 0 0 0 1px ${isDark ? p.borderDark : p.borderLight}`
                  : "none",
              }}
            >
              {item.mark.title}
            </div>
          );
        })}
        {hidden > 0 && (
          <div
            className="text-[10px] leading-tight px-1 tabular-nums"
            style={{ color: "var(--text-muted)" }}
          >
            +{hidden} 项
          </div>
        )}
      </div>
    </button>
  );
}
