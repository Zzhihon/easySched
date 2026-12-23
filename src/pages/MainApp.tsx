import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Columns3,
  Eye,
  EyeOff,
  LayoutDashboard,
  LayoutGrid,
  Rows3,
} from "lucide-react";
import type {
  AddInspirationImagesInput,
  ConvertNoteInput,
  CreateImageInspirationInput,
  CreatePromptInput,
  DiagramImage,
  IntegrationStatus,
  ProjectBlock,
  Prompt,
  SystemStatus,
  UpdateInspirationInput,
  UpdateNoteInput,
  UpdatePromptInput,
  UpdateStatus,
  UpdateTaskInput,
  UpsertDayMarkInput,
  UpsertTagReminderInput,
  WorkspaceSnapshot,
} from "../mygo";
import {
  AppService,
  createBrowserPreviewIntegrationStatus,
  createBrowserPreviewSnapshot,
  createBrowserPreviewStatus,
  createBrowserPreviewUpdateStatus,
  events,
  inDesktopRuntime,
  notifyLabel,
} from "../lib/bridge";
import { agendaOf, buildAgendaByDate, upcomingItems } from "../lib/calendar";
import type { PaletteKey } from "../lib/colors";
import {
  formatDateHeader,
  shiftDateKey,
  todayKey,
} from "../lib/dates";
import { useEssayActions } from "../lib/useEssayActions";
import { TopBar, type MainView } from "../components/TopBar";
import { CalendarView } from "../components/CalendarView";
import { TodayBar } from "../components/TodayBar";
import { ColorBlockCard, type LayoutMode } from "../components/ColorBlockCard";
import { QuickNotesPanel } from "../components/QuickNotesPanel";
import { InspirationBoard } from "../components/InspirationBoard";
import { EssayBoard } from "../components/EssayBoard";
import { PromptLibrary } from "../components/PromptLibrary";
import { BlockModal } from "../components/BlockModal";
import { RemindersModal } from "../components/RemindersModal";
import { DeleteBlockDialog } from "../components/DeleteBlockDialog";
import { ToastBanner, type ToastMessage } from "../components/ToastBanner";

const LAYOUT_OPTIONS: {
  key: LayoutMode;
  label: string;
  title: string;
  Icon: typeof LayoutGrid;
}[] = [
  {
    key: "grid",
    label: "网格",
    title: "双列网格 — 同行色块等高对齐",
    Icon: LayoutGrid,
  },
  {
    key: "masonry",
    label: "瀑布",
    title: "错落瀑布 — 自动贴合不同高度色块",
    Icon: LayoutDashboard,
  },
  {
    key: "list",
    label: "通栏",
    title: "纵向单列 — 专注阅读长标题",
    Icon: Rows3,
  },
  {
    key: "board",
    label: "看板",
    title: "横向看板 — 多项目色块并排对照",
    Icon: Columns3,
  },
];

function useResolvedDark(themeMode: string): boolean {
  const [sysDark, setSysDark] = useState(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
      : false,
  );

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = (e: MediaQueryListEvent) => setSysDark(e.matches);
    mq.addEventListener("change", listener);
    return () => mq.removeEventListener("change", listener);
  }, []);

  if (themeMode === "dark") return true;
  if (themeMode === "light") return false;
  return sysDark;
}

export type { MainView };

const VIEW_STORAGE_KEY = "schednautix:main-view";

