import { useEffect, useRef, useState } from "react";
import {
  ArrowRightToLine,
  CalendarOff,
  Check,
  Flag,
  Clock,
  History,
  Pencil,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import type { ProjectBlock, Task, UpdateTaskInput } from "../mygo";
import type { BlockPalette } from "../lib/colors";
import { formatShortMonthDay, todayKey } from "../lib/dates";
import { DEADLINE_TONE_INK, deadlineCountdown } from "../lib/calendar";
import { TaskEditor } from "./TaskEditor";

interface TaskItemProps {
  task: Task;
  palette: BlockPalette;
  isDark: boolean;
  allBlocks: ProjectBlock[];
  knownTags: string[];
  highlighted?: boolean;
  onToggle: (taskId: string) => void;
  onUpdate: (input: UpdateTaskInput) => Promise<void>;
  onDelete: (taskId: string) => void;
  onMoveToToday: (taskId: string) => void;
  onReturnToOrigin: (taskId: string) => Promise<void>;
  onSetDeadline: (taskId: string, deadline: boolean) => void;
  onClickTag: (tag: string) => void;
}

const QUICK_TIMES = ["09:30", "11:30", "14:00", "17:30", "20:00"];

export function TaskItem({
  task,
  palette,
  isDark,
  allBlocks,
  knownTags,
  highlighted,
  onToggle,
  onUpdate,
  onDelete,
  onMoveToToday,
  onReturnToOrigin,
  onSetDeadline,
  onClickTag,
}: TaskItemProps) {
  const [editing, setEditing] = useState(false);
  const [showTimePicker, setShowTimePicker] = useState(false);
  const [customHour, setCustomHour] = useState("09");
  const [customMin, setCustomMin] = useState("30");
  const timePopoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!showTimePicker) return;
    const onDocDown = (e: MouseEvent) => {
      if (!timePopoverRef.current?.contains(e.target as Node)) {
        setShowTimePicker(false);
      }
    };
    document.addEventListener("mousedown", onDocDown);
    return () => document.removeEventListener("mousedown", onDocDown);
  }, [showTimePicker]);

  const openTimePopover = () => {
    const m = /^(\d{2}):(\d{2})$/.exec(task.reminderTime ?? "");
    setCustomHour(m ? m[1]! : "09");
    setCustomMin(m ? m[2]! : "30");
    setShowTimePicker((v) => !v);
  };

  const handleQuickReminder = async (timeValue: string) => {
    await onUpdate({
      id: task.id,
      blockId: task.blockId,
      date: task.date,
      title: task.title,
      note: task.note,
      done: task.done,
      tags: task.tags,
      reminderTime: timeValue || undefined,
      noRollover: Boolean(task.noRollover),
    });
    setShowTimePicker(false);
  };

  const applyCustomQuickTime = () => {
    const h = Math.min(
      23,
      Math.max(0, Number.parseInt(customHour || "0", 10) || 0),
    );
    const m = Math.min(
      59,
      Math.max(0, Number.parseInt(customMin || "0", 10) || 0),
    );
    void handleQuickReminder(
      `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`,
    );
  };

  if (editing) {
    return (
      <TaskEditor
        task={task}
        isDark={isDark}
        allBlocks={allBlocks}
        knownTags={knownTags}
        onSave={async (input) => {
          await onUpdate(input);
          setEditing(false);
        }}
        onReturnToOrigin={async (id) => {
          await onReturnToOrigin(id);
          setEditing(false);
        }}
        onSetDeadline={onSetDeadline}
        onCancel={() => setEditing(false)}
      />
    );
  }

  const today = todayKey();
  const isRolledOver = Boolean(task.originDate && task.originDate < task.date);
  // A deadline keeps its date: it is finished or re-dated, not carried to today.
  const isPastOpen = !task.done && task.date < today && !task.deadline;
  const deadlineInfo =
    task.deadline && !task.done ? deadlineCountdown(task.date) : null;
  const showDayOnlyBadge = Boolean(
    task.noRollover && !task.deadline && !task.done && task.date >= today,
  );

  return (
    <div
      className="group relative rounded-xl px-2 py-2 transition-colors hover:bg-black/[0.025] dark:hover:bg-white/[0.03]"
      style={{
        background: highlighted
          ? isDark
            ? palette.accentSoftDark
            : palette.accentSoftLight
          : undefined,
      }}
    >
      <div className="flex items-start gap-2.5">
        {/* Custom circular checkbox */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggle(task.id);
          }}
          className="mt-[2px] shrink-0 w-[18px] h-[18px] rounded-full border-[1.75px] flex items-center justify-center transition-all"
          style={{
            borderColor: task.done ? palette.accent : `${palette.accent}99`,
            background: task.done ? palette.accent : "transparent",
          }}
          title={task.done ? "标记为未完成" : "标记为已完成"}
        >
          {task.done && <Check className="w-3 h-3 text-white stroke-[2.75]" />}
        </button>

        {/* Task body — click text directly to edit smoothly */}
        <div
          className="min-w-0 flex-1 cursor-text"
          onClick={() => {
            setShowTimePicker(false);
            setEditing(true);
          }}
        >
          <div>
            {/* Title and meta pills (origin date, reminder, tags) share one row; pills wrap only when the title leaves no room */}
            <div className="min-w-0 flex flex-wrap items-center gap-x-2 gap-y-1">
              <span
                className={`text-[13.5px] leading-[1.45] break-words transition-opacity ${
                  task.done ? "line-through opacity-50" : ""
                }`}
                style={{ color: "var(--text-primary)" }}
              >
                {task.title}
              </span>

              {(task.deadline ||
                isRolledOver ||
                showDayOnlyBadge ||
                task.reminderTime ||
                task.tags.length > 0) && (
                <div
                  className="flex flex-wrap items-center gap-1.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  {task.deadline && (
                    <span
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10.5px] font-semibold tabular-nums"
                      style={{
                        background: "var(--bg-subtle)",
                        color: deadlineInfo
                          ? DEADLINE_TONE_INK[deadlineInfo.tone]
                          : "var(--text-muted)",
                      }}
                      title="DDL：这一天是截止日，未完成也不会被顺延走"
                    >
                      <Flag className="w-2.5 h-2.5" />
                      <span>{deadlineInfo ? deadlineInfo.label : "DDL"}</span>
                    </span>
                  )}

                  {isRolledOver && (
                    <span
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10.5px] font-medium tabular-nums"
                      style={{
                        background: "var(--tone-past-bg)",
                        color: "var(--tone-past-ink)",
                      }}
                      title={`原计划于 ${task.originDate}，未完成自动顺延至此`}
                    >
                      <History className="w-2.5 h-2.5 opacity-80" />
                      <span>自 {formatShortMonthDay(task.originDate!)}</span>
                    </span>
                  )}

                  {showDayOnlyBadge && (
                    <span
                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10.5px]"
                      style={{
                        background: "var(--bg-subtle)",
                        color: "var(--text-muted)",
                      }}
                      title="已设为仅限当日，过了今天不会自动顺延"
                    >
                      <CalendarOff className="w-2.5 h-2.5 opacity-75" />
                      <span>仅当日</span>
                    </span>
                  )}

                  {task.reminderTime && (
                    <button
                      type="button"
                      onClick={openTimePopover}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[11px] font-medium tabular-nums transition-opacity hover:opacity-80"
                      style={{
                        background: isDark
                          ? "rgba(255, 255, 255, 0.08)"
                          : "rgba(28, 25, 23, 0.06)",
                        color: task.done
                          ? "var(--text-muted)"
                          : "var(--text-secondary)",
                      }}
                      title="点击调整提醒时间"
                    >
                      <Clock
                        className="w-2.5 h-2.5"
                        style={{ color: palette.accent }}
                      />
                      <span>{task.reminderTime}</span>
                    </button>
                  )}

                  {task.tags.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => onClickTag(tag)}
                      className="px-1.5 py-0.5 rounded-md text-[11px] font-medium transition-opacity hover:opacity-80"
                      style={{
                        background: isDark
                          ? palette.accentSoftDark
                          : palette.accentSoftLight,
                        color: isDark
                          ? palette.headerInkDark
                          : palette.headerInkLight,
                      }}
                      title={`筛选标签 #${tag}`}
                    >
                      #{tag}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Hover action icons — float over the row's right edge so they reserve no width from the title and pills */}
            <div
              className="absolute right-1.5 top-1 z-10 flex items-center gap-0.5 p-0.5 rounded-lg border opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto transition-opacity"
              style={{
                background: "var(--bg-surface)",
                borderColor: "var(--border-hairline)",
                boxShadow: "var(--shadow-card)",
              }}
              onClick={(e) => e.stopPropagation()}
            >
              {isPastOpen && (
                <button
                  type="button"
                  onClick={() => onMoveToToday(task.id)}
                  className="p-1 rounded-md transition-colors hover:bg-[var(--bg-hover)]"
                  style={{ color: "var(--accent-ink)" }}
                  title="移到今天继续"
                >
                  <ArrowRightToLine className="w-3.5 h-3.5" />
                </button>
              )}
              {isRolledOver && !task.done && (
                <button
                  type="button"
                  onClick={() => void onReturnToOrigin(task.id)}
                  className="p-1 rounded-md transition-colors hover:bg-[var(--bg-hover)]"
                  style={{ color: "var(--text-muted)" }}
                  title={`退回原日 (${formatShortMonthDay(task.originDate!)}) 并仅限当日`}
                >
                  <Undo2 className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => onSetDeadline(task.id, !task.deadline)}
                className="p-1 rounded-md transition-colors hover:bg-[var(--bg-hover)]"
                style={{
                  color: task.deadline ? DEADLINE_TONE_INK.overdue : "var(--text-muted)",
                }}
                title={task.deadline ? "取消 DDL 标记" : "标记为 DDL（这一天是截止日）"}
              >
                <Flag className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={openTimePopover}
                className="p-1 rounded-md transition-colors hover:bg-[var(--bg-hover)]"
                style={{
                  color: task.reminderTime
                    ? palette.accent
                    : "var(--text-muted)",
                }}
                title="快速设置提醒时间"
              >
                <Clock className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowTimePicker(false);
                  setEditing(true);
                }}
                className="p-1 rounded-md transition-colors hover:bg-[var(--bg-hover)]"
                style={{ color: "var(--text-muted)" }}
                title="编辑任务"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onDelete(task.id)}
                className="p-1 rounded-md transition-colors hover:bg-red-500/10 hover:text-red-500"
                style={{ color: "var(--text-muted)" }}
                title="删除任务"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {task.note && (
            <p
              className="mt-0.5 text-xs leading-relaxed whitespace-pre-wrap break-words"
              style={{ color: "var(--text-secondary)" }}
            >
              {task.note}
            </p>
          )}

          {/* Quick inline reminder popover (clean custom HH:MM, no native gray chrome) */}
          {showTimePicker && (
            <div
              ref={timePopoverRef}
              onClick={(e) => e.stopPropagation()}
              className="mt-2 p-2.5 rounded-xl border animate-fade-slide space-y-2"
              style={{
                background: "var(--bg-surface)",
                borderColor: "var(--border-hairline)",
                boxShadow: "var(--shadow-float)",
              }}
            >
              <div className="flex flex-wrap items-center gap-1.5">
                {QUICK_TIMES.map((qt) => {
                  const active = task.reminderTime === qt;
                  return (
                    <button
                      key={qt}
                      type="button"
                      onClick={() => void handleQuickReminder(qt)}
                      className="px-2 py-1 rounded-lg text-[11px] font-medium tabular-nums transition-colors hover:bg-[var(--bg-hover)]"
                      style={{
                        background: active
                          ? isDark
                            ? palette.accentSoftDark
                            : palette.accentSoftLight
                          : "var(--bg-subtle)",
                        color: active
                          ? isDark
                            ? palette.headerInkDark
                            : palette.headerInkLight
                          : "var(--text-secondary)",
                      }}
                    >
                      {qt}
                    </button>
                  );
                })}
              </div>

              <div
                className="pt-2 border-t flex items-center justify-between gap-2"
                style={{ borderColor: "var(--border-hairline)" }}
              >
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={2}
                    value={customHour}
                    onChange={(e) =>
                      setCustomHour(
                        e.target.value.replace(/\D/g, "").slice(0, 2),
                      )
                    }
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        applyCustomQuickTime();
                      }
                    }}
                    className="w-8 text-center py-0.5 rounded-md border text-[11.5px] font-medium tabular-nums outline-none"
                    style={{
                      background: "var(--bg-canvas)",
                      borderColor: "var(--border-hairline)",
                      color: "var(--text-primary)",
                    }}
                    aria-label="小时"
                  />
                  <span
                    className="text-xs font-semibold"
                    style={{ color: "var(--text-muted)" }}
                  >
                    :
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={2}
                    value={customMin}
                    onChange={(e) =>
                      setCustomMin(
                        e.target.value.replace(/\D/g, "").slice(0, 2),
                      )
                    }
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        applyCustomQuickTime();
                      }
                    }}
                    className="w-8 text-center py-0.5 rounded-md border text-[11.5px] font-medium tabular-nums outline-none"
                    style={{
                      background: "var(--bg-canvas)",
                      borderColor: "var(--border-hairline)",
                      color: "var(--text-primary)",
                    }}
                    aria-label="分钟"
                  />
                  <button
                    type="button"
                    onClick={applyCustomQuickTime}
                    className="ml-1 px-2 py-0.5 rounded-md text-[11px] font-medium text-white"
                    style={{ background: palette.accent }}
                  >
                    设定
                  </button>
                </div>

                <div className="flex items-center gap-1">
                  {task.reminderTime && (
                    <button
                      type="button"
                      onClick={() => void handleQuickReminder("")}
                      className="text-[11px] px-1.5 py-0.5 rounded-md hover:bg-red-500/10 text-red-500"
                    >
                      移除
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowTimePicker(false)}
                    className="p-0.5 rounded hover:bg-[var(--bg-hover)]"
                    style={{ color: "var(--text-muted)" }}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
