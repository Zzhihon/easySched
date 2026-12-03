import type { DayMark, Task } from "../mygo";
import { parseDateKey, toDateKey, todayKey } from "./dates";

/** What a calendar cell shows for one day. */
export interface DayAgenda {
  /** Tasks whose date is a due date (DDL), open ones first. */
  deadlines: Task[];
  /** Annotations that are not to-dos. */
  marks: DayMark[];
  /** Open and finished tasks other than deadlines. */
  open: number;
  done: number;
}

const EMPTY_AGENDA: DayAgenda = { deadlines: [], marks: [], open: 0, done: 0 };

export function buildAgendaByDate(
  tasks: Task[],
  marks: DayMark[],
): Map<string, DayAgenda> {
  const map = new Map<string, DayAgenda>();
  const at = (date: string) => {
    let agenda = map.get(date);
    if (!agenda) {
      agenda = { deadlines: [], marks: [], open: 0, done: 0 };
      map.set(date, agenda);
    }
    return agenda;
  };
  for (const t of tasks) {
    const agenda = at(t.date);
    if (t.deadline) agenda.deadlines.push(t);
    else if (t.done) agenda.done += 1;
    else agenda.open += 1;
  }
  // A yearly mark is filed under its month and day, whatever the year.
  for (const m of marks) at(m.yearly ? yearlyKey(m.date) : m.date).marks.push(m);
  for (const agenda of map.values()) {
    agenda.deadlines.sort((a, b) => Number(a.done) - Number(b.done));
  }
  return map;
}

function yearlyKey(date: string): string {
  return `yearly${date.slice(4)}`;
}

export function agendaOf(map: Map<string, DayAgenda>, date: string): DayAgenda {
  const day = map.get(date);
  const yearly = map.get(yearlyKey(date));
  if (!yearly) return day ?? EMPTY_AGENDA;
  if (!day) return yearly;
  return { ...day, marks: [...day.marks, ...yearly.marks] };
}

export function daysBetween(fromKey: string, toKey: string): number {
  const ms = parseDateKey(toKey).getTime() - parseDateKey(fromKey).getTime();
  return Math.round(ms / (24 * 60 * 60 * 1000));
}

export type DeadlineTone = "overdue" | "today" | "soon" | "later";

/** "已逾期 2 天" / "今天截止" / "明天截止" / "还有 6 天". */
export function deadlineCountdown(dateKey: string): {
  label: string;
  tone: DeadlineTone;
  days: number;
} {
  const days = daysBetween(todayKey(), dateKey);
  if (days < 0) return { label: `已逾期 ${-days} 天`, tone: "overdue", days };
  if (days === 0) return { label: "今天截止", tone: "today", days };
  if (days === 1) return { label: "明天截止", tone: "soon", days };
  return { label: `还有 ${days} 天`, tone: days <= 3 ? "soon" : "later", days };
}

export const DEADLINE_TONE_INK: Record<DeadlineTone, string> = {
  overdue: "var(--danger-ink)",
  today: "var(--danger-ink)",
  soon: "var(--warn-ink)",
  later: "var(--text-muted)",
};

/** How far ahead the task board's "coming up" row looks. */
export const DEADLINE_HORIZON_DAYS = 7;
export const EVENT_HORIZON_DAYS = 3;

export type UpcomingItem =
  | { type: "deadline"; date: string; task: Task }
  | { type: "event"; date: string; mark: DayMark };

/**
 * What the task board keeps in sight besides today: open deadlines that are
 * overdue or due within a week, and events in the next few days. Most urgent first.
 */
export function upcomingItems(
  agendaByDate: Map<string, DayAgenda>,
  tasks: Task[],
): UpcomingItem[] {
  const today = todayKey();
  const items: UpcomingItem[] = tasks
    .filter(
      (t) =>
        t.deadline &&
        !t.done &&
        daysBetween(today, t.date) <= DEADLINE_HORIZON_DAYS,
    )
    .map((task) => ({ type: "deadline", date: task.date, task }));
  for (let offset = 1; offset <= EVENT_HORIZON_DAYS; offset++) {
    const dt = parseDateKey(today);
    dt.setDate(dt.getDate() + offset);
    const date = toDateKey(dt);
    for (const mark of agendaOf(agendaByDate, date).marks) {
      items.push({ type: "event", date, mark });
    }
  }
  return items.sort((a, b) => a.date.localeCompare(b.date));
}

/** The same day of another month, clamped to that month's length. */
export function shiftMonthKey(dateKey: string, delta: number): string {
  const dt = parseDateKey(dateKey);
  const first = new Date(dt.getFullYear(), dt.getMonth() + delta, 1);
  const lastDay = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  return toDateKey(
    new Date(first.getFullYear(), first.getMonth(), Math.min(dt.getDate(), lastDay)),
  );
}
