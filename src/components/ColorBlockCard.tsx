import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  GripVertical,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import type { ProjectBlock, Task, UpdateTaskInput } from "../mygo";
import { BLOCK_PALETTES, getPalette, type PaletteKey } from "../lib/colors";
import { TaskItem } from "./TaskItem";

export type LayoutMode = "grid" | "masonry" | "list" | "board";

interface ColorBlockCardProps {
  block: ProjectBlock;
  index: number;
  totalBlocks: number;
  tasks: Task[];
  allBlocks: ProjectBlock[];
  knownTags: string[];
  isDark: boolean;
  layoutMode: LayoutMode;
  collapsed: boolean;
  isDragOver: boolean;
  hideCompleted: boolean;
  activeTagFilter: string | null;
  highlightedTaskId: string | null;
  onAddTask: (blockId: string, rawTitle: string) => Promise<void>;
  onToggleTask: (taskId: string) => void;
  onUpdateTask: (input: UpdateTaskInput) => Promise<void>;
  onDeleteTask: (taskId: string) => void;
  onMoveTaskToToday: (taskId: string) => void;
  onReturnTaskToOrigin: (taskId: string) => Promise<void>;
  onSetTaskDeadline: (taskId: string, deadline: boolean) => void;
  onQuickRecolor: (block: ProjectBlock, color: PaletteKey) => Promise<void>;
  onEditBlock: (block: ProjectBlock) => void;
  onMoveBlock: (blockId: string, direction: -1 | 1) => void;
  onDeleteBlock: (block: ProjectBlock) => void;
  onToggleCollapse: (blockId: string) => void;
  onDragStartBlock: (blockId: string) => void;
  onDragOverBlock: (blockId: string) => void;
  onDropOnBlock: (targetBlockId: string) => void;
  onDragEndBlock: () => void;
  onClickTag: (tag: string) => void;
}

