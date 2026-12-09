import { useEffect, useState } from "react";
import {
  Bell,
  BellRing,
  Check,
  Copy,
  Download,
  FolderOpen,
  SlidersHorizontal,
  Sparkles,
  Terminal,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import type {
  IntegrationStatus,
  SystemStatus,
  TagReminder,
  UpdateStatus,
  UpsertTagReminderInput,
} from "../mygo";
import { ToggleSwitch } from "./ToggleSwitch";
import {
  formatRepeatRule,
  formatShortcutDisplay,
  todayKey,
} from "../lib/dates";

interface RemindersModalProps {
  open: boolean;
  reminders: TagReminder[];
  knownTags: string[];
  themeMode: string;
  rolloverMode: string;
  systemStatus: SystemStatus | null;
  updateStatus: UpdateStatus | null;
  integrationStatus: IntegrationStatus | null;
  onClose: () => void;
  onUpsertReminder: (input: UpsertTagReminderInput) => Promise<void>;
  onToggleReminder: (id: string, enabled: boolean) => Promise<void>;
  onDeleteReminder: (id: string) => Promise<void>;
  onTestReminder: (ruleId: string) => Promise<void>;
  onUpdateShortcut: (shortcut: string) => Promise<void>;
  onUpdateTheme: (mode: string) => Promise<void>;
  onUpdateRolloverMode: (mode: "auto" | "manual") => Promise<void>;
  onRevealData: () => Promise<void>;
  onExportBackup: () => Promise<void>;
  onCheckForUpdates: () => Promise<void>;
  onSetAutomaticUpdateChecks: (on: boolean) => Promise<void>;
  onInstallCLI: (withAlias: boolean) => Promise<void>;
  onInstallSkill: () => Promise<void>;
  onCopyMCPConfig: () => Promise<void>;
}

function formatCheckTime(iso: string): string {
  return new Date(iso).toLocaleString("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const WEEKDAYS = [
  { val: 1, label: "一" },
  { val: 2, label: "二" },
  { val: 3, label: "三" },
  { val: 4, label: "四" },
  { val: 5, label: "五" },
  { val: 6, label: "六" },
  { val: 0, label: "日" },
];

const SHORTCUT_PRESETS = [
  "Alt+Shift+Space",
  "CmdOrCtrl+Shift+N",
  "Alt+Shift+N",
  "CmdOrCtrl+Shift+K",
];

export function RemindersModal({
  open,
  reminders,
  knownTags,
  themeMode,
  rolloverMode,
  systemStatus,
  updateStatus,
  integrationStatus,
  onClose,
  onUpsertReminder,
  onToggleReminder,
  onDeleteReminder,
  onTestReminder,
  onUpdateShortcut,
  onUpdateTheme,
  onUpdateRolloverMode,
  onRevealData,
  onExportBackup,
  onCheckForUpdates,
  onSetAutomaticUpdateChecks,
  onInstallCLI,
  onInstallSkill,
  onCopyMCPConfig,
}: RemindersModalProps) {
  const [tab, setTab] = useState<"reminders" | "settings">("reminders");
  const [copiedMcp, setCopiedMcp] = useState(false);
  const [showMcpJson, setShowMcpJson] = useState(false);
  const [installingCli, setInstallingCli] = useState(false);
  const [installingSkill, setInstallingSkill] = useState(false);

  // Reminder form state
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [tag, setTag] = useState("");
  const [time, setTime] = useState("09:30");
  const [repeat, setRepeat] = useState<"daily" | "weekdays" | "custom" | "once">(
    "weekdays",
  );
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([1, 3, 5]);
  const [onceDate, setOnceDate] = useState(todayKey());
  const [onlyWhenOpen, setOnlyWhenOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  // The list comes first; the form opens to add or edit a rule.
  const [formOpen, setFormOpen] = useState(false);

  // Settings state
  const [shortcutDraft, setShortcutDraft] = useState(
    systemStatus?.quickShortcut ?? "Alt+Shift+Space",
  );
  const [shortcutMsg, setShortcutMsg] = useState("");

  useEffect(() => {
    if (open) {
      setShortcutDraft(systemStatus?.quickShortcut ?? "Alt+Shift+Space");
      setShortcutMsg("");
      setFormError("");
    }
  }, [open, systemStatus?.quickShortcut]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (formOpen) {
          setEditingId(undefined);
          setTag("");
          setTime("09:30");
          setRepeat("weekdays");
          setDaysOfWeek([1, 3, 5]);
          setOnceDate(todayKey());
          setOnlyWhenOpen(false);
          setMessage("");
          setFormError("");
          setFormOpen(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, formOpen, onClose]);

  if (!open) return null;

  const resetForm = () => {
    setEditingId(undefined);
    setTag("");
    setTime("09:30");
    setRepeat("weekdays");
    setDaysOfWeek([1, 3, 5]);
    setOnceDate(todayKey());
    setOnlyWhenOpen(false);
    setMessage("");
    setFormError("");
  };

  const loadIntoForm = (r: TagReminder) => {
    setEditingId(r.id);
    setTag(r.tag);
    setTime(r.time);
    setRepeat((r.repeat as "daily" | "weekdays" | "custom" | "once") || "daily");
    setDaysOfWeek(r.daysOfWeek && r.daysOfWeek.length > 0 ? r.daysOfWeek : [1, 3, 5]);
    setOnceDate(r.onceDate || todayKey());
    setOnlyWhenOpen(Boolean(r.onlyWhenOpen));
    setMessage(r.message ?? "");
    setFormError("");
  };

  const toggleDay = (d: number) => {
    setDaysOfWeek((prev) =>
      prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d],
    );
  };

  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    const cleanTag = tag.trim().replace(/^#+/, "");
    if (!cleanTag) {
      setFormError("请输入或选择一个标签");
      return;
    }
    if (repeat === "custom" && daysOfWeek.length === 0) {
      setFormError("自定义周期请至少选择一天");
      return;
    }

    setSaving(true);
    try {
      await onUpsertReminder({
        id: editingId,
        tag: cleanTag,
        time,
        repeat,
        daysOfWeek: repeat === "custom" ? daysOfWeek : undefined,
        onceDate: repeat === "once" ? onceDate : undefined,
        onlyWhenOpen,
        message: message.trim() || undefined,
        enabled: true,
      });
      resetForm();
      setFormOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "保存失败");
    } finally {
      setSaving(false);
    }
  };

  const handleApplyShortcut = async (sc: string) => {
    setShortcutMsg("");
    try {
      await onUpdateShortcut(sc);
      setShortcutDraft(sc);
      setShortcutMsg("全局快捷键已更新并生效");
    } catch (err) {
      setShortcutMsg(err instanceof Error ? err.message : "快捷键注册失败");
    }
  };

  const openForm = () => {
    resetForm();
    setFormOpen(true);
  };

  const closeForm = () => {
    resetForm();
    setFormOpen(false);
  };

  const cleanTag = tag.replace(/^#+/, "");
  const shortcutActive = Boolean(systemStatus?.shortcutActive);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card w-full max-w-[600px] max-h-[85vh] flex flex-col overflow-hidden animate-modal"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="提醒与偏好设置"
      >
        {/* Header: section tabs and close */}
        <div
          className="px-4 h-[52px] shrink-0 border-b flex items-center justify-between"
          style={{ borderColor: "var(--border-hairline)" }}
        >
          <div
            className="inline-flex items-center h-8 p-[3px] rounded-[11px]"
            style={{
              background: "var(--bg-subtle)",
              boxShadow: "inset 0 0 0 1px var(--border-hairline)",
            }}
            role="tablist"
          >
            {(
              [
                { key: "reminders", label: "提醒", Icon: Bell, count: reminders.length },
                { key: "settings", label: "偏好与数据", Icon: SlidersHorizontal, count: 0 },
              ] as const
            ).map(({ key, label, Icon, count }) => {
              const active = tab === key;
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(key)}
                  className="section-tab inline-flex items-center gap-1.5 h-full px-3 rounded-lg text-[12.5px] leading-none cursor-pointer"
                  style={{
                    background: active ? "var(--bg-surface)" : "transparent",
                    color: active ? "var(--text-primary)" : "var(--text-muted)",
                    fontWeight: active ? 600 : 500,
                    boxShadow: active
                      ? "0 0 0 1px var(--border-hairline), inset 0 1px 0 var(--surface-highlight), var(--shadow-xs)"
                      : "none",
                  }}
                >
                  <Icon
                    className="w-[14px] h-[14px]"
                    style={{ color: active ? "var(--accent-ink)" : "currentColor" }}
                  />
                  <span>{label}</span>
                  {count > 0 && <span className="count-badge">{count}</span>}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="btn btn-sm btn-icon"
            title="关闭 (Esc)"
            aria-label="关闭"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
          {tab === "reminders" ? (
            <>
              <section>
                <div className="flex items-end justify-between mb-1.5">
                  <div className="settings-label" style={{ marginBottom: 0 }}>
                    按标签定时提醒
                  </div>
                  <button
                    type="button"
                    onClick={() => void onTestReminder("")}
                    className="btn btn-sm"
                    title="发一条测试通知，确认系统通知权限正常"
                  >
                    <BellRing className="w-3.5 h-3.5" />
                    <span>测试通知</span>
                  </button>
                </div>

                <div className="settings-group">
                  {reminders.map((r) => (
                    <div
                      key={r.id}
                      className="settings-row reveal-host"
                      style={{ opacity: r.enabled ? 1 : 0.55 }}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span
                            className="px-1.5 py-0.5 rounded-md text-[11.5px] font-semibold"
                            style={{
                              background: "var(--accent-soft)",
                              color: "var(--accent-ink)",
                            }}
                          >
                            #{r.tag}
                          </span>
                          <span
                            className="text-[13px] font-semibold tabular-nums"
                            style={{ color: "var(--text-primary)" }}
                          >
                            {r.time}
                          </span>
                          <span className="text-[11.5px]" style={{ color: "var(--text-secondary)" }}>
                            {formatRepeatRule(r.repeat, r.daysOfWeek, r.onceDate)}
                            {r.onlyWhenOpen ? " · 有待办时才提醒" : ""}
                          </span>
                        </div>
                        {r.message && (
                          <p className="settings-row-desc truncate">{r.message}</p>
                        )}
                      </div>

                      <div className="shrink-0 flex items-center gap-0.5">
                        <div className="reveal-on-hover flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => void onTestReminder(r.id)}
                            className="btn btn-sm"
                            title="立即预览这条提醒的通知效果"
                          >
                            试一下
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              loadIntoForm(r);
                              setFormOpen(true);
                            }}
                            className="btn btn-sm btn-icon"
                            title="编辑"
                            aria-label={`编辑 #${r.tag} 提醒`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void onDeleteReminder(r.id)}
                            className="btn btn-sm btn-icon btn-danger"
                            title="删除"
                            aria-label={`删除 #${r.tag} 提醒`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <ToggleSwitch
                          checked={r.enabled}
                          onChange={(next) => void onToggleReminder(r.id, next)}
                          label={`启用 #${r.tag} 提醒`}
                          className="ml-1.5"
                        />
                      </div>
                    </div>
                  ))}

                  {!formOpen && (
                    <button
                      type="button"
                      onClick={openForm}
                      className="settings-row w-full text-left transition-colors hover:bg-[var(--bg-hover)]"
                      style={{
                        justifyContent: "flex-start",
                        gap: 8,
                        borderRadius: reminders.length === 0 ? 14 : "0 0 14px 14px",
                        color: "var(--accent-ink)",
                      }}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span className="text-[13px] font-medium">添加提醒</span>
                      {reminders.length === 0 && (
                        <span className="text-[11.5px]" style={{ color: "var(--text-muted)" }}>
                          到点汇总某个标签下的待办，弹出系统通知
                        </span>
                      )}
                    </button>
                  )}
                </div>
              </section>

              {formOpen && (
                <form
                  onSubmit={(e) => void handleSaveRule(e)}
                  className="settings-group animate-fade-slide"
                >
                  <div className="settings-row">
                    <span className="settings-row-title shrink-0 w-14">标签</span>
                    <div className="flex-1 min-w-0">
                      <input
                        type="text"
                        value={tag}
                        onChange={(e) => setTag(e.target.value)}
                        placeholder="例如：日报、晨会、项目A"
                        autoFocus
                        className="field"
                      />
                      {knownTags.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {knownTags.slice(0, 8).map((kt) => (
                            <button
                              key={kt}
                              type="button"
                              aria-pressed={cleanTag === kt}
                              onClick={() => setTag(kt)}
                              className="chip"
                              style={{ height: 22 }}
                            >
                              #{kt}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="settings-row">
                    <span className="settings-row-title shrink-0 w-14">时间</span>
                    <div className="flex-1 flex flex-wrap items-center gap-1.5">
                      <input
                        type="time"
                        value={time}
                        onChange={(e) => setTime(e.target.value)}
                        required
                        className="field tabular-nums"
                        style={{ width: 108 }}
                      />
                      {(
                        [
                          ["daily", "每天"],
                          ["weekdays", "工作日"],
                          ["custom", "选周几"],
                          ["once", "单次"],
                        ] as const
                      ).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          aria-pressed={repeat === key}
                          onClick={() => setRepeat(key)}
                          className="chip"
                          style={{ height: 28, padding: "0 11px" }}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {repeat === "custom" && (
                    <div className="settings-row">
                      <span className="settings-row-title shrink-0 w-14">周几</span>
                      <div className="flex-1 flex items-center gap-1.5">
                        {WEEKDAYS.map((wd) => (
                          <button
                            key={wd.val}
                            type="button"
                            aria-pressed={daysOfWeek.includes(wd.val)}
                            onClick={() => toggleDay(wd.val)}
                            className="chip"
                            style={{ width: 30, height: 30, padding: 0, justifyContent: "center" }}
                          >
                            {wd.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {repeat === "once" && (
                    <div className="settings-row">
                      <span className="settings-row-title shrink-0 w-14">日期</span>
                      <div className="flex-1">
                        <input
                          type="date"
                          value={onceDate}
                          onChange={(e) => setOnceDate(e.target.value)}
                          className="field"
                          style={{ width: 150 }}
                        />
                      </div>
                    </div>
                  )}

                  <div className="settings-row">
                    <span className="settings-row-title shrink-0 w-14">附言</span>
                    <input
                      type="text"
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder="可选，例如：下班前检查并发送日报"
                      className="field"
                    />
                  </div>

                  <div className="settings-row">
                    <div>
                      <div className="settings-row-title">没有待办时不打扰</div>
                      <div className="settings-row-desc">
                        该标签下没有未完成任务时，跳过这次提醒
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={onlyWhenOpen}
                      onChange={setOnlyWhenOpen}
                      label="没有待办时不打扰"
                    />
                  </div>

                  <div className="settings-row">
                    <span className="text-[11.5px]" style={{ color: "var(--danger-ink)" }}>
                      {formError}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button type="button" onClick={closeForm} className="btn">
                        取消
                      </button>
                      <button type="submit" disabled={saving} className="btn btn-primary">
                        {editingId ? "保存修改" : "添加提醒"}
                      </button>
                    </div>
                  </div>
                </form>
              )}
            </>
          ) : (
            <>
              <section>
                <div className="settings-label">通用</div>
                <div className="settings-group">
                  <div className="settings-row">
                    <div>
                      <div className="settings-row-title">未完成任务自动保留到今天</div>
                      <div className="settings-row-desc">
                        {rolloverMode !== "manual"
                          ? "跨天后把往期未完成的任务顺延到今天，并标出原日期；单条任务可设为「仅限当日」。"
                          : "已关闭：未完成任务留在原日期，需要时在任务页手动移到今天。"}
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={rolloverMode !== "manual"}
                      onChange={(next) =>
                        void onUpdateRolloverMode(next ? "auto" : "manual")
                      }
                      label="未完成任务自动保留到今天"
                    />
                  </div>

                  <div className="settings-row">
                    <div className="settings-row-title">外观</div>
                    <div className="segmented" role="group" aria-label="外观">
                      {(
                        [
                          ["system", "跟随系统"],
                          ["light", "浅色"],
                          ["dark", "深色"],
                        ] as const
                      ).map(([val, label]) => (
                        <button
                          key={val}
                          type="button"
                          aria-pressed={themeMode === val}
                          onClick={() => void onUpdateTheme(val)}
                          className="segmented-item"
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </section>

              <section>
                <div className="settings-label">悬浮速记快捷键</div>
                <div className="settings-group">
                  <div className="settings-row">
                    <div>
                      <div className="settings-row-title">全局快捷键</div>
                      <div className="settings-row-desc">
                        在任何应用上方（包括全屏窗口）呼出速记框
                      </div>
                    </div>
                    <span
                      className="status-pill"
                      style={{
                        background: shortcutActive
                          ? "var(--success-soft)"
                          : "var(--warn-soft)",
                        color: shortcutActive
                          ? "var(--success-ink)"
                          : "var(--warn-ink)",
                      }}
                    >
                      {shortcutActive ? "已生效" : "未生效"}
                    </span>
                  </div>

                  <div className="settings-row" style={{ display: "block" }}>
                    <div className="flex flex-wrap gap-1.5">
                      {SHORTCUT_PRESETS.map((sc) => (
                        <button
                          key={sc}
                          type="button"
                          aria-pressed={shortcutDraft === sc}
                          onClick={() => void handleApplyShortcut(sc)}
                          className="chip font-mono"
                          style={{ height: 28, padding: "0 10px" }}
                        >
                          {formatShortcutDisplay(sc)}
                        </button>
                      ))}
                    </div>
                    <div className="mt-2 flex items-center gap-1.5">
                      <input
                        type="text"
                        value={shortcutDraft}
                        onChange={(e) => setShortcutDraft(e.target.value)}
                        placeholder="自定义，如 Alt+Shift+Space"
                        className="field font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => void handleApplyShortcut(shortcutDraft)}
                        className="btn btn-secondary shrink-0"
                      >
                        应用
                      </button>
                    </div>
                    {(shortcutMsg || systemStatus?.shortcutError) && (
                      <p className="settings-row-desc mt-2">
                        {shortcutMsg || systemStatus?.shortcutError}
                      </p>
                    )}
                  </div>
                </div>
              </section>

              <section>
                <div className="settings-label">AI 与命令行集成（CLI · MCP · Skill）</div>
                <div className="settings-group">
                  <div className="settings-row">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="settings-row-title">命令行工具</span>
                        <span
                          className="status-pill"
                          style={{
                            background: integrationStatus?.cliPointsHere
                              ? "var(--success-soft)"
                              : "var(--bg-subtle)",
                            color: integrationStatus?.cliPointsHere
                              ? "var(--success-ink)"
                              : "var(--text-muted)",
                          }}
                        >
                          {integrationStatus?.cliPointsHere
                            ? integrationStatus.aliasPointsHere
                              ? "已安装 (含 easysched)"
                              : "已安装"
                            : integrationStatus?.cliInstalled
                              ? "需更新软链"
                              : "未安装"}
                        </span>
                      </div>
                      <div className="settings-row-desc font-mono break-all">
                        {integrationStatus?.cliPath || "~/.local/bin/schednautix"}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={installingCli}
                      onClick={async () => {
                        setInstallingCli(true);
                        try {
                          await onInstallCLI(true);
                        } finally {
                          setInstallingCli(false);
                        }
                      }}
                      className="btn btn-secondary shrink-0"
                    >
                      <Terminal className="w-3.5 h-3.5" />
                      <span>
                        {integrationStatus?.cliPointsHere
                          ? "重新安装"
                          : "安装 CLI"}
                      </span>
                    </button>
                  </div>

                  <div className="settings-row">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="settings-row-title">Agent Skill</span>
                        <span
                          className="status-pill"
                          style={{
                            background: integrationStatus?.skillInstalled
                              ? "var(--success-soft)"
                              : "var(--bg-subtle)",
                            color: integrationStatus?.skillInstalled
                              ? "var(--success-ink)"
                              : "var(--text-muted)",
                          }}
                        >
                          {integrationStatus?.skillInstalled ? "已安装" : "未安装"}
                        </span>
                      </div>
                      <div className="settings-row-desc font-mono break-all">
                        {integrationStatus?.skillPath ||
                          "~/.agents/skills/schednautix/SKILL.md"}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={installingSkill}
                      onClick={async () => {
                        setInstallingSkill(true);
                        try {
                          await onInstallSkill();
                        } finally {
                          setInstallingSkill(false);
                        }
                      }}
                      className="btn btn-secondary shrink-0"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>
                        {integrationStatus?.skillInstalled
                          ? "更新 Skill"
                          : "安装 Skill"}
                      </span>
                    </button>
                  </div>

                  <div className="settings-row" style={{ display: "block" }}>
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="settings-row-title">MCP Server (stdio)</span>
                          <span
                            className="status-pill"
                            style={{
                              background: integrationStatus?.ipcActive
                                ? "var(--success-soft)"
                                : "var(--warn-soft)",
                              color: integrationStatus?.ipcActive
                                ? "var(--success-ink)"
                                : "var(--warn-ink)",
                            }}
                          >
                            {integrationStatus?.ipcActive
                              ? "IPC 实时同步中"
                              : "离线降级模式"}
                          </span>
                        </div>
                        <div className="settings-row-desc">
                          通过 <code className="font-mono">schednautix mcp</code> 接入 Claude Code / Antigravity / Codex / Cursor，桌面端在线时秒级同步界面。
                        </div>
                      </div>
                      <div className="shrink-0 flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setShowMcpJson((v) => !v)}
                          className="btn btn-sm"
                        >
                          {showMcpJson ? "收起" : "查看配置"}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await onCopyMCPConfig();
                            setCopiedMcp(true);
                            window.setTimeout(() => setCopiedMcp(false), 1800);
                          }}
                          className="btn btn-secondary shrink-0"
                        >
                          {copiedMcp ? (
                            <Check
                              className="w-3.5 h-3.5"
                              style={{ color: "var(--success-ink)" }}
                            />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedMcp ? "已复制" : "复制配置"}</span>
                        </button>
                      </div>
                    </div>

                    {showMcpJson && integrationStatus?.mcpConfigJson && (
                      <pre
                        className="mt-2.5 p-2.5 rounded-xl border text-[11px] leading-relaxed font-mono overflow-x-auto select-text"
                        style={{
                          background: "var(--bg-subtle)",
                          borderColor: "var(--border-hairline)",
                          color: "var(--text-primary)",
                        }}
                      >
                        {integrationStatus.mcpConfigJson}
                      </pre>
                    )}
                  </div>
                </div>
              </section>

              <section>
                <div className="settings-label">版本与更新</div>
                <div className="settings-group">
                  <div className="settings-row">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="settings-row-title tabular-nums">
                          {updateStatus ? `v${updateStatus.currentVersion}` : "加载中…"}
                        </span>
                        {updateStatus?.availableVersion && (
                          <span
                            className="status-pill"
                            style={{
                              background: "var(--accent-soft)",
                              color: "var(--accent-ink)",
                            }}
                          >
                            有新版本 v{updateStatus.availableVersion}
                          </span>
                        )}
                      </div>
                      <div className="settings-row-desc tabular-nums">
                        {updateStatus?.lastCheck
                          ? `上次检查 ${formatCheckTime(updateStatus.lastCheck)}`
                          : "尚未检查过更新"}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void onCheckForUpdates()}
                      className="btn btn-secondary shrink-0"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>检查更新</span>
                    </button>
                  </div>

                  <div className="settings-row">
                    <div>
                      <div className="settings-row-title">后台自动检查</div>
                      <div className="settings-row-desc">
                        启动后和每天各检查一次 GitHub Releases，只读取版本清单，不上传任何数据。
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={Boolean(updateStatus?.automaticChecks)}
                      onChange={(next) => void onSetAutomaticUpdateChecks(next)}
                      label="后台自动检查更新"
                    />
                  </div>

                  {updateStatus && !updateStatus.canUpdate && (
                    <div className="settings-row">
                      <div className="settings-row-desc" style={{ marginTop: 0 }}>
                        当前构建无法自动更新：开发模式或未签名更新的构建不带更新功能，应用所在目录不可写时也无法替换。请使用正式发布的版本，并放在「应用程序」文件夹。
                      </div>
                    </div>
                  )}
                </div>
              </section>

              <section>
                <div className="settings-label">本地数据</div>
                <div className="settings-group">
                  <div className="settings-row">
                    <div className="min-w-0">
                      <div className="settings-row-title">数据文件</div>
                      <div className="settings-row-desc font-mono break-all">
                        {systemStatus?.dataPath || "加载中…"}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void onRevealData()}
                      className="btn btn-secondary shrink-0"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      <span>在访达中显示</span>
                    </button>
                  </div>
                  <div className="settings-row">
                    <div>
                      <div className="settings-row-title">备份</div>
                      <div className="settings-row-desc">
                        把全部任务、随手记、灵感和设置导出为一个 JSON 文件
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void onExportBackup()}
                      className="btn btn-secondary shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>导出备份</span>
                    </button>
                  </div>
                </div>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