function loadStoredView(): MainView {
  try {
    const stored = window.localStorage.getItem(VIEW_STORAGE_KEY);
    return stored === "inspirations" ||
      stored === "calendar" ||
      stored === "essays" ||
      stored === "prompts"
      ? stored
      : "tasks";
  } catch {
    return "tasks";
  }
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function normalizeLayout(raw?: string): LayoutMode {
  if (raw === "masonry" || raw === "list" || raw === "board") return raw;
  return "grid";
}

export function MainApp() {
  const [workspace, setWorkspace] = useState<WorkspaceSnapshot | null>(null);
  const [systemStatus, setSystemStatus] = useState<SystemStatus | null>(null);
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus | null>(null);
  const [integrationStatus, setIntegrationStatus] =
    useState<IntegrationStatus | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>(todayKey);
  const [dateTransitionDir, setDateTransitionDir] = useState<
    "prev" | "next" | null
  >(null);
  const [activeTagFilter, setActiveTagFilter] = useState<string | null>(null);
  const [hideCompleted, setHideCompleted] = useState(false);
  const [highlightedTaskId, setHighlightedTaskId] = useState<string | null>(
    null,
  );
  const [view, setView] = useState<MainView>(loadStoredView);
  // The calendar keeps its own selected day: browsing months must not move the
  // task board off today.
  const [calendarDate, setCalendarDate] = useState<string>(todayKey);
  const [today, setToday] = useState<string>(todayKey);

  // The app stays open across midnight: follow the new day, taking the task
  // board along when it was showing "today".
  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = todayKey();
      setToday((prev) => {
        if (prev === now) return prev;
        setSelectedDate((curr) => (curr === prev ? now : curr));
        setCalendarDate((curr) => (curr === prev ? now : curr));
        return now;
      });
    }, 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const [highlightedInspirationId, setHighlightedInspirationId] = useState<
    string | null
  >(null);
  const [promptCreateSignal, setPromptCreateSignal] = useState(0);

  const handleChangeView = useCallback((next: MainView) => {
    setView(next);
    try {
      window.localStorage.setItem(VIEW_STORAGE_KEY, next);
    } catch {
      // The choice is only a convenience: without storage the app opens on tasks.
    }
  }, []);

  const handleSelectDate = useCallback((nextDate: string) => {
    setSelectedDate((curr) => {
      if (nextDate === curr) return curr;
      setDateTransitionDir(nextDate < curr ? "prev" : "next");
      return nextDate;
    });
  }, []);

  // Per-block fold state & drag-and-drop reordering state
  const [collapsedBlocks, setCollapsedBlocks] = useState<
    Record<string, boolean>
  >({});
  const [draggingBlockId, setDraggingBlockId] = useState<string | null>(null);
  const [dragOverBlockId, setDragOverBlockId] = useState<string | null>(null);

  // Modals
  const [blockModalOpen, setBlockModalOpen] = useState(false);
  const [editingBlock, setEditingBlock] = useState<ProjectBlock | null>(null);
  const [deletingBlock, setDeletingBlock] = useState<ProjectBlock | null>(null);
  const [remindersOpen, setRemindersOpen] = useState(false);

  // Toasts
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback(
    (toast: Omit<ToastMessage, "id">, ttlMs = 4200) => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
      if (ttlMs > 0) {
        window.setTimeout(() => {
          setToasts((prev) => prev.filter((t) => t.id !== id));
        }, ttlMs);
      }
    },
    [],
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const essayActions = useEssayActions(setWorkspace, pushToast);

  const themeMode = workspace?.settings.themeMode ?? "system";
  const layoutMode = normalizeLayout(workspace?.settings.blockLayout);
  const rolloverMode =
    workspace?.settings.rolloverMode === "manual" ? "manual" : "auto";
  const isDark = useResolvedDark(themeMode);

  useEffect(() => {
    const root = document.documentElement;
    if (themeMode === "dark" || themeMode === "light") {
      root.setAttribute("data-theme", themeMode);
    } else {
      root.removeAttribute("data-theme");
    }
  }, [themeMode]);

  useEffect(() => {
    let mounted = true;

    const loadInitial = async () => {
      if (!inDesktopRuntime()) {
        if (!mounted) return;
        setWorkspace(createBrowserPreviewSnapshot());
        setSystemStatus(createBrowserPreviewStatus());
        setUpdateStatus(createBrowserPreviewUpdateStatus());
        setIntegrationStatus(createBrowserPreviewIntegrationStatus());
        return;
      }
      try {
        const [snap, status, update, integ] = await Promise.all([
          AppService.getWorkspace(),
          AppService.getSystemStatus(),
          AppService.getUpdateStatus(),
          AppService.getIntegrationStatus(),
        ]);
        if (!mounted) return;
        setWorkspace(snap);
        setSystemStatus(status);
        setUpdateStatus(update);
        setIntegrationStatus(integ);
      } catch (err) {
        console.error("load workspace failed:", err);
      }
    };

    void loadInitial();

    if (!inDesktopRuntime()) {
      return () => {
        mounted = false;
      };
    }

    const offWorkspace = events.workspaceChanged.on((snap) => {
      setWorkspace(snap);
    });
    const offReminder = events.reminderFired.on((notif) => {
      pushToast(
        {
          title: notif.title,
          body: `${notif.body}\n(${notifyLabel(notif)})`,
          kind: "reminder",
          tag: notif.tag,
          taskDate: notif.taskDate,
        },
        9000,
      );
    });
    const offUpdateStatus = events.updateStatus.on(setUpdateStatus);
    const offFocus = events.appFocus.on((target) => {
      // Reminders point at tasks.
      handleChangeView("tasks");
      if (target.date) handleSelectDate(target.date);
      if (target.tag) setActiveTagFilter(target.tag);
      if (target.taskId) {
        setHighlightedTaskId(target.taskId);
        window.setTimeout(() => setHighlightedTaskId(null), 3500);
      }
    });

    return () => {
      mounted = false;
      offWorkspace();
      offReminder();
      offUpdateStatus();
      offFocus();
    };
  }, [pushToast, handleSelectDate, handleChangeView]);

  // Quick keyboard day navigation (Alt+Left / Alt+Right) when not typing
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (
        view === "tasks" &&
        e.altKey &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.shiftKey
      ) {
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          handleSelectDate(shiftDateKey(selectedDate, -1));
        } else if (e.key === "ArrowRight") {
          e.preventDefault();
          handleSelectDate(shiftDateKey(selectedDate, 1));
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [view, selectedDate, handleSelectDate]);

  const blocks = useMemo(
    () => [...(workspace?.blocks ?? [])].sort((a, b) => a.order - b.order),
    [workspace?.blocks],
  );

  const dayTasks = useMemo(() => {
    const all = workspace?.tasks ?? [];
    return all.filter((t) => {
      if (t.date !== selectedDate) return false;
      if (
        activeTagFilter &&
        !t.tags.some((tg) => tg.toLowerCase() === activeTagFilter.toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [workspace?.tasks, selectedDate, activeTagFilter]);

  const tasksByBlock = useMemo(() => {
    const map = new Map<string, typeof dayTasks>();
    for (const b of blocks) map.set(b.id, []);
    for (const t of dayTasks) {
      const list = map.get(t.blockId);
      if (list) list.push(t);
      else if (blocks[0]) map.get(blocks[0].id)?.push(t);
    }
    return map;
  }, [blocks, dayTasks]);

  // Balanced 2-column masonry distribution (avoids CSS-column popover clipping)
  const masonryColumns = useMemo(() => {
    const left: { block: ProjectBlock; index: number }[] = [];
    const right: { block: ProjectBlock; index: number }[] = [];
    let leftWeight = 0;
    let rightWeight = 0;

    blocks.forEach((block, index) => {
      const list = tasksByBlock.get(block.id) ?? [];
      const visibleCount = hideCompleted
        ? list.filter((t) => !t.done).length
        : list.length;
      const weight = collapsedBlocks[block.id] ? 1 : 2.5 + visibleCount;

      if (leftWeight <= rightWeight) {
        left.push({ block, index });
        leftWeight += weight;
      } else {
        right.push({ block, index });
        rightWeight += weight;
      }
    });

    return [left, right] as const;
  }, [blocks, tasksByBlock, hideCompleted, collapsedBlocks]);

  const allDayTasksRaw = useMemo(
    () => (workspace?.tasks ?? []).filter((t) => t.date === selectedDate),
    [workspace?.tasks, selectedDate],
  );
  const dayDoneCount = allDayTasksRaw.filter((t) => t.done).length;
  const dayTotalCount = allDayTasksRaw.length;
  const progressPct =
    dayTotalCount > 0 ? Math.round((dayDoneCount / dayTotalCount) * 100) : 0;

  const isViewingToday = selectedDate === today;
  const isViewingPast = selectedDate < today;

  // All unfinished tasks from any earlier date (< today) — shown in manual mode when viewing today
  const pastOpenSummary = useMemo(() => {
    let count = 0;
    let earliest = "";
    for (const t of workspace?.tasks ?? []) {
      // Deadlines stay on their date: the "move to today" button does not take them.
      if (!t.done && !t.deadline && t.date < today) {
        count += 1;
        if (!earliest || t.date < earliest) earliest = t.date;
      }
    }
    return { count, earliest };
  }, [workspace?.tasks, today]);

  // Open tasks on the currently viewed historical date
  const selectedPastOpenCount = useMemo(() => {
    if (!isViewingPast) return 0;
    return allDayTasksRaw.filter((t) => !t.done && !t.deadline).length;
  }, [allDayTasksRaw, isViewingPast]);

  const agendaByDate = useMemo(
    () => buildAgendaByDate(workspace?.tasks ?? [], workspace?.dayMarks ?? []),
    [workspace?.tasks, workspace?.dayMarks],
  );
  const upcoming = useMemo(
    () => upcomingItems(agendaByDate, workspace?.tasks ?? []),
    // `today` is a dependency: what counts as upcoming changes at midnight.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [agendaByDate, workspace?.tasks, today],
  );

  const activeReminderCount = useMemo(
    () => (workspace?.tagReminders ?? []).filter((r) => r.enabled).length,
    [workspace?.tagReminders],
  );

  // Handlers
  const handleSaveBlock = async (
    name: string,
    color: PaletteKey,
    editingId?: string,
  ) => {
    if (!inDesktopRuntime()) return;
    if (editingId) {
      await AppService.updateBlock({ id: editingId, name, color });
    } else {
      await AppService.createBlock({ name, color });
    }
  };

  const handleQuickRecolor = async (block: ProjectBlock, color: PaletteKey) => {
    if (!inDesktopRuntime()) return;
    await AppService.updateBlock({ id: block.id, name: block.name, color });
  };

  const handleMoveBlock = async (blockId: string, direction: -1 | 1) => {
    if (!inDesktopRuntime()) return;
    const ids = blocks.map((b) => b.id);
    const idx = ids.indexOf(blockId);
    const target = idx + direction;
    if (idx < 0 || target < 0 || target >= ids.length) return;
    const next = [...ids];
    [next[idx], next[target]] = [next[target]!, next[idx]!];
    await AppService.reorderBlocks(next);
  };

  const handleDropOnBlock = async (targetBlockId: string) => {
    const sourceId = draggingBlockId;
    setDraggingBlockId(null);
    setDragOverBlockId(null);
    if (!sourceId || sourceId === targetBlockId) return;

    const ids = blocks.map((b) => b.id);
    const fromIdx = ids.indexOf(sourceId);
    const toIdx = ids.indexOf(targetBlockId);
    if (fromIdx < 0 || toIdx < 0) return;

    const next = [...ids];
    const [moved] = next.splice(fromIdx, 1);
    if (!moved) return;
    next.splice(toIdx, 0, moved);

    if (!inDesktopRuntime()) {
      setWorkspace((prev) => {
        if (!prev) return prev;
        const orderMap = new Map(next.map((id, i) => [id, i]));
        return {
          ...prev,
          blocks: prev.blocks.map((b) => ({
            ...b,
            order: orderMap.get(b.id) ?? b.order,
          })),
        };
      });
      return;
    }
    await AppService.reorderBlocks(next);
  };

  const handleUpdateLayout = async (mode: LayoutMode) => {
    if (!inDesktopRuntime()) {
      setWorkspace((prev) =>
        prev
          ? { ...prev, settings: { ...prev.settings, blockLayout: mode } }
          : prev,
      );
      return;
    }
    await AppService.updateBlockLayout(mode);
  };

  const handleDeleteBlockConfirm = async (
    blockId: string,
    moveToBlockId: string,
  ) => {
    if (!inDesktopRuntime()) return;
    await AppService.deleteBlock(blockId, moveToBlockId);
    pushToast({ title: "已删除色块分区" });
  };

  const handleAddTask = async (blockId: string, rawTitle: string) => {
    if (!inDesktopRuntime()) return;
    await AppService.createTask({
      blockId,
      date: selectedDate,
      title: rawTitle,
    });
  };

  const handleToggleTask = async (taskId: string) => {
    if (!inDesktopRuntime()) return;
    await AppService.toggleTask(taskId);
  };

  const handleUpdateTask = async (input: UpdateTaskInput) => {
    if (!inDesktopRuntime()) return;
    await AppService.updateTask(input);
  };

  const handleDeleteTask = async (taskId: string) => {
    if (!inDesktopRuntime()) return;
    await AppService.deleteTask(taskId);
  };

  const handleRolloverAllOverdue = async () => {
    if (!inDesktopRuntime()) return;
    const moved = await AppService.rolloverAllOverdue(todayKey());
    if (moved > 0) {
      pushToast({ title: `已将往期 ${moved} 项未完成任务移到今天` });
    }
  };

  const handleCarryOverSelectedDay = async () => {
    if (!inDesktopRuntime()) return;
    const moved = await AppService.carryOverTasks(selectedDate, todayKey());
    if (moved > 0) {
      handleSelectDate(todayKey());
      pushToast({ title: `已将 ${moved} 项未完成任务移到今天` });
    }
  };

  const handleMoveTaskToToday = async (taskId: string) => {
    if (!inDesktopRuntime()) return;
    const updated = await AppService.moveTaskToToday(taskId);
    pushToast({ title: `已移到今天`, body: updated.title });
  };

  const handleReturnTaskToOrigin = async (taskId: string) => {
    if (!inDesktopRuntime()) return;
    const updated = await AppService.returnTaskToOrigin(taskId);
    pushToast({
      title: `已退回原日期 ${updated.date}`,
      body: "已将该任务标记为「仅限当日」，不再自动顺延",
    });
  };

  const handleUpdateRolloverMode = async (mode: "auto" | "manual") => {
    if (!inDesktopRuntime()) {
      setWorkspace((prev) =>
        prev
          ? { ...prev, settings: { ...prev.settings, rolloverMode: mode } }
          : prev,
      );
      return;
    }
    const moved = await AppService.updateRolloverMode(mode);
    if (mode === "auto") {
      pushToast({
        title:
          moved > 0
            ? `已开启自动保留，并将往期 ${moved} 项未完成移至今天`
            : "已开启未完成任务跨天自动保留",
      });
    } else {
      pushToast({ title: "已切换为手动顺延模式" });
    }
  };

  const handleCreateNote = async (content: string, tags: string[]) => {
    if (!inDesktopRuntime()) return;
    await AppService.createNote({ content, tags });
  };

  const handleUpdateNote = async (input: UpdateNoteInput) => {
    if (!inDesktopRuntime()) return;
    await AppService.updateNote(input);
  };

  const handleTogglePinNote = async (noteId: string) => {
    if (!inDesktopRuntime()) return;
    await AppService.togglePinNote(noteId);
  };

  const handleDeleteNote = async (noteId: string) => {
    if (!inDesktopRuntime()) return;
    await AppService.deleteNote(noteId);
  };

  const handleConvertNote = async (input: ConvertNoteInput) => {
    if (!inDesktopRuntime()) return;
    await AppService.convertNoteToTask(input);
    if (input.date !== selectedDate) {
      handleSelectDate(input.date);
    }
    pushToast({ title: "已将随手记转为色块任务" });
  };

  const handleConvertNoteToEssay = async (noteId: string) => {
    if (await essayActions.convertNote(noteId)) handleChangeView("essays");
  };

  const handleAddCalendarTask = async (
    date: string,
    title: string,
    blockId: string,
    deadline: boolean,
  ) => {
    if (!inDesktopRuntime()) return;
    await AppService.createTask({ blockId, date, title, deadline });
  };

  const handleSetTaskDeadline = async (taskId: string, deadline: boolean) => {
    if (!inDesktopRuntime()) return;
    await AppService.setTaskDeadline(taskId, deadline);
  };

  const handleSaveDayMark = async (mark: UpsertDayMarkInput) => {
    if (!inDesktopRuntime()) return;
    await AppService.upsertDayMark(mark);
  };

  const handleDeleteDayMark = async (id: string) => {
    if (!inDesktopRuntime()) return;
    await AppService.deleteDayMark(id);
  };

  const handleOpenCalendar = (date: string) => {
    setCalendarDate(date);
    handleChangeView("calendar");
  };

  const handleOpenDayInTasks = (date: string) => {
    handleSelectDate(date);
    handleChangeView("tasks");
  };

  // The task tab means today: an archived or future day is opened on purpose,
  // from the calendar.
  const handleSelectSection = (next: MainView) => {
    if (next === "tasks") handleSelectDate(todayKey());
    if (next === "calendar" && view !== "calendar") setCalendarDate(selectedDate);
    handleChangeView(next);
  };

  const handleCreateInspiration = async (text: string) => {
    if (!inDesktopRuntime()) return;
    try {
      const { inspiration, duplicate } = await AppService.createInspiration({
        text,
      });
      if (duplicate) {
        setHighlightedInspirationId(inspiration.id);
        window.setTimeout(() => setHighlightedInspirationId(null), 2600);
        pushToast({
          title: "这条链接已经在灵感集里",
          body: "新写的备注和标签已合并到原来的卡片",
        });
      }
    } catch (err) {
      pushToast({ title: "没能收藏这条灵感", body: errorMessage(err) });
    }
  };

  const handleCreateImageInspiration = async (
    input: CreateImageInspirationInput,
  ) => {
    if (!inDesktopRuntime()) {
      const now = new Date().toISOString();
      const id = `isp_preview_${Date.now()}`;
      const images: DiagramImage[] = [
        {
          id: `img_${Date.now()}_0`,
          url: input.dataBase64,
          caption: input.title,
          createdAt: now,
        },
        ...(input.extraImages ?? []).map((ex, idx) => ({
          id: `img_${Date.now()}_${idx + 1}`,
          url: ex.dataBase64,
          caption: ex.caption,
          createdAt: now,
        })),
      ];
      setWorkspace((prev) =>
        prev
          ? {
              ...prev,
              inspirations: [
                {
                  id,
                  kind: "image",
                  note: input.note ?? "",
                  tags: input.tags ?? [],
                  preview: {
                    state: "ready",
                    siteName: "图解",
                    title: input.title,
                    imageUrl: input.dataBase64,
                  },
                  images,
                  createdAt: now,
                  updatedAt: now,
                },
                ...prev.inspirations,
              ],
            }
          : prev,
      );
      pushToast({
        title:
          images.length > 1 ? `已收入图解（共 ${images.length} 张）` : "已收入图解",
      });
      return;
    }
    try {
      const created = await AppService.createImageInspiration(input);
      const count = created.images?.length ?? 1;
      pushToast({
        title: count > 1 ? `已收入图解（共 ${count} 张）` : "已收入图解",
      });
    } catch (err) {
      pushToast({ title: "没能保存这张图解", body: errorMessage(err) });
    }
  };

  const handleAddSubImages = async (input: AddInspirationImagesInput) => {
    if (!inDesktopRuntime()) {
      const now = new Date().toISOString();
      const additions: DiagramImage[] = input.images.map((item, idx) => ({
        id: `img_${Date.now()}_${idx}`,
        url: item.dataBase64,
        caption: item.caption,
        createdAt: now,
      }));
      setWorkspace((prev) =>
        prev
          ? {
              ...prev,
              inspirations: prev.inspirations.map((insp) => {
                if (insp.id !== input.inspirationId) return insp;
                const existing: DiagramImage[] =
                  insp.images && insp.images.length > 0
                    ? insp.images
                    : insp.preview.imageUrl || insp.preview.imageFile
                      ? [
                          {
                            id: "img_cover",
                            file: insp.preview.imageFile,
                            url: insp.preview.imageUrl,
                            caption: insp.preview.title,
                            createdAt: insp.createdAt,
                          },
                        ]
                      : [];
                return {
                  ...insp,
                  images: [...existing, ...additions],
                  updatedAt: now,
                };
              }),
            }
          : prev,
      );
      pushToast({ title: `已追加 ${additions.length} 张子图` });
      return;
    }
    try {
      await AppService.addInspirationImages(input);
      pushToast({
        title:
          input.images.length === 1
            ? "已追加 1 张子图"
            : `已追加 ${input.images.length} 张子图`,
      });
    } catch (err) {
      pushToast({ title: "添加子图失败", body: errorMessage(err) });
    }
  };

  const handlePasteClipboardNewCard = async (): Promise<boolean> => {
    if (!inDesktopRuntime()) return false;
    try {
      const info = await AppService.clipboardImage();
      if (!info.hasImage) return false;
      const created = await AppService.createImageInspirationFromClipboard({});
      const count = created.images?.length ?? 1;
      pushToast({
        title: count > 1 ? `已收入图解（共 ${count} 张）` : "已收入图解",
      });
      return true;
    } catch (err) {
      pushToast({ title: "没能保存剪贴板图片", body: errorMessage(err) });
      return true;
    }
  };

  const handlePasteClipboardSubImage = async (
    inspirationId: string,
    notifyEmpty = false,
  ): Promise<boolean> => {
    if (!inDesktopRuntime()) {
      if (notifyEmpty) {
        pushToast({ title: "请直接按 ⌘V 粘贴图片（预览模式）" });
      }
      return false;
    }
    try {
      const info = await AppService.clipboardImage();
      if (!info.hasImage) {
        if (notifyEmpty) {
          pushToast({ title: "剪贴板里当前没有图片" });
        }
        return false;
      }
      const before =
        workspace?.inspirations.find((i) => i.id === inspirationId)?.images
          ?.length ?? 1;
      const updated =
        await AppService.addClipboardImageToInspiration(inspirationId);
      const added = Math.max(1, (updated.images?.length ?? before + 1) - before);
      pushToast({
        title: added === 1 ? "已追加 1 张子图" : `已追加 ${added} 张子图`,
      });
      return true;
    } catch (err) {
      pushToast({ title: "粘贴子图失败", body: errorMessage(err) });
      return true;
    }
  };

  const handlePickImageInspirations = async () => {
    if (!inDesktopRuntime()) {
      // Throw so InspirationBoard opens its browser <input type="file"> fallback.
      throw new Error("browser-preview");
    }
    try {
      const created = await AppService.pickImageInspirations();
      if (created.length > 0) {
        pushToast({
          title:
            created.length === 1
              ? "已收入 1 张图解"
              : `已收入 ${created.length} 张图解`,
        });
      }
    } catch (err) {
      pushToast({ title: "导入图片失败", body: errorMessage(err) });
    }
  };

  const handlePickSubImages = async (inspirationId: string) => {
    if (!inDesktopRuntime()) {
      throw new Error("browser-preview");
    }
    try {
      const before =
        workspace?.inspirations.find((i) => i.id === inspirationId)?.images
          ?.length ?? 1;
      const updated = await AppService.pickSubImages(inspirationId);
      const added = (updated.images?.length ?? before) - before;
      if (added > 0) {
        pushToast({
          title: added === 1 ? "已追加 1 张子图" : `已追加 ${added} 张子图`,
        });
      }
    } catch (err) {
      pushToast({ title: "添加子图失败", body: errorMessage(err) });
    }
  };

  const handleUpdateImageCaption = async (
    inspirationId: string,
    imageId: string,
    caption: string,
  ) => {
    if (!inDesktopRuntime()) {
      const now = new Date().toISOString();
      setWorkspace((prev) =>
        prev
          ? {
              ...prev,
              inspirations: prev.inspirations.map((insp) => {
                if (insp.id !== inspirationId) return insp;
                const nextImages = (insp.images ?? []).map((img) =>
                  img.id === imageId ? { ...img, caption } : img,
                );
                const coverCaption = nextImages[0]?.caption ?? insp.preview.title;
                return {
                  ...insp,
                  images: nextImages,
                  preview: { ...insp.preview, title: coverCaption },
                  updatedAt: now,
                };
              }),
            }
          : prev,
      );
      return;
    }
    try {
      await AppService.updateInspirationImage({
        inspirationId,
        imageId,
        caption,
      });
    } catch (err) {
      pushToast({ title: "更新子图说明失败", body: errorMessage(err) });
    }
  };

  const handleSetCoverImage = async (
    inspirationId: string,
    imageId: string,
  ) => {
    if (!inDesktopRuntime()) {
      const now = new Date().toISOString();
      setWorkspace((prev) =>
        prev
          ? {
              ...prev,
              inspirations: prev.inspirations.map((insp) => {
                if (insp.id !== inspirationId || !insp.images) return insp;
                const idx = insp.images.findIndex((img) => img.id === imageId);
                if (idx <= 0) return insp;
                const chosen = insp.images[idx]!;
                const nextImages = [
                  chosen,
                  ...insp.images.slice(0, idx),
                  ...insp.images.slice(idx + 1),
                ];
                return {
                  ...insp,
                  images: nextImages,
                  preview: {
                    ...insp.preview,
                    imageFile: chosen.file,
                    imageUrl: chosen.url,
                    title: chosen.caption,
                  },
                  updatedAt: now,
                };
              }),
            }
          : prev,
      );
      pushToast({ title: "已设为该图解主图" });
      return;
    }
    try {
      await AppService.setInspirationCoverImage(inspirationId, imageId);
      pushToast({ title: "已设为该图解主图" });
    } catch (err) {
      pushToast({ title: "设为主图失败", body: errorMessage(err) });
    }
  };

  const handleRemoveImage = async (inspirationId: string, imageId: string) => {
    if (!inDesktopRuntime()) {
      const now = new Date().toISOString();
      setWorkspace((prev) =>
        prev
          ? {
              ...prev,
              inspirations: prev.inspirations.map((insp) => {
                if (insp.id !== inspirationId || !insp.images || insp.images.length <= 1) {
                  return insp;
                }
                const nextImages = insp.images.filter((img) => img.id !== imageId);
                const cover = nextImages[0];
                return {
                  ...insp,
                  images: nextImages,
                  preview: cover
                    ? {
                        ...insp.preview,
                        imageFile: cover.file,
                        imageUrl: cover.url,
                        title: cover.caption,
                      }
                    : insp.preview,
                  updatedAt: now,
                };
              }),
            }
          : prev,
      );
      pushToast({ title: "已删除该子图" });
      return;
    }
    try {
      await AppService.removeInspirationImage(inspirationId, imageId);
      pushToast({ title: "已删除该子图" });
    } catch (err) {
      pushToast({ title: "删除子图失败", body: errorMessage(err) });
    }
  };

  const handleCopyInspirationImage = async (id: string, imageId = "") => {
    if (!inDesktopRuntime()) {
      pushToast({ title: "已复制到剪贴板（预览模式）" });
      return;
    }
    try {
      await AppService.copyInspirationImage(id, imageId);
      pushToast({ title: "原图已复制到剪贴板" });
    } catch (err) {
      pushToast({ title: "复制原图失败", body: errorMessage(err) });
    }
  };

  const handleRevealInspirationMedia = async (id: string, imageId = "") => {
    if (!inDesktopRuntime()) return;
    try {
      await AppService.revealInspirationMedia(id, imageId);
    } catch (err) {
      pushToast({ title: "打开图片文件失败", body: errorMessage(err) });
    }
  };

  const handleCreatePrompt = async (
    input: CreatePromptInput,
  ): Promise<Prompt | null> => {
    if (!inDesktopRuntime()) {
      const now = new Date().toISOString();
      const created: Prompt = {
        id: `prm_preview_${Date.now()}`,
        title: input.title || input.content.split("\n")[0]?.slice(0, 32) || "未命名 Prompt",
        content: input.content,
        description: input.description,
        sourceUrl: input.sourceUrl,
        tags: input.tags ?? [],
        useCount: 0,
        createdAt: now,
        updatedAt: now,
      };
      setWorkspace((prev) =>
        prev ? { ...prev, prompts: [created, ...prev.prompts] } : prev,
      );
      pushToast({ title: "已保存 Prompt" });
      return created;
    }
    try {
      const created = await AppService.createPrompt(input);
      pushToast({ title: "已保存 Prompt", body: created.title });
      return created;
    } catch (err) {
      pushToast({ title: "保存 Prompt 失败", body: errorMessage(err) });
      return null;
    }
  };

  const handleUpdatePrompt = async (input: UpdatePromptInput) => {
    if (!inDesktopRuntime()) {
      const now = new Date().toISOString();
      setWorkspace((prev) =>
        prev
          ? {
              ...prev,
              prompts: prev.prompts.map((p) =>
                p.id === input.id
                  ? { ...p, ...input, updatedAt: now }
                  : p,
              ),
            }
          : prev,
      );
      pushToast({ title: "已更新 Prompt" });
      return;
    }
    try {
      await AppService.updatePrompt(input);
      pushToast({ title: "已更新 Prompt" });
    } catch (err) {
      pushToast({ title: "更新 Prompt 失败", body: errorMessage(err) });
    }
  };

  const handleDeletePrompt = async (id: string) => {
    if (!inDesktopRuntime()) {
      setWorkspace((prev) =>
        prev
          ? { ...prev, prompts: prev.prompts.filter((p) => p.id !== id) }
          : prev,
      );
      return;
    }
    await AppService.deletePrompt(id);
    pushToast({ title: "已删除 Prompt" });
  };

  const handleTogglePinPrompt = async (id: string) => {
    if (!inDesktopRuntime()) {
      setWorkspace((prev) =>
        prev
          ? {
              ...prev,
              prompts: prev.prompts.map((p) =>
                p.id === id ? { ...p, pinned: !p.pinned } : p,
              ),
            }
          : prev,
      );
      return;
    }
    await AppService.togglePinPrompt(id);
  };

  const handleCopyPrompt = async (id: string, renderedText: string) => {
    if (!inDesktopRuntime()) {
      await navigator.clipboard?.writeText(renderedText).catch(() => {});
      const now = new Date().toISOString();
      setWorkspace((prev) =>
        prev
          ? {
              ...prev,
              prompts: prev.prompts.map((p) =>
                p.id === id
                  ? { ...p, useCount: (p.useCount ?? 0) + 1, lastUsedAt: now }
                  : p,
              ),
            }
          : prev,
      );
      pushToast({ title: "Prompt 已复制到剪贴板" });
      return;
    }
    try {
      await AppService.copyPrompt(id, renderedText);
      pushToast({ title: "Prompt 已复制到剪贴板" });
    } catch (err) {
      pushToast({ title: "复制失败", body: errorMessage(err) });
    }
  };

  const handleUpdateInspiration = async (input: UpdateInspirationInput) => {
    if (!inDesktopRuntime()) return;
    await AppService.updateInspiration(input);
  };

  const handleDeleteInspiration = async (id: string) => {
    if (!inDesktopRuntime()) return;
    await AppService.deleteInspiration(id);
  };

  const handleRefreshInspiration = async (id: string) => {
    if (!inDesktopRuntime()) return;
    try {
      await AppService.refreshInspiration(id);
    } catch (err) {
      pushToast({ title: "没能获取链接的内容卡片", body: errorMessage(err) });
    }
  };

  const handleOpenLink = (url: string) => {
    if (inDesktopRuntime()) {
      void AppService.openExternalLink(url);
    } else {
      window.open(url, "_blank", "noopener");
    }
  };

  const handlePlanInspirationTask = async (id: string, blockId: string) => {
    if (!inDesktopRuntime()) return;
    const task = await AppService.convertInspirationToTask({
      inspirationId: id,
      blockId,
      date: todayKey(),
    });
    pushToast({ title: "已加入今日任务", body: task.title });
  };

  const handleUpsertReminder = async (input: UpsertTagReminderInput) => {
    if (!inDesktopRuntime()) return;
    await AppService.upsertTagReminder(input);
    pushToast({ title: `已保存 #${input.tag} 定时提醒` });
  };

  const handleToggleReminder = async (id: string, enabled: boolean) => {
    if (!inDesktopRuntime()) return;
    await AppService.toggleTagReminder(id, enabled);
  };

  const handleDeleteReminder = async (id: string) => {
    if (!inDesktopRuntime()) return;
    await AppService.deleteTagReminder(id);
  };

  const handleTestReminder = async (ruleId: string) => {
    if (!inDesktopRuntime()) {
      pushToast({
        title: "[预览] 提醒测试",
        body: "请运行桌面客户端以触发真实 macOS 系统通知。",
        kind: "reminder",
      });
      return;
    }
    await AppService.testTagReminder(ruleId);
  };

  const handleUpdateTheme = async (mode: string) => {
    if (!inDesktopRuntime()) {
      setWorkspace((prev) =>
        prev
          ? { ...prev, settings: { ...prev.settings, themeMode: mode } }
          : prev,
      );
      return;
    }
    await AppService.updateThemeMode(mode);
  };

  const handleCycleTheme = () => {
    const order = ["system", "light", "dark"];
    const next =
      order[(order.indexOf(themeMode) + 1) % order.length] ?? "system";
    void handleUpdateTheme(next);
  };

  const handleUpdateShortcut = async (shortcut: string) => {
    if (!inDesktopRuntime()) return;
    const status = await AppService.updateQuickShortcut(shortcut);
    setSystemStatus(status);
  };

  const handleRevealData = async () => {
    if (!inDesktopRuntime()) return;
    await AppService.revealDataFile();
  };

  const handleExportBackup = async () => {
    if (!inDesktopRuntime()) return;
    const saved = await AppService.exportBackup();
    if (saved) {
      pushToast({ title: "备份已导出", body: saved });
    }
  };

  const handleCheckForUpdates = async () => {
    if (!inDesktopRuntime()) {
      pushToast({
        title: "[预览] 检查更新",
        body: "请运行桌面客户端以检查并安装新版本。",
      });
      return;
    }
    await AppService.checkForUpdates();
  };

  const handleSetAutomaticUpdateChecks = async (on: boolean) => {
    if (!inDesktopRuntime()) {
      setUpdateStatus((prev) =>
        prev ? { ...prev, automaticChecks: on } : prev,
      );
      return;
    }
    setUpdateStatus(await AppService.setAutomaticUpdateChecks(on));
  };

  useEffect(() => {
    if (!remindersOpen || !inDesktopRuntime()) return;
    void AppService.getIntegrationStatus().then(setIntegrationStatus, () => {});
  }, [remindersOpen]);

  const handleInstallCLI = async (withAlias: boolean) => {
    if (!inDesktopRuntime()) {
      pushToast({ title: "已安装 CLI 软链（预览模式）" });
      return;
    }
    try {
      const next = await AppService.installCLI(withAlias);
      setIntegrationStatus(next);
      pushToast({
        title: "已安装命令行工具",
        body: withAlias
          ? "可在终端直接使用 schednautix 与 easysched"
          : "可在终端直接使用 schednautix",
      });
    } catch (err) {
      pushToast({ title: "安装 CLI 失败", body: errorMessage(err) });
    }
  };

  const handleInstallSkill = async () => {
    if (!inDesktopRuntime()) {
      pushToast({ title: "已安装 Skill（预览模式）" });
      return;
    }
    try {
      const next = await AppService.installSkill();
      setIntegrationStatus(next);
      pushToast({
        title: "已安装 Agent Skill",
        body: next.skillPath,
      });
    } catch (err) {
      pushToast({ title: "安装 Skill 失败", body: errorMessage(err) });
    }
  };

  const handleCopyMCPConfig = async () => {
    if (!inDesktopRuntime()) {
      const cfg = integrationStatus?.mcpConfigJson ?? "";
      if (cfg && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(cfg).catch(() => {});
      }
      pushToast({ title: "已复制 MCP 配置 JSON" });
      return;
    }
    try {
      await AppService.copyMCPConfig();
      pushToast({ title: "已复制 MCP 配置 JSON" });
    } catch (err) {
      pushToast({ title: "复制 MCP 配置失败", body: errorMessage(err) });
    }
  };

  const handleToggleTagFilter = (tag: string) => {
    setActiveTagFilter((curr) =>
      curr && curr.toLowerCase() === tag.toLowerCase() ? null : tag,
    );
  };

  const renderBlockCard = (block: ProjectBlock, idx: number) => (
    <ColorBlockCard
      key={block.id}
      block={block}
      index={idx}
      totalBlocks={blocks.length}
      tasks={tasksByBlock.get(block.id) ?? []}
      allBlocks={blocks}
      knownTags={workspace?.knownTags ?? []}
      isDark={isDark}
      layoutMode={layoutMode}
      collapsed={Boolean(collapsedBlocks[block.id])}
      isDragOver={dragOverBlockId === block.id && draggingBlockId !== block.id}
      hideCompleted={hideCompleted}
      activeTagFilter={activeTagFilter}
      highlightedTaskId={highlightedTaskId}
      onAddTask={handleAddTask}
      onToggleTask={(id) => void handleToggleTask(id)}
      onUpdateTask={handleUpdateTask}
      onDeleteTask={(id) => void handleDeleteTask(id)}
      onMoveTaskToToday={(id) => void handleMoveTaskToToday(id)}
      onReturnTaskToOrigin={handleReturnTaskToOrigin}
      onSetTaskDeadline={(id, deadline) =>
        void handleSetTaskDeadline(id, deadline)
      }
      onQuickRecolor={handleQuickRecolor}
      onEditBlock={(b) => {
        setEditingBlock(b);
        setBlockModalOpen(true);
      }}
      onMoveBlock={(id, dir) => void handleMoveBlock(id, dir)}
      onDeleteBlock={(b) => setDeletingBlock(b)}
      onToggleCollapse={(id) =>
        setCollapsedBlocks((prev) => ({ ...prev, [id]: !prev[id] }))
      }
      onDragStartBlock={(id) => setDraggingBlockId(id)}
      onDragOverBlock={(id) => {
        if (draggingBlockId && draggingBlockId !== id) {
          setDragOverBlockId(id);
        }
      }}
      onDropOnBlock={(targetId) => void handleDropOnBlock(targetId)}
      onDragEndBlock={() => {
        setDraggingBlockId(null);
        setDragOverBlockId(null);
      }}
      onClickTag={handleToggleTagFilter}
    />
  );

  if (!workspace) {
    return (
      <div
        className="h-full flex items-center justify-center text-xs"
        style={{ color: "var(--text-muted)" }}
      >
        正在打开随身记…
      </div>
    );
  }

  const selectedDateInfo = formatDateHeader(selectedDate);
  const dayTransitionClass =
    dateTransitionDir === "prev"
      ? "animate-day-prev"
      : dateTransitionDir === "next"
        ? "animate-day-next"
        : "";

  return (
    <div className="h-full flex flex-col overflow-hidden">
      <TopBar
        view={view}
        onChangeView={handleSelectSection}
        inspirationCount={workspace.inspirations.length}
        promptCount={workspace.prompts.length}
        activeReminderCount={activeReminderCount}
        hasUpdate={Boolean(updateStatus?.availableVersion)}
        quickShortcut={workspace.settings.quickShortcut}
        themeMode={themeMode}
        onCycleTheme={handleCycleTheme}
        onOpenNewBlock={() => {
          setEditingBlock(null);
          setBlockModalOpen(true);
        }}
        onOpenNewPrompt={() => {
          setPromptCreateSignal((n) => n + 1);
        }}
        onOpenNewEssay={() => void essayActions.startNew(workspace.essays)}
        onOpenReminders={() => setRemindersOpen(true)}
        onSummonQuickPanel={() => {
          if (inDesktopRuntime()) void AppService.showQuickPanel();
        }}
      />

      {view === "calendar" && (
        <CalendarView
          date={calendarDate}
          onChangeDate={setCalendarDate}
          tasks={workspace.tasks}
          agendaByDate={agendaByDate}
          blocks={blocks}
          isDark={isDark}
          onAddTask={handleAddCalendarTask}
          onSaveMark={handleSaveDayMark}
          onDeleteMark={(id) => void handleDeleteDayMark(id)}
          onToggleTask={(id) => void handleToggleTask(id)}
          onOpenInTasks={handleOpenDayInTasks}
        />
      )}

      {view === "essays" && (
        <EssayBoard
          essays={workspace.essays}
          actions={essayActions}
          onOpenLink={handleOpenLink}
        />
      )}

      {view === "inspirations" && (
        <div className="flex-1 min-h-0 flex overflow-hidden">
          <InspirationBoard
            inspirations={workspace.inspirations}
            blocks={blocks}
            isDark={isDark}
            highlightedId={highlightedInspirationId}
            onCreate={handleCreateInspiration}
            onCreateImage={handleCreateImageInspiration}
            onAddSubImages={handleAddSubImages}
            onPasteClipboardNewCard={handlePasteClipboardNewCard}
            onPasteClipboardSubImage={handlePasteClipboardSubImage}
            onPickImages={handlePickImageInspirations}
            onPickSubImages={handlePickSubImages}
            onUpdateImageCaption={handleUpdateImageCaption}
            onSetCoverImage={handleSetCoverImage}
            onRemoveImage={handleRemoveImage}
            onUpdate={handleUpdateInspiration}
            onDelete={(id) => void handleDeleteInspiration(id)}
            onRefresh={handleRefreshInspiration}
            onOpen={handleOpenLink}
            onCopyImage={handleCopyInspirationImage}
            onRevealMedia={handleRevealInspirationMedia}
            onPlanTask={handlePlanInspirationTask}
          />
        </div>
      )}

      {view === "prompts" && (
        <PromptLibrary
          prompts={workspace.prompts}
          createSignal={promptCreateSignal}
          onCreate={handleCreatePrompt}
          onUpdate={handleUpdatePrompt}
          onDelete={handleDeletePrompt}
          onTogglePin={handleTogglePinPrompt}
          onCopy={handleCopyPrompt}
          onOpenLink={handleOpenLink}
        />
      )}

      {/* Main 2-column workspace: stays mounted behind the inspiration board, so
          drafts and scroll positions survive a visit there */}
      <div
        className="flex-1 min-h-0 flex overflow-hidden"
        hidden={view !== "tasks"}
      >
        {/* Left/Center: Daily Color-Block Board */}
        <main className="flex-1 min-w-0 h-full overflow-y-auto px-5 py-4 space-y-4">
          {/* Which day this is, what is pinned to it, and what is coming up */}
          <TodayBar
            selectedDate={selectedDate}
            isToday={isViewingToday}
            marks={agendaOf(agendaByDate, selectedDate).marks}
            upcoming={upcoming}
            blocks={blocks}
            isDark={isDark}
            onBackToToday={() => handleSelectDate(todayKey())}
            onToggleTask={(id) => void handleToggleTask(id)}
            onOpenCalendar={handleOpenCalendar}
          />

          {/* Calm daily summary, tag filters & layout controls */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 min-w-0">
              <div
                className="inline-flex items-center gap-1.5 text-[12px] font-medium tabular-nums"
                style={{
                  color:
                    dayTotalCount > 0 && progressPct === 100
                      ? "var(--success-ink)"
                      : "var(--text-secondary)",
                }}
              >
                <CheckCircle2
                  className="w-3.5 h-3.5 shrink-0"
                  style={{ color: "var(--success-ink)" }}
                />
                <span>
                  {dayTotalCount === 0
                    ? isViewingToday
                      ? "今日暂无待办"
                      : `${selectedDateInfo.main}暂无待办`
                    : `${isViewingToday ? "今日" : selectedDateInfo.main} · ${dayDoneCount} / ${dayTotalCount}`}
                </span>
              </div>

              {dayTotalCount > 0 && (
                <div
                  className="w-16 h-[5px] rounded-full overflow-hidden"
                  style={{ background: "var(--bg-subtle)" }}
                  title={`完成度 ${progressPct}%`}
                >
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${progressPct}%`,
                      background:
                        progressPct === 100
                          ? "var(--success-ink)"
                          : "var(--accent-solid)",
                    }}
                  />
                </div>
              )}

              {isViewingToday &&
                rolloverMode === "manual" &&
                pastOpenSummary.count > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleRolloverAllOverdue()}
                    className="chip"
                    style={{ color: "var(--accent-ink)" }}
                    title={`最早起源于 ${pastOpenSummary.earliest}`}
                  >
                    <span>
                      往期 {pastOpenSummary.count} 项未完成 · 移到今天
                    </span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                )}

              {isViewingPast && selectedPastOpenCount > 0 && (
                <button
                  type="button"
                  onClick={() => void handleCarryOverSelectedDay()}
                  className="chip"
                  style={{ color: "var(--accent-ink)" }}
                >
                  <span>将 {selectedPastOpenCount} 项未完成移到今天</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              )}

              {workspace.knownTags.length > 0 && (
                <span
                  className="mx-0.5 h-3.5 w-px"
                  style={{ background: "var(--border-hairline)" }}
                  aria-hidden
                />
              )}
              {workspace.knownTags.map((tag) => {
                const active =
                  activeTagFilter?.toLowerCase() === tag.toLowerCase();
                const hasRule = workspace.tagReminders.some(
                  (r) => r.enabled && r.tag.toLowerCase() === tag.toLowerCase(),
                );
                return (
                  <button
                    key={tag}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleToggleTagFilter(tag)}
                    className="chip"
                    title={
                      hasRule
                        ? `已配置定时提醒 · 点击筛选 #${tag}，再点一次取消`
                        : `点击筛选 #${tag}，再点一次取消`
                    }
                  >
                    <span>#{tag}</span>
                    {hasRule && (
                      <span
                        className="w-1.5 h-1.5 rounded-full"
                        style={{ background: "var(--accent-ink)" }}
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="shrink-0 flex items-center gap-1.5">
              {/* 4-Mode Color Block Arrangement Switcher */}
              <div
                className="segmented"
                role="group"
                aria-label="色块排列方式"
              >
                {LAYOUT_OPTIONS.map(({ key, label, title, Icon }) => {
                  const active = layoutMode === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => void handleUpdateLayout(key)}
                      title={title}
                      aria-pressed={active}
                      className="segmented-item !w-7 !px-0"
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span className="sr-only">{label}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setHideCompleted((v) => !v)}
                className="btn btn-sm btn-icon"
                style={{
                  color: hideCompleted
                    ? "var(--accent-ink)"
                    : "var(--text-muted)",
                  background: hideCompleted ? "var(--accent-soft)" : undefined,
                }}
                aria-pressed={hideCompleted}
                title={
                  hideCompleted ? "已隐藏已完成任务，点击显示" : "隐藏已完成任务"
                }
                aria-label={
                  hideCompleted ? "显示已完成任务" : "隐藏已完成任务"
                }
              >
                {hideCompleted ? (
                  <Eye className="w-3.5 h-3.5" />
                ) : (
                  <EyeOff className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          {/* Color-Block Arrangement Views — directional subtle transition on date switch */}
          <div key={selectedDate} className={dayTransitionClass}>
            {layoutMode === "grid" && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pb-6">
                {blocks.map((block, idx) => renderBlockCard(block, idx))}
              </div>
            )}

            {layoutMode === "masonry" && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start pb-6">
                {masonryColumns.map((col, colIdx) => (
                  <div key={colIdx} className="flex flex-col gap-4 min-w-0">
                    {col.map(({ block, index }) =>
                      renderBlockCard(block, index),
                    )}
                  </div>
                ))}
              </div>
            )}

            {layoutMode === "list" && (
              <div className="flex flex-col gap-3.5 max-w-3xl pb-6">
                {blocks.map((block, idx) => renderBlockCard(block, idx))}
              </div>
            )}

            {layoutMode === "board" && (
              <div className="flex items-start gap-3.5 overflow-x-auto pb-6 min-h-[340px]">
                {blocks.map((block, idx) => renderBlockCard(block, idx))}
              </div>
            )}
          </div>
        </main>

        {/* Right: Always-available Scratchpad ("随手记") */}
        <QuickNotesPanel
          notes={workspace.notes}
          blocks={blocks}
          knownTags={workspace.knownTags}
          selectedDate={selectedDate}
          activeTagFilter={activeTagFilter}
          isDark={isDark}
          onCreateNote={handleCreateNote}
          onUpdateNote={handleUpdateNote}
          onTogglePin={(id) => void handleTogglePinNote(id)}
          onDeleteNote={(id) => void handleDeleteNote(id)}
          onConvertNote={handleConvertNote}
          onConvertToEssay={handleConvertNoteToEssay}
          onClickTag={handleToggleTagFilter}
        />
      </div>

      {/* Modals */}
      <BlockModal
        open={blockModalOpen}
        editingBlock={editingBlock}
        isDark={isDark}
        onClose={() => setBlockModalOpen(false)}
        onSubmit={handleSaveBlock}
      />

      <RemindersModal
        open={remindersOpen}
        reminders={workspace.tagReminders}
        knownTags={workspace.knownTags}
        themeMode={themeMode}
        rolloverMode={rolloverMode}
        systemStatus={systemStatus}
        updateStatus={updateStatus}
        integrationStatus={integrationStatus}
        onClose={() => setRemindersOpen(false)}
        onUpsertReminder={handleUpsertReminder}
        onToggleReminder={handleToggleReminder}
        onDeleteReminder={handleDeleteReminder}
        onTestReminder={handleTestReminder}
        onUpdateShortcut={handleUpdateShortcut}
        onUpdateTheme={handleUpdateTheme}
        onUpdateRolloverMode={handleUpdateRolloverMode}
        onRevealData={handleRevealData}
        onExportBackup={handleExportBackup}
        onCheckForUpdates={handleCheckForUpdates}
        onSetAutomaticUpdateChecks={handleSetAutomaticUpdateChecks}
        onInstallCLI={handleInstallCLI}
        onInstallSkill={handleInstallSkill}
        onCopyMCPConfig={handleCopyMCPConfig}
      />

      <DeleteBlockDialog
        block={deletingBlock}
        otherBlocks={blocks.filter((b) => b.id !== deletingBlock?.id)}
        taskCount={
          deletingBlock
            ? workspace.tasks.filter((t) => t.blockId === deletingBlock.id)
                .length
            : 0
        }
        isDark={isDark}
        onClose={() => setDeletingBlock(null)}
        onConfirm={handleDeleteBlockConfirm}
      />

      <ToastBanner
        toasts={toasts}
        onDismiss={dismissToast}
        onFocusToast={(toast) => {
          if (toast.taskDate || toast.tag) handleChangeView("tasks");
          if (toast.taskDate) handleSelectDate(toast.taskDate);
          if (toast.tag) setActiveTagFilter(toast.tag);
        }}
      />
    </div>
  );
}