export function ColorBlockCard({
  block,
  index,
  totalBlocks,
  tasks,
  allBlocks,
  knownTags,
  isDark,
  layoutMode,
  collapsed,
  isDragOver,
  hideCompleted,
  activeTagFilter,
  highlightedTaskId,
  onAddTask,
  onToggleTask,
  onUpdateTask,
  onDeleteTask,
  onMoveTaskToToday,
  onReturnTaskToOrigin,
  onSetTaskDeadline,
  onQuickRecolor,
  onEditBlock,
  onMoveBlock,
  onDeleteBlock,
  onToggleCollapse,
  onDragStartBlock,
  onDragOverBlock,
  onDropOnBlock,
  onDragEndBlock,
  onClickTag,
}: ColorBlockCardProps) {
  const [draft, setDraft] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [showColorMenu, setShowColorMenu] = useState(false);
  const [showActions, setShowActions] = useState(false);
  const [dragging, setDragging] = useState(false);

  const colorMenuRef = useRef<HTMLDivElement | null>(null);
  const actionsMenuRef = useRef<HTMLDivElement | null>(null);

  // Close open header popovers on outside click or Escape.
  useEffect(() => {
    if (!showColorMenu && !showActions) return;
    const onDocDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (showColorMenu && !colorMenuRef.current?.contains(target)) {
        setShowColorMenu(false);
      }
      if (showActions && !actionsMenuRef.current?.contains(target)) {
        setShowActions(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowColorMenu(false);
        setShowActions(false);
      }
    };
    document.addEventListener("mousedown", onDocDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDocDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [showColorMenu, showActions]);

  const palette = getPalette(block.color);

  const completedCount = tasks.filter((t) => t.done).length;
  const allDone = tasks.length > 0 && completedCount === tasks.length;
  const visibleTasks = tasks
    .filter((t) => (!hideCompleted ? true : !t.done))
    .sort((a, b) => {
      if (a.done !== b.done) return a.done ? 1 : -1;
      return a.order - b.order;
    });

  const handleQuickAdd = async () => {
    const trimmed = draft.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    try {
      const withTag =
        activeTagFilter && !trimmed.includes(`#${activeTagFilter}`)
          ? `${trimmed} #${activeTagFilter}`
          : trimmed;
      await onAddTask(block.id, withTag);
      setDraft("");
    } finally {
      setSubmitting(false);
    }
  };

  const isBoard = layoutMode === "board";

  return (
    <section
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        onDragOverBlock(block.id);
      }}
      onDrop={(e) => {
        e.preventDefault();
        onDropOnBlock(block.id);
      }}
      className={`group/card relative flex flex-col rounded-2xl border transition-[border-color,box-shadow,opacity,transform] duration-150 ${
        isBoard ? "w-[296px] shrink-0" : "w-full"
      } ${collapsed ? "self-start" : ""} ${dragging ? "opacity-55 scale-[0.99]" : ""}`}
      style={{
        background: isDark ? palette.cardBgDark : palette.cardBgLight,
        borderColor: isDragOver
          ? palette.accent
          : isDark
            ? palette.borderDark
            : palette.borderLight,
        boxShadow: isDragOver
          ? `0 0 0 2px ${palette.accent}55, var(--shadow-card-hover)`
          : "inset 0 1px 0 var(--surface-highlight), var(--shadow-card)",
      }}
    >
      {/* Block Header (draggable for reordering) */}
      <div
        draggable
        onDragStart={(e) => {
          setDragging(true);
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", block.id);
          onDragStartBlock(block.id);
        }}
        onDragEnd={() => {
          setDragging(false);
          onDragEndBlock();
        }}
        className={`pl-[18px] pr-3 ${collapsed ? "py-3" : "pt-3.5 pb-2"} flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing`}
      >
        {/* Dot sits in an 18px slot so it lines up with the task checkboxes below; the grip lives in the left gutter */}
        <div
          ref={colorMenuRef}
          className="relative flex items-center gap-2.5 min-w-0"
        >
          <GripVertical
            className="absolute -left-4 top-1/2 -translate-y-1/2 w-3.5 h-3.5 opacity-0 group-hover/card:opacity-45 transition-opacity"
            style={{ color: "var(--text-muted)" }}
          />

          <span className="w-[18px] shrink-0 flex justify-center">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowColorMenu((v) => !v);
                setShowActions(false);
              }}
              className="w-2.5 h-2.5 rounded-full shrink-0 transition-transform hover:scale-125 cursor-pointer"
              style={{
                background: palette.accent,
                boxShadow: `0 0 0 3px ${isDark ? palette.accentSoftDark : palette.accentSoftLight}`,
              }}
              title="点击快速更换色块颜色"
              aria-label={`更换「${block.name}」配色`}
            />
          </span>

          <h2
            onDoubleClick={(e) => {
              e.stopPropagation();
              onEditBlock(block);
            }}
            className="text-[14px] font-semibold tracking-[-0.01em] truncate"
            style={{
              color: isDark ? palette.headerInkDark : palette.headerInkLight,
            }}
            title={`${block.name}（双击重命名，拖动标题栏可调整顺序）`}
          >
            {block.name}
          </h2>

          {tasks.length > 0 && (
            <span
              className="shrink-0 text-[10.5px] font-semibold px-1.5 py-0.5 rounded-full tabular-nums transition-colors"
              style={
                allDone
                  ? {
                      background: "var(--success-soft)",
                      color: "var(--success-ink)",
                    }
                  : {
                      background: isDark
                        ? palette.accentSoftDark
                        : palette.accentSoftLight,
                      color: isDark
                        ? palette.headerInkDark
                        : palette.headerInkLight,
                    }
              }
            >
              {completedCount}/{tasks.length}
            </span>
          )}

          {/* Instant 10-color soft swatch popover (5x2) */}
          {showColorMenu && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="popover-card absolute left-0 top-7 z-30 p-2.5 rounded-xl grid grid-cols-5 gap-2 animate-fade-slide w-[176px] cursor-default"
            >
              {BLOCK_PALETTES.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => {
                    setShowColorMenu(false);
                    void onQuickRecolor(block, p.key);
                  }}
                  className="w-6 h-6 rounded-full transition-transform hover:scale-110 flex items-center justify-center border cursor-pointer"
                  style={{
                    background: isDark ? p.cardBgDark : p.swatchBgLight,
                    borderColor:
                      p.key === block.color
                        ? p.accent
                        : "var(--border-hairline)",
                    boxShadow:
                      p.key === block.color
                        ? `0 0 0 1.5px ${p.accent}`
                        : "none",
                  }}
                  title={p.label}
                  aria-label={`切换为${p.label}`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{ background: p.accent }}
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Collapse toggle + Block actions menu */}
        <div
          ref={actionsMenuRef}
          className="relative flex items-center gap-0.5"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => onToggleCollapse(block.id)}
            className={`btn btn-xs btn-icon transition-opacity ${
              collapsed
                ? "opacity-80"
                : "opacity-0 group-hover/card:opacity-80 focus-visible:opacity-100"
            }`}
            title={collapsed ? "展开色块" : "收起色块"}
            aria-label={collapsed ? `展开「${block.name}」` : `收起「${block.name}」`}
          >
            {collapsed ? (
              <ChevronRight className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setShowActions((v) => !v);
              setShowColorMenu(false);
            }}
            className="btn btn-xs btn-icon"
            title="分区操作"
            aria-label={`「${block.name}」操作菜单`}
          >
            <MoreHorizontal className="w-4 h-4" />
          </button>

          {showActions && (
            <div className="popover-card absolute right-0 top-7 z-30 w-36 p-1 rounded-xl text-xs animate-fade-slide cursor-default">
              <button
                type="button"
                onClick={() => {
                  setShowActions(false);
                  onEditBlock(block);
                }}
                className="w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 text-left cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                style={{ color: "var(--text-primary)" }}
              >
                <Pencil className="w-3.5 h-3.5 opacity-65" />
                <span>重命名 / 换色</span>
              </button>
              {index > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setShowActions(false);
                    onMoveBlock(block.id, -1);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 text-left cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                  style={{ color: "var(--text-primary)" }}
                >
                  <ArrowLeft className="w-3.5 h-3.5 opacity-65" />
                  <span>向前移动</span>
                </button>
              )}
              {index < totalBlocks - 1 && (
                <button
                  type="button"
                  onClick={() => {
                    setShowActions(false);
                    onMoveBlock(block.id, 1);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 text-left cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                  style={{ color: "var(--text-primary)" }}
                >
                  <ArrowRight className="w-3.5 h-3.5 opacity-65" />
                  <span>向后移动</span>
                </button>
              )}
              {totalBlocks > 1 && (
                <>
                  <div
                    className="my-1 h-px mx-1"
                    style={{ background: "var(--border-hairline)" }}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setShowActions(false);
                      onDeleteBlock(block);
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 text-left cursor-pointer transition-colors btn-danger"
                    style={{ color: "var(--danger-ink)" }}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>删除色块</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Tasks List & Inline Quick Add (hidden when collapsed) */}
      {!collapsed && (
        <>
          <div
            className={`px-2.5 flex-1 space-y-0.5 ${
              isBoard ? "max-h-[calc(100vh-256px)] overflow-y-auto" : ""
            }`}
          >
            {visibleTasks.length === 0 ? (
              // An empty block needs no notice: the add row below says what to do.
              (activeTagFilter || tasks.length > 0) && (
                <div
                  className="px-2 py-1.5 text-xs"
                  style={{ color: "var(--text-muted)" }}
                >
                  {activeTagFilter
                    ? `这里没有 #${activeTagFilter} 的任务`
                    : "这个分区的任务都完成了"}
                </div>
              )
            ) : (
              visibleTasks.map((task) => (
                <TaskItem
                  key={task.id}
                  task={task}
                  palette={palette}
                  isDark={isDark}
                  allBlocks={allBlocks}
                  knownTags={knownTags}
                  highlighted={highlightedTaskId === task.id}
                  onToggle={onToggleTask}
                  onUpdate={onUpdateTask}
                  onDelete={onDeleteTask}
                  onMoveToToday={onMoveTaskToToday}
                  onReturnToOrigin={onReturnTaskToOrigin}
                  onSetDeadline={onSetTaskDeadline}
                  onClickTag={onClickTag}
                />
              ))
            )}
          </div>

          {/* Inline Quick Add Bar — quiet until hovered or focused */}
          <div className="px-2.5 pb-2.5 pt-1">
            <div className="quick-add flex items-center gap-2 rounded-xl px-2 py-1.5">
              <span className="w-[18px] shrink-0 flex justify-center">
                <Plus
                  className="w-3.5 h-3.5"
                  style={{ color: palette.accent }}
                />
              </span>
              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void handleQuickAdd();
                  }
                }}
                placeholder={
                  activeTagFilter
                    ? `添加 #${activeTagFilter} 任务…`
                    : "添加任务"
                }
                className="w-full text-[13px] bg-transparent outline-none placeholder:text-[var(--text-muted)]"
                style={{ color: "var(--text-primary)" }}
                title="支持 #标签；写 #ddl 会标记为截止日"
              />
              {draft.trim() ? (
                <button
                  type="button"
                  onClick={() => void handleQuickAdd()}
                  disabled={submitting}
                  className="btn btn-xs btn-primary shrink-0"
                >
                  添加
                </button>
              ) : (
                <span
                  className="quick-add-hint shrink-0 inline-flex items-center gap-1 text-[10.5px] whitespace-nowrap"
                  style={{ color: "var(--text-muted)" }}
                >
                  <span>#标签</span>
                  <kbd className="kbd">↵</kbd>
                </span>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
