import { useEffect, useMemo, useRef, useState } from "react";
import {
  Calendar,
  CalendarOff,
  Check,
  ChevronDown,
  Clock,
  Flag,
  Hash,
  Plus,
  Repeat,
  Undo2,
  X,
} from "lucide-react";
import type { ProjectBlock, Task, UpdateTaskInput } from "../mygo";
import { getPalette } from "../lib/colors";
import {
  formatDateHeader,
  formatShortMonthDay,
  shiftDateKey,
  todayKey,
} from "../lib/dates";
import { MiniCalendar } from "./DatePickerPopover";

type PopoverKind = "block" | "date" | "time" | "tag" | null;

interface TaskEditorProps {
  task: Task;
  isDark: boolean;
  allBlocks: ProjectBlock[];
  knownTags: string[];
  onSave: (input: UpdateTaskInput) => Promise<void>;
  onReturnToOrigin?: (taskId: string) => Promise<void>;
  /** Saves the DDL mark, which is not part of UpdateTaskInput. */
  onSetDeadline?: (taskId: string, deadline: boolean) => void;
  onCancel: () => void;
}

const TIME_PRESETS = [
  { time: "09:30", label: "上午" },
  { time: "11:30", label: "午间" },
  { time: "14:00", label: "下午" },
  { time: "16:30", label: "午后" },
  { time: "17:30", label: "下班前" },
  { time: "20:30", label: "晚间" },
];

