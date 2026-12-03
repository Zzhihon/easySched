import { Flag } from "lucide-react";
import type { ProjectBlock, Task } from "../mygo";
import { DEADLINE_TONE_INK, deadlineCountdown } from "../lib/calendar";
import { getPalette } from "../lib/colors";
import { formatShortMonthDay } from "../lib/dates";

const MAX_SHOWN = 6;

interface DeadlineStripProps {
  /** Open deadlines, most urgent first. */
  deadlines: Task[];
  blocks: ProjectBlock[];
  onToggleTask: (taskId: string) => void;
  onJumpToTask: (task: Task) => void;
}

/**
 * Deadlines that are overdue or coming up, whichever day the board shows: a
 * due date is only useful if it is seen before it arrives.
 */
export function DeadlineStrip({
  deadlines,
  blocks,
  onToggleTask,
  onJumpToTask,
}: DeadlineStripProps) {
  if (deadlines.length === 0) return null;
  const shown = deadlines.slice(0, MAX_SHOWN);
  const hidden = deadlines.length - shown.length;

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span
        className="inline-flex items-center gap-1 text-[11px] mr-0.5"
        style={{ color: "var(--text-muted)" }}
      >
        <Flag className="w-3 h-3" />
        临近截止
      </span>
      {shown.map((task) => {
        const { label, tone } = deadlineCountdown(task.date);
        const accent = getPalette(
          blocks.find((b) => b.id === task.blockId)?.color ?? "",
        ).accent;
        return (
          <span
            key={task.id}
            className="inline-flex items-center gap-1.5 pl-1.5 pr-2 py-0.5 rounded-full border text-[11.5px]"
            style={{
              background: "var(--bg-surface)",
              borderColor:
                tone === "overdue" || tone === "today"
                  ? `${DEADLINE_TONE_INK.overdue}55`
                  : "var(--border-hairline)",
            }}
          >
            <button
              type="button"
              onClick={() => onToggleTask(task.id)}
              className="w-3.5 h-3.5 rounded-full border-[1.5px] transition-colors hover:bg-[var(--bg-hover)]"
              style={{ borderColor: accent }}
              title="标记为已完成"
              aria-label={`完成：${task.title}`}
            />
            <button
              type="button"
              onClick={() => onJumpToTask(task)}
              className="inline-flex items-center gap-1.5 hover:underline"
              title={`${formatShortMonthDay(task.date)} 截止 · 点击跳到那一天`}
            >
              <span
                className="font-medium max-w-[220px] truncate"
                style={{ color: "var(--text-primary)" }}
              >
                {task.title}
              </span>
              <span
                className="tabular-nums font-medium"
                style={{ color: DEADLINE_TONE_INK[tone] }}
              >
                {label}
              </span>
            </button>
          </span>
        );
      })}
      {hidden > 0 && (
        <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>
          另有 {hidden} 项
        </span>
      )}
    </div>
  );
}
