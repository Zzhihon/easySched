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
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowTimePicker(false);
    };
    document.addEventListener("mousedown", onDocDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDocDown);
      document.removeEventListener("keydown", onKeyDown);
    };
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
  const urgentDeadline =
    deadlineInfo?.tone === "overdue" || deadlineInfo?.tone === "today";
  const showDayOnlyBadge = Boolean(
    task.noRollover && !task.deadline && !task.done && task.date >= today,
  );

  return (
    <div
      className="group relative rounded-xl px-2 py-2 transition-colors hover:bg-[var(--bg-hover)]"
      style={{
        background: highlighted
          ? isDark
            ? palette.accentSoftDark
            : palette.accentSoftLight
          : undefined,
      }}
    >
      <div className="flex items-start gap-2.5">
        {/* Tactile circular checkbox */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggle(task.id);
          }}
          className={`task-check mt-[2px] shrink-0 w-[18px] h-[18px] rounded-full border-[1.75px] flex items-center justify-center cursor-pointer ${
            task.done ? "animate-check-pop" : ""
          }`}
          style={{
            borderColor: task.done ? palette.accent : `${palette.accent}aa`,
            background: task.done ? palette.accent : "transparent",
          }}
          title={task.done ? "标记为未完成" : "标记为已完成"}
          aria-label={task.done ? `取消完成：${task.title}` : `完成：${task.title}`}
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
            {/* Title and meta pills share one row; pills wrap only when needed */}
            <div className="min-w-0 flex flex-wrap items-center gap-x-2 gap-y-1">
              <span
                className={`text-[13.5px] leading-[1.45] break-words transition-opacity ${
                  task.done ? "line-through opacity-45" : ""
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
                        background: urgentDeadline
                          ? "var(--danger-soft)"
                          : deadlineInfo?.tone === "soon"
                            ? "var(--warn-soft)"
                            : "var(--bg-subtle)",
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
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[11px] font-medium tabular-nums cursor-pointer transition-opacity hover:opacity-80"
                      style={{
                        background: "var(--bg-subtle)",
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
                      className="px-1.5 py-0.5 rounded-md text-[11px] font-medium cursor-pointer transition-opacity hover:opacity-80"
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

            {/* Hover action toolbar — floats over right edge without stealing title width */}
            <div
              className="popover-card absolute right-1.5 top-1 z-10 flex items-center gap-0.5 p-0.5 rounded-lg opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto focus-within:opacity-100 focus-within:pointer-events-auto transition-opacity"
              onClick={(e) => e.stopPropagation()}
            >
              {isPastOpen && (
                <button
                  type="button"
                  onClick={() => onMoveToToday(task.id)}
                  className="btn btn-xs btn-icon"
                  style={{ color: "var(--accent-ink)" }}
                  title="移到今天继续"
                  aria-label="移到今天继续"
                >
                  <ArrowRightToLine className="w-3.5 h-3.5" />
                </button>
              )}
              {isRolledOver && !task.done && (
                <button
                  type="button"
                  onClick={() => void onReturnToOrigin(task.id)}
                  className="btn btn-xs btn-icon"
                  title={`退回原日 (${formatShortMonthDay(task.originDate!)}) 并仅限当日`}
                  aria-label="退回原日并仅限当日"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => onSetDeadline(task.id, !task.deadline)}
                className="btn btn-xs btn-icon"
                style={{
                  color: task.deadline
                    ? DEADLINE_TONE_INK.overdue
                    : "var(--text-muted)",
                }}
                title={
                  task.deadline
                    ? "取消 DDL 标记"
                    : "标记为 DDL（这一天是截止日）"
                }
                aria-label={task.deadline ? "取消 DDL 标记" : "标记为 DDL"}
              >
                <Flag className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={openTimePopover}
                className="btn btn-xs btn-icon"
                style={{
                  color: task.reminderTime
                    ? palette.accent
                    : "var(--text-muted)",
                }}
                title="快速设置提醒时间"
                aria-label="快速设置提醒时间"
              >
                <Clock className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowTimePicker(false);
                  setEditing(true);
                }}
                className="btn btn-xs btn-icon"
                title="编辑任务"
                aria-label="编辑任务"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onDelete(task.id)}
                className="btn btn-xs btn-icon btn-danger"
                title="删除任务"
                aria-label="删除任务"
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

          {/* Quick inline reminder popover */}
          {showTimePicker && (
            <div
              ref={timePopoverRef}
              onClick={(e) => e.stopPropagation()}
              className="popover-card mt-2 p-2.5 rounded-xl animate-fade-slide space-y-2"
            >
              <div className="flex flex-wrap items-center gap-1.5">
                {QUICK_TIMES.map((qt) => {
                  const active = task.reminderTime === qt;
                  return (
                    <button
                      key={qt}
                      type="button"
                      onClick={() => void handleQuickReminder(qt)}
                      className="px-2 py-1 rounded-lg text-[11px] font-medium tabular-nums cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                      style={{
                        background: active
                          ? "var(--accent-soft)"
                          : "var(--bg-subtle)",
                        color: active
                          ? "var(--accent-ink)"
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
                    className="field !w-8 !h-6 !px-0 text-center !text-[11.5px] font-medium tabular-nums"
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
                    className="field !w-8 !h-6 !px-0 text-center !text-[11.5px] font-medium tabular-nums"
                    aria-label="分钟"
                  />
                  <button
                    type="button"
                    onClick={applyCustomQuickTime}
                    className="btn btn-xs btn-primary ml-1"
                  >
                    设定
                  </button>
                </div>

                <div className="flex items-center gap-1">
                  {task.reminderTime && (
                    <button
                      type="button"
                      onClick={() => void handleQuickReminder("")}
                      className="btn btn-xs btn-danger"
                      style={{ color: "var(--danger-ink)" }}
                    >
                      移除
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowTimePicker(false)}
                    className="btn btn-xs btn-icon"
                    title="关闭"
                    aria-label="关闭"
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