function nextMondayKey(fromKey: string): string {
  const [y, m, d] = fromKey.split("-").map(Number);
  const dt = new Date(y ?? 2026, (m ?? 1) - 1, d ?? 1);
  const day = dt.getDay(); // 0=Sun .. 6=Sat
  const offset = day === 0 ? 1 : 8 - day;
  dt.setDate(dt.getDate() + offset);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const dd = String(dt.getDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

function formatShortDatePill(dateKey: string): string {
  const { main, relative } = formatDateHeader(dateKey);
  if (relative) return relative;
  return main;
}

function parseHHMM(val: string): [string, string] {
  const m = /^(\d{2}):(\d{2})$/.exec(val.trim());
  if (!m) return ["09", "30"];
  return [m[1]!, m[2]!];
}

export function TaskEditor({
  task,
  isDark,
  allBlocks,
  knownTags,
  onSave,
  onReturnToOrigin,
  onSetDeadline,
  onCancel,
}: TaskEditorProps) {
  const [title, setTitle] = useState(task.title);
  const [note, setNote] = useState(task.note ?? "");
  const [done, setDone] = useState(task.done);
  const [tags, setTags] = useState<string[]>(task.tags);
  const [blockId, setBlockId] = useState(task.blockId);
  const [date, setDate] = useState(task.date);
  const [reminderTime, setReminderTime] = useState(task.reminderTime ?? "");
  const [noRollover, setNoRollover] = useState(Boolean(task.noRollover));
  const [deadline, setDeadline] = useState(Boolean(task.deadline));

  const [openPopover, setOpenPopover] = useState<PopoverKind>(null);
  const [tagSearch, setTagSearch] = useState("");
  const [customHour, setCustomHour] = useState(() => parseHHMM(task.reminderTime ?? "")[0]);
  const [customMin, setCustomMin] = useState(() => parseHHMM(task.reminderTime ?? "")[1]);
  const [saving, setSaving] = useState(false);

  const cardRef = useRef<HTMLDivElement | null>(null);
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const noteRef = useRef<HTMLTextAreaElement | null>(null);

  const selectedBlock = useMemo(
    () => allBlocks.find((b) => b.id === blockId) ?? allBlocks[0],
    [allBlocks, blockId],
  );
  const palette = getPalette(selectedBlock?.color ?? "sky");

  // Auto-focus title and place caret at end on open
  useEffect(() => {
    const el = titleInputRef.current;
    if (el) {
      el.focus();
      const len = el.value.length;
      el.setSelectionRange(len, len);
    }
  }, []);

  // Auto-resize borderless note textarea smoothly
  useEffect(() => {
    const el = noteRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }, [note]);

  // Close open popover when clicking outside the editor card
  useEffect(() => {
    if (!openPopover) return;
    const onDocDown = (e: MouseEvent) => {
      if (!cardRef.current?.contains(e.target as Node)) {
        setOpenPopover(null);
      }
    };
    document.addEventListener("mousedown", onDocDown);
    return () => document.removeEventListener("mousedown", onDocDown);
  }, [openPopover]);

  const handleSave = async () => {
    const trimmed = title.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    try {
      await onSave({
        id: task.id,
        blockId,
        date,
        title: trimmed,
        note: note.trim() || undefined,
        done,
        tags,
        reminderTime: reminderTime.trim() || undefined,
        noRollover,
      });
      if (deadline !== Boolean(task.deadline)) {
        onSetDeadline?.(task.id, deadline);
      }
    } finally {
      setSaving(false);
    }
  };

  const toggleTag = (raw: string) => {
    const clean = raw.trim().replace(/^#+/, "");
    if (!clean) return;
    setTags((prev) =>
      prev.some((t) => t.toLowerCase() === clean.toLowerCase())
        ? prev.filter((t) => t.toLowerCase() !== clean.toLowerCase())
        : [...prev, clean],
    );
  };

  const addCustomTag = (raw: string) => {
    const clean = raw.trim().replace(/^#+/, "");
    if (!clean) return;
    if (!tags.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      setTags((prev) => [...prev, clean]);
    }
    setTagSearch("");
  };

  const applyCustomTime = () => {
    const h = Math.min(23, Math.max(0, Number.parseInt(customHour || "0", 10) || 0));
    const m = Math.min(59, Math.max(0, Number.parseInt(customMin || "0", 10) || 0));
    const formatted = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
    setReminderTime(formatted);
    setCustomHour(String(h).padStart(2, "0"));
    setCustomMin(String(m).padStart(2, "0"));
    setOpenPopover(null);
  };

  const allAvailableTags = useMemo(() => {
    const merged = Array.from(new Set([...knownTags, ...tags]));
    const q = tagSearch.trim().replace(/^#+/, "").toLowerCase();
    if (!q) return merged;
    return merged.filter((t) => t.toLowerCase().includes(q));
  }, [knownTags, tags, tagSearch]);

  const cleanTagQuery = tagSearch.trim().replace(/^#+/, "");
  const canCreateTag =
    cleanTagQuery.length > 0 &&
    !allAvailableTags.some((t) => t.toLowerCase() === cleanTagQuery.toLowerCase());

  const today = todayKey();
  const quickDates = [
    { key: today, label: "今天", sub: formatDateHeader(today).main },
    {
      key: shiftDateKey(today, 1),
      label: "明天",
      sub: formatDateHeader(shiftDateKey(today, 1)).main,
    },
    {
      key: shiftDateKey(today, 2),
      label: "后天",
      sub: formatDateHeader(shiftDateKey(today, 2)).main,
    },
    {
      key: nextMondayKey(today),
      label: "下周一",
      sub: formatDateHeader(nextMondayKey(today)).main,
    },
  ];

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      if (openPopover) {
        setOpenPopover(null);
      } else {
        onCancel();
      }
      return;
    }
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      void handleSave();
    }
  };

  return (
    <div
      ref={cardRef}
      onKeyDown={handleKeyDown}
      className="relative my-1 rounded-2xl p-3.5 animate-fade-slide"
      style={{
        background: "var(--bg-surface)",
        boxShadow: isDark
          ? "0 12px 28px rgba(0, 0, 0, 0.45), 0 0 0 1px rgba(255, 255, 255, 0.12)"
          : "0 8px 24px rgba(28, 25, 23, 0.07), 0 0 0 1px rgba(28, 25, 23, 0.09)",
      }}
    >
      {/* Top Writing Area: Checkbox aligned cleanly with Title + Borderless Note */}
      <div className="flex items-start gap-2.5">
        <button
          type="button"
          onClick={() => setDone((d) => !d)}
          className="mt-[3px] shrink-0 w-[18px] h-[18px] rounded-full border-[1.75px] flex items-center justify-center transition-all"
          style={{
            borderColor: done ? palette.accent : `${palette.accent}99`,
            background: done ? palette.accent : "transparent",
          }}
          title={done ? "标记为未完成" : "标记为已完成"}
        >
          {done && <Check className="w-3 h-3 text-white stroke-[2.75]" />}
        </button>

        <div className="min-w-0 flex-1 space-y-1">
          <input
            ref={titleInputRef}
            type="text"
            value={title}
            onFocus={() => setOpenPopover(null)}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void handleSave();
              }
            }}
            placeholder="任务标题（可输入 #标签）"
            className={`w-full text-[14px] font-medium leading-snug bg-transparent outline-none placeholder:text-[var(--text-muted)] ${
              done ? "line-through opacity-55" : ""
            }`}
            style={{ color: "var(--text-primary)" }}
          />

          <textarea
            ref={noteRef}
            value={note}
            onFocus={() => setOpenPopover(null)}
            onChange={(e) => setNote(e.target.value)}
            rows={1}
            placeholder="添加补充说明…"
            className="w-full text-[12.5px] leading-relaxed bg-transparent outline-none resize-none overflow-y-auto placeholder:text-[var(--text-muted)]/75"
            style={{ color: "var(--text-secondary)", minHeight: "20px" }}
          />

          {/* Selected tags shown cleanly only when present */}
          {tags.length > 0 && (
            <div className="pt-1 flex flex-wrap items-center gap-1.5">
              {tags.map((t) => (
                <span
                  key={t}
                  className="inline-flex items-center gap-1 pl-2 pr-1.5 py-0.5 rounded-md text-[11px] font-medium"
                  style={{
                    background: isDark
                      ? palette.accentSoftDark
                      : palette.accentSoftLight,
                    color: isDark
                      ? palette.headerInkDark
                      : palette.headerInkLight,
                  }}
                >
                  <span>#{t}</span>
                  <button
                    type="button"
                    onClick={() => setTags((prev) => prev.filter((x) => x !== t))}
                    className="p-0.5 rounded-sm opacity-65 hover:opacity-100 transition-opacity"
                    title={`移除 #${t}`}
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Compact Metadata & Action Bar */}
      <div
        className="mt-3 pt-2.5 border-t flex flex-wrap items-center justify-between gap-2"
        style={{ borderColor: "var(--border-hairline)" }}
      >
        {/* Custom Pill Controls (zero native macOS select/input chrome!) */}
        <div className="flex flex-wrap items-center gap-1.5">
          {/* 1. Color Block Picker */}
          <div className="relative">
            <button
              type="button"
              onClick={() =>
                setOpenPopover((p) => (p === "block" ? null : "block"))
              }
              className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11.5px] font-medium transition-colors"
              style={{
                background:
                  openPopover === "block"
                    ? isDark
                      ? palette.accentSoftDark
                      : palette.accentSoftLight
                    : "var(--bg-subtle)",
                color:
                  openPopover === "block"
                    ? isDark
                      ? palette.headerInkDark
                      : palette.headerInkLight
                    : "var(--text-secondary)",
              }}
              title="切换所属色块分区"
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ background: palette.accent }}
              />
              <span className="max-w-[92px] truncate">
                {selectedBlock?.name ?? "分区"}
              </span>
              <ChevronDown className="w-3 h-3 opacity-60" />
            </button>

            {openPopover === "block" && (
              <div
                className="absolute left-0 top-8 z-40 w-44 p-1.5 rounded-xl border animate-fade-slide space-y-0.5"
                style={{
                  background: "var(--bg-surface)",
                  borderColor: "var(--border-hairline)",
                  boxShadow: "var(--shadow-float)",
                }}
              >
                {allBlocks.map((b) => {
                  const bp = getPalette(b.color);
                  const active = b.id === blockId;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => {
                        setBlockId(b.id);
                        setOpenPopover(null);
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 text-xs text-left transition-colors hover:bg-[var(--bg-hover)]"
                      style={{
                        color: active
                          ? "var(--text-primary)"
                          : "var(--text-secondary)",
                        fontWeight: active ? 600 : 400,
                      }}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ background: bp.accent }}
                        />
                        <span className="truncate">{b.name}</span>
                      </span>
                      {active && (
                        <Check
                          className="w-3.5 h-3.5 shrink-0"
                          style={{ color: bp.accent }}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* 2. Date Picker Pill */}
          <div className="relative">
            <button
              type="button"
              onClick={() =>
                setOpenPopover((p) => (p === "date" ? null : "date"))
              }
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11.5px] font-medium transition-colors hover:bg-[var(--bg-hover)]"
              style={{
                background:
                  openPopover === "date"
                    ? "var(--bg-hover)"
                    : "var(--bg-subtle)",
                color:
                  date === today
                    ? "var(--text-secondary)"
                    : "var(--accent-ink)",
              }}
              title={`日期：${date}`}
            >
              <Calendar className="w-3 h-3 opacity-75" />
              <span>{formatShortDatePill(date)}</span>
            </button>

            {openPopover === "date" && (
              <div
                className="absolute left-0 top-8 z-40 p-2.5 rounded-xl border animate-fade-slide space-y-2"
                style={{
                  background: "var(--bg-surface)",
                  borderColor: "var(--border-hairline)",
                  boxShadow: "var(--shadow-float)",
                }}
              >
                <div className="grid grid-cols-2 gap-1">
                  {quickDates.map((qd) => {
                    const active = date === qd.key;
                    return (
                      <button
                        key={qd.key}
                        type="button"
                        onClick={() => {
                          setDate(qd.key);
                          setOpenPopover(null);
                        }}
                        className="px-2 py-1 rounded-lg flex items-center justify-between text-[11.5px] transition-colors hover:bg-[var(--bg-hover)]"
                        style={{
                          background: active ? "var(--bg-subtle)" : undefined,
                          color: active
                            ? "var(--text-primary)"
                            : "var(--text-secondary)",
                        }}
                      >
                        <span className="font-medium">{qd.label}</span>
                        <span
                          className="text-[10.5px]"
                          style={{ color: "var(--text-muted)" }}
                        >
                          {qd.sub}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div
                  className="h-px"
                  style={{ background: "var(--border-hairline)" }}
                />

                <MiniCalendar
                  selectedDate={date}
                  compact
                  showQuickFooter={false}
                  onSelectDate={(nextDate) => {
                    setDate(nextDate);
                    setOpenPopover(null);
                  }}
                />
              </div>
            )}
          </div>

          {/* 3. Reminder Time Pill */}
          <div className="relative">
            <div
              className="inline-flex items-center rounded-lg transition-colors"
              style={{
                background: reminderTime
                  ? isDark
                    ? palette.accentSoftDark
                    : palette.accentSoftLight
                  : openPopover === "time"
                    ? "var(--bg-hover)"
                    : "var(--bg-subtle)",
                color: reminderTime
                  ? isDark
                    ? palette.headerInkDark
                    : palette.headerInkLight
                  : "var(--text-secondary)",
              }}
            >
              <button
                type="button"
                onClick={() => {
                  if (openPopover !== "time") {
                    const [h, m] = parseHHMM(reminderTime);
                    setCustomHour(h);
                    setCustomMin(m);
                  }
                  setOpenPopover((p) => (p === "time" ? null : "time"));
                }}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11.5px] font-medium"
                title="设置单任务提醒时间"
              >
                <Clock className="w-3 h-3 opacity-80" />
                <span className="tabular-nums">{reminderTime || "提醒"}</span>
              </button>
              {reminderTime && (
                <button
                  type="button"
                  onClick={() => {
                    setReminderTime("");
                    if (openPopover === "time") setOpenPopover(null);
                  }}
                  className="pr-1.5 py-1 opacity-65 hover:opacity-100 transition-opacity"
                  title="清除提醒时间"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            {openPopover === "time" && (
              <div
                className="absolute left-0 top-8 z-40 w-56 p-2.5 rounded-xl border animate-fade-slide space-y-2.5"
                style={{
                  background: "var(--bg-surface)",
                  borderColor: "var(--border-hairline)",
                  boxShadow: "var(--shadow-float)",
                }}
              >
                <div className="grid grid-cols-2 gap-1.5">
                  {TIME_PRESETS.map((tp) => {
                    const active = reminderTime === tp.time;
                    return (
                      <button
                        key={tp.time}
                        type="button"
                        onClick={() => {
                          setReminderTime(tp.time);
                          setOpenPopover(null);
                        }}
                        className="px-2 py-1.5 rounded-lg flex items-center justify-between text-[11.5px] transition-colors hover:bg-[var(--bg-hover)]"
                        style={{
                          background: active
                            ? isDark
                              ? palette.accentSoftDark
                              : palette.accentSoftLight
                            : "var(--bg-canvas)",
                          color: active
                            ? isDark
                              ? palette.headerInkDark
                              : palette.headerInkLight
                            : "var(--text-primary)",
                        }}
                      >
                        <span className="font-medium tabular-nums">
                          {tp.time}
                        </span>
                        <span
                          className="text-[10.5px]"
                          style={{ color: "var(--text-muted)" }}
                        >
                          {tp.label}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div
                  className="pt-2 border-t flex items-center justify-between gap-1.5"
                  style={{ borderColor: "var(--border-hairline)" }}
                >
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={2}
                      value={customHour}
                      onChange={(e) =>
                        setCustomHour(e.target.value.replace(/\D/g, "").slice(0, 2))
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          applyCustomTime();
                        }
                      }}
                      className="w-9 text-center py-1 rounded-lg border text-xs font-medium tabular-nums outline-none focus:border-[var(--border-strong)]"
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
                        setCustomMin(e.target.value.replace(/\D/g, "").slice(0, 2))
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          applyCustomTime();
                        }
                      }}
                      className="w-9 text-center py-1 rounded-lg border text-xs font-medium tabular-nums outline-none focus:border-[var(--border-strong)]"
                      style={{
                        background: "var(--bg-canvas)",
                        borderColor: "var(--border-hairline)",
                        color: "var(--text-primary)",
                      }}
                      aria-label="分钟"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={applyCustomTime}
                    className="px-2.5 py-1 rounded-lg text-[11.5px] font-medium text-white transition-opacity hover:opacity-90"
                    style={{ background: palette.accent }}
                  >
                    设定
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* 4. Tag Popover Trigger */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setTagSearch("");
                setOpenPopover((p) => (p === "tag" ? null : "tag"));
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11.5px] font-medium transition-colors hover:bg-[var(--bg-hover)]"
              style={{
                background:
                  openPopover === "tag"
                    ? "var(--bg-hover)"
                    : "var(--bg-subtle)",
                color: "var(--text-secondary)",
              }}
              title="选择或新建标签"
            >
              <Hash className="w-3 h-3 opacity-75" />
              <span>标签</span>
            </button>

            {openPopover === "tag" && (
              <div
                className="absolute left-0 top-8 z-40 w-52 p-2 rounded-xl border animate-fade-slide space-y-1.5"
                style={{
                  background: "var(--bg-surface)",
                  borderColor: "var(--border-hairline)",
                  boxShadow: "var(--shadow-float)",
                }}
              >
                <input
                  type="text"
                  value={tagSearch}
                  onChange={(e) => setTagSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      e.stopPropagation();
                      if (cleanTagQuery) {
                        addCustomTag(cleanTagQuery);
                      }
                    }
                  }}
                  autoFocus
                  placeholder="搜索或回车新建标签…"
                  className="w-full px-2.5 py-1.5 rounded-lg border text-xs outline-none focus:border-[var(--border-strong)]"
                  style={{
                    background: "var(--bg-canvas)",
                    borderColor: "var(--border-hairline)",
                    color: "var(--text-primary)",
                  }}
                />

                <div className="max-h-36 overflow-y-auto space-y-0.5">
                  {canCreateTag && (
                    <button
                      type="button"
                      onClick={() => addCustomTag(cleanTagQuery)}
                      className="w-full px-2 py-1.5 rounded-lg flex items-center gap-1.5 text-xs text-left font-medium transition-colors hover:bg-[var(--bg-hover)]"
                      style={{ color: palette.accent }}
                    >
                      <Plus className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">新建 #{cleanTagQuery}</span>
                    </button>
                  )}

                  {allAvailableTags.length === 0 && !canCreateTag ? (
                    <div
                      className="px-2 py-2 text-[11px] text-center"
                      style={{ color: "var(--text-muted)" }}
                    >
                      输入名称后按回车创建标签
                    </div>
                  ) : (
                    allAvailableTags.map((t) => {
                      const active = tags.some(
                        (x) => x.toLowerCase() === t.toLowerCase(),
                      );
                      return (
                        <button
                          key={t}
                          type="button"
                          onClick={() => toggleTag(t)}
                          className="w-full px-2 py-1.5 rounded-lg flex items-center justify-between gap-2 text-xs text-left transition-colors hover:bg-[var(--bg-hover)]"
                          style={{
                            color: active
                              ? "var(--text-primary)"
                              : "var(--text-secondary)",
                            fontWeight: active ? 500 : 400,
                          }}
                        >
                          <span className="truncate">#{t}</span>
                          {active && (
                            <Check
                              className="w-3.5 h-3.5 shrink-0"
                              style={{ color: palette.accent }}
                            />
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          {/* 5. Deadline (DDL) toggle */}
          {onSetDeadline && (
            <button
              type="button"
              aria-pressed={deadline}
              onClick={() => setDeadline((v) => !v)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11.5px] font-medium transition-colors hover:bg-[var(--bg-hover)]"
              style={{
                background: deadline
                  ? "color-mix(in srgb, var(--danger-ink) 12%, transparent)"
                  : "var(--bg-subtle)",
                color: deadline ? "var(--danger-ink)" : "var(--text-secondary)",
              }}
              title={
                deadline
                  ? "这一天是截止日：会出现在日历和「接下来」里，不会被顺延。点击取消"
                  : "把这一天标记为截止日（DDL）"
              }
            >
              <Flag className="w-3 h-3 opacity-80" />
              <span>{deadline ? "截止日" : "DDL"}</span>
            </button>
          )}

          {/* 6. Per-task Next-Day Retention Toggle: a deadline never rolls over, so it has none */}
          {!deadline && (
          <button
            type="button"
            onClick={() => setNoRollover((v) => !v)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11.5px] font-medium transition-colors hover:bg-[var(--bg-hover)]"
            style={{
              background: noRollover ? "var(--tone-past-bg)" : "var(--bg-subtle)",
              color: noRollover ? "var(--tone-past-ink)" : "var(--text-secondary)",
            }}
            title={
              noRollover
                ? "当前仅限当日（未完成也不会顺延到次日），点击恢复自动保留"
                : "未完成时跨天自动保留到次日，点击改为仅限当日"
            }
          >
            {noRollover ? (
              <>
                <CalendarOff className="w-3 h-3 opacity-80" />
                <span>仅限当日</span>
              </>
            ) : (
              <>
                <Repeat className="w-3 h-3 opacity-70" />
                <span>跨日保留</span>
              </>
            )}
          </button>
          )}

          {/* 6. Return rolled-over task back to its origin date */}
          {task.originDate &&
            task.originDate < task.date &&
            onReturnToOrigin && (
              <button
                type="button"
                onClick={() => void onReturnToOrigin(task.id)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11.5px] font-medium transition-colors hover:bg-[var(--bg-hover)]"
                style={{
                  background: "var(--bg-subtle)",
                  color: "var(--text-secondary)",
                }}
                title={`退回原日期 ${task.originDate} 并设为仅限当日`}
              >
                <Undo2 className="w-3 h-3 opacity-75" />
                <span>退回 {formatShortMonthDay(task.originDate)}</span>
              </button>
            )}
        </div>

        {/* Right: Cancel + Save */}
        <div className="flex items-center gap-1.5 ml-auto">
          <span
            className="hidden lg:inline text-[10.5px] mr-1"
            style={{ color: "var(--text-muted)" }}
          >
            ↵ 保存 · Esc 取消
          </span>
          <button type="button" onClick={onCancel} className="btn btn-sm">
            取消
          </button>
          <button
            type="button"
            disabled={!title.trim() || saving}
            onClick={() => void handleSave()}
            className="btn btn-sm btn-primary"
            title="保存 (Enter 或 ⌘↵)"
          >
            保存
          </button>
        </div>
      </div>
    </div>
  );
}
