import { useEffect, useMemo, useRef, useState } from "react";
import {
  Braces,
  Check,
  Copy,
  ExternalLink,
  Pencil,
  Pin,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Terminal,
  Trash2,
  X,
} from "lucide-react";
import type {
  CreatePromptInput,
  Prompt,
  UpdatePromptInput,
} from "../mygo";
import { formatNoteTime } from "../lib/dates";
import { displayURL } from "../lib/inspirations";
import {
  extractPromptVars,
  renderPrompt,
  searchablePromptText,
  sortPrompts,
  tokenizePrompt,
  type PromptSortMode,
} from "../lib/prompts";

interface PromptLibraryProps {
  prompts: Prompt[];
  /** Incremented by TopBar "+ 新建 Prompt" button to enter create mode. */
  createSignal: number;
  onCreate: (input: CreatePromptInput) => Promise<Prompt | null>;
  onUpdate: (input: UpdatePromptInput) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onTogglePin: (id: string) => Promise<void>;
  onCopy: (id: string, renderedText: string) => Promise<void>;
  onOpenLink: (url: string) => void;
}

/**
 * Dedicated Prompt Library workbench: left searchable list + right reading,
 * {{variable}} live-fill runner, one-click copy and inline editor.
 */
export function PromptLibrary({
  prompts,
  createSignal,
  onCreate,
  onUpdate,
  onDelete,
  onTogglePin,
  onCopy,
  onOpenLink,
}: PromptLibraryProps) {
  const [query, setQuery] = useState("");
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [sortMode, setSortMode] = useState<PromptSortMode>("popular");
  const [selectedId, setSelectedId] = useState<string | null>(
    () => prompts[0]?.id ?? null,
  );

  // Editor state (inline inside the right pane)
  const [editorMode, setEditorMode] = useState<"idle" | "create" | "edit">(
    "idle",
  );
  const [draftTitle, setDraftTitle] = useState("");
  const [draftDesc, setDraftDesc] = useState("");
  const [draftContent, setDraftContent] = useState("");
  const [draftSourceUrl, setDraftSourceUrl] = useState("");
  const [draftTags, setDraftTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState("");
  const [saving, setSaving] = useState(false);

  // Runner state
  const [varValues, setVarValues] = useState<Record<string, string>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedRaw, setCopiedRaw] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const searchRef = useRef<HTMLInputElement | null>(null);
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const lastCreateSignal = useRef(createSignal);

  const usedTags = useMemo(() => {
    const seen = new Map<string, string>();
    for (const p of prompts) {
      for (const t of p.tags) {
        if (!seen.has(t.toLowerCase())) seen.set(t.toLowerCase(), t);
      }
    }
    return [...seen.values()];
  }, [prompts]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = prompts.filter((p) => {
      if (
        tagFilter &&
        !p.tags.some((t) => t.toLowerCase() === tagFilter.toLowerCase())
      ) {
        return false;
      }
      return !q || searchablePromptText(p).includes(q);
    });
    return sortPrompts(filtered, sortMode);
  }, [prompts, query, tagFilter, sortMode]);

  // Keep selection valid when list changes.
  useEffect(() => {
    if (editorMode === "create") return;
    if (selectedId && prompts.some((p) => p.id === selectedId)) return;
    setSelectedId(visible[0]?.id ?? prompts[0]?.id ?? null);
  }, [prompts, visible, selectedId, editorMode]);

  const selectedPrompt = useMemo(
    () => prompts.find((p) => p.id === selectedId) ?? null,
    [prompts, selectedId],
  );

  // Reset variable inputs & delete guard when switching prompts.
  useEffect(() => {
    setVarValues({});
    setConfirmDeleteId(null);
    setCopiedRaw(false);
  }, [selectedId]);

  const openCreate = () => {
    setEditorMode("create");
    setDraftTitle("");
    setDraftDesc("");
    setDraftContent("");
    setDraftSourceUrl("");
    setDraftTags(tagFilter ? [tagFilter] : []);
    setTagInput("");
    setConfirmDeleteId(null);
    window.setTimeout(() => titleInputRef.current?.focus(), 20);
  };

  // Triggered when TopBar "+ 新建 Prompt" is clicked.
  useEffect(() => {
    if (createSignal !== lastCreateSignal.current) {
      lastCreateSignal.current = createSignal;
      openCreate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [createSignal]);

  const openEdit = (p: Prompt) => {
    setEditorMode("edit");
    setDraftTitle(p.title);
    setDraftDesc(p.description ?? "");
    setDraftContent(p.content);
    setDraftSourceUrl(p.sourceUrl ?? "");
    setDraftTags([...p.tags]);
    setTagInput("");
    setConfirmDeleteId(null);
    window.setTimeout(() => titleInputRef.current?.focus(), 20);
  };

  const cancelEditor = () => {
    setEditorMode("idle");
  };

  const addDraftTag = (raw: string) => {
    const clean = raw.trim().replace(/^#+/, "");
    if (!clean) return;
    if (!draftTags.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      setDraftTags((prev) => [...prev, clean]);
    }
    setTagInput("");
  };

  const toggleDraftTag = (tag: string) => {
    setDraftTags((prev) =>
      prev.some((t) => t.toLowerCase() === tag.toLowerCase())
        ? prev.filter((t) => t.toLowerCase() !== tag.toLowerCase())
        : [...prev, tag],
    );
  };

  const handleSaveEditor = async () => {
    if (!draftContent.trim() || saving) return;
    setSaving(true);
    try {
      const pendingTag = tagInput.trim().replace(/^#+/, "");
      const finalTags =
        pendingTag &&
        !draftTags.some((t) => t.toLowerCase() === pendingTag.toLowerCase())
          ? [...draftTags, pendingTag]
          : draftTags;

      if (editorMode === "create") {
        const created = await onCreate({
          title: draftTitle.trim(),
          content: draftContent,
          description: draftDesc.trim() || undefined,
          sourceUrl: draftSourceUrl.trim() || undefined,
          tags: finalTags,
        });
        if (created) setSelectedId(created.id);
      } else if (selectedPrompt) {
        await onUpdate({
          id: selectedPrompt.id,
          title: draftTitle.trim(),
          content: draftContent,
          description: draftDesc.trim() || undefined,
          sourceUrl: draftSourceUrl.trim() || undefined,
          tags: finalTags,
          pinned: Boolean(selectedPrompt.pinned),
        });
      }
      setEditorMode("idle");
    } finally {
      setSaving(false);
    }
  };

  const handleCopyPrompt = async (p: Prompt, textToCopy?: string, isRaw = false) => {
    await onCopy(p.id, textToCopy ?? p.content);
    if (isRaw) {
      setCopiedRaw(true);
      window.setTimeout(() => setCopiedRaw(false), 1600);
    } else {
      setCopiedId(p.id);
      window.setTimeout(() => {
        setCopiedId((curr) => (curr === p.id ? null : curr));
      }, 1600);
    }
  };

  const handleDeletePrompt = async (id: string) => {
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id);
      return;
    }
    await onDelete(id);
    setConfirmDeleteId(null);
    if (editorMode === "edit") setEditorMode("idle");
  };

  // Keyboard shortcut: "/" focuses search when idle and not typing; Esc closes editor.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);
      if (e.key === "Escape" && editorMode !== "idle") {
        e.preventDefault();
        cancelEditor();
        return;
      }
      if (!typing && e.key === "/" && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editorMode]);

  const selectedVars = useMemo(
    () => (selectedPrompt ? extractPromptVars(selectedPrompt.content) : []),
    [selectedPrompt],
  );

  const draftVars = useMemo(
    () => extractPromptVars(draftContent),
    [draftContent],
  );

  const filledCount = useMemo(
    () =>
      selectedVars.filter((v) => (varValues[v.name] ?? "").trim() !== "")
        .length,
    [selectedVars, varValues],
  );

  const renderedText = useMemo(
    () =>
      selectedPrompt ? renderPrompt(selectedPrompt.content, varValues) : "",
    [selectedPrompt, varValues],
  );

  const tokens = useMemo(
    () =>
      selectedPrompt ? tokenizePrompt(selectedPrompt.content, varValues) : [],
    [selectedPrompt, varValues],
  );

  return (
    <div className="flex-1 min-h-0 flex overflow-hidden">
      {/* Left sidebar: search, filters & prompt list */}
      <aside
        className="w-[316px] lg:w-[356px] shrink-0 h-full flex flex-col border-r"
        style={{
          borderColor: "var(--border-hairline)",
          background: "var(--bg-sidebar)",
        }}
      >
        {/* Search & sort header */}
        <div className="px-3.5 pt-3.5 pb-2.5 space-y-2.5">
          <div className="flex items-center gap-2">
            <div className="search-field flex-1 min-w-0">
              <Search
                className="w-3.5 h-3.5 shrink-0"
                style={{ color: "var(--text-muted)" }}
              />
              <input
                ref={searchRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索 Prompt、场景或 #标签…"
                className="w-full text-xs bg-transparent outline-none placeholder:text-[var(--text-muted)]"
                style={{ color: "var(--text-primary)" }}
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="p-0.5 rounded cursor-pointer hover:bg-[var(--bg-hover)]"
                  style={{ color: "var(--text-muted)" }}
                  aria-label="清空搜索"
                >
                  <X className="w-3 h-3" />
                </button>
              ) : (
                <kbd className="kbd shrink-0">/</kbd>
              )}
            </div>

            <div className="segmented shrink-0" role="group" aria-label="排序">
              {(
                [
                  ["popular", "常用"],
                  ["recent", "最新"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={sortMode === key}
                  onClick={() => setSortMode(key)}
                  className="segmented-item !px-2"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Tag filter strip */}
          {usedTags.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 pr-3 [mask-image:linear-gradient(to_right,black_calc(100%-16px),transparent)]">
              {usedTags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  aria-pressed={
                    tagFilter?.toLowerCase() === tag.toLowerCase()
                  }
                  onClick={() =>
                    setTagFilter((curr) =>
                      curr?.toLowerCase() === tag.toLowerCase() ? null : tag,
                    )
                  }
                  className="chip shrink-0"
                >
                  #{tag}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Prompt list */}
        <div className="flex-1 overflow-y-auto px-3 pb-4 space-y-1.5">
          {visible.length === 0 ? (
            <div
              className="text-center py-12 px-4 text-xs leading-relaxed"
              style={{ color: "var(--text-muted)" }}
            >
              {query || tagFilter
                ? "没有匹配的 Prompt"
                : "还没有收藏 Prompt，点击右上角「新建 Prompt」开始积累"}
            </div>
          ) : (
            visible.map((p) => {
              const active =
                editorMode !== "create" && selectedId === p.id;
              const vars = extractPromptVars(p.content);
              const isCopied = copiedId === p.id;
              return (
                <div
                  key={p.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    setSelectedId(p.id);
                    if (editorMode !== "idle") setEditorMode("idle");
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelectedId(p.id);
                      if (editorMode !== "idle") setEditorMode("idle");
                    }
                  }}
                  className="reveal-host relative rounded-2xl border p-3 cursor-pointer transition-all"
                  style={{
                    background: active ? "var(--bg-surface)" : "transparent",
                    borderColor: active
                      ? "var(--border-strong)"
                      : p.pinned
                        ? "var(--pin-border)"
                        : "transparent",
                    boxShadow: active
                      ? "inset 0 1px 0 var(--surface-highlight), var(--shadow-card)"
                      : "none",
                  }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {p.pinned && (
                        <Pin
                          className="w-3 h-3 shrink-0"
                          style={{
                            color: "var(--pin-ink)",
                            fill: "var(--pin-soft)",
                          }}
                        />
                      )}
                      <h3
                        className="text-[13.5px] font-semibold leading-snug truncate"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {p.title}
                      </h3>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleCopyPrompt(p);
                      }}
                      className={`btn btn-xs btn-icon shrink-0 ${
                        isCopied ? "opacity-100" : "reveal-on-hover"
                      }`}
                      style={{
                        color: isCopied
                          ? "var(--success-ink)"
                          : "var(--text-secondary)",
                      }}
                      title="一键复制 Prompt 原文"
                      aria-label={`复制 ${p.title}`}
                    >
                      {isCopied ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>

                  <p
                    className="mt-1 text-[12px] leading-relaxed line-clamp-2"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    {p.description || p.content}
                  </p>

                  <div
                    className="mt-2 flex flex-wrap items-center gap-1.5 text-[10.5px] tabular-nums"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {vars.length > 0 && (
                      <span
                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md font-medium"
                        style={{
                          background: "var(--accent-soft)",
                          color: "var(--accent-ink)",
                        }}
                      >
                        <Braces className="w-2.5 h-2.5" />
                        <span>{vars.length} 变量</span>
                      </span>
                    )}
                    {p.tags.slice(0, 3).map((tag) => (
                      <span
                        key={tag}
                        className="px-1.5 py-0.5 rounded-md"
                        style={{
                          background: "var(--bg-subtle)",
                          color: "var(--text-secondary)",
                        }}
                      >
                        #{tag}
                      </span>
                    ))}
                    {(p.useCount ?? 0) > 0 && (
                      <span className="ml-auto">已用 {p.useCount} 次</span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Right pane: Prompt Editor OR Prompt Detail & Variable Runner */}
      <main className="flex-1 min-w-0 h-full overflow-y-auto px-6 py-5">
        {editorMode !== "idle" ? (
          <div className="max-w-3xl mx-auto surface-card rounded-2xl p-5 space-y-4 animate-fade-slide">
            <div className="flex items-center justify-between gap-2">
              <h2
                className="font-display text-[17px] font-semibold"
                style={{ color: "var(--text-primary)" }}
              >
                {editorMode === "create" ? "新建 Prompt" : "编辑 Prompt"}
              </h2>
              <button
                type="button"
                onClick={cancelEditor}
                className="btn btn-sm btn-icon"
                title="取消 (Esc)"
                aria-label="取消编辑"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label
                  className="block text-[11.5px] font-medium mb-1"
                  style={{ color: "var(--text-secondary)" }}
                >
                  标题
                </label>
                <input
                  ref={titleInputRef}
                  type="text"
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  placeholder="例如：Go 代码深度评审 / 架构评审助手"
                  className="field"
                />
              </div>

              <div>
                <label
                  className="block text-[11.5px] font-medium mb-1"
                  style={{ color: "var(--text-secondary)" }}
                >
                  来源链接（可选）
                </label>
                <input
                  type="url"
                  value={draftSourceUrl}
                  onChange={(e) => setDraftSourceUrl(e.target.value)}
                  placeholder="https://x.com/... 或文章链接"
                  className="field"
                />
              </div>
            </div>

            <div>
              <label
                className="block text-[11.5px] font-medium mb-1"
                style={{ color: "var(--text-secondary)" }}
              >
                适用场景 / 备注（可选）
              </label>
              <input
                type="text"
                value={draftDesc}
                onChange={(e) => setDraftDesc(e.target.value)}
                placeholder="什么时候用效果最好、适合哪个模型等"
                className="field"
              />
            </div>

            {/* Tags editor */}
            <div>
              <label
                className="block text-[11.5px] font-medium mb-1.5"
                style={{ color: "var(--text-secondary)" }}
              >
                标签
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                {draftTags.map((t) => (
                  <span
                    key={t}
                    className="inline-flex items-center gap-1 h-6 pl-2 pr-1.5 rounded-full text-[11.5px] font-medium"
                    style={{
                      background: "var(--accent-soft)",
                      color: "var(--accent-ink)",
                    }}
                  >
                    <span>#{t}</span>
                    <button
                      type="button"
                      onClick={() => toggleDraftTag(t)}
                      className="p-0.5 rounded-full opacity-70 hover:opacity-100 cursor-pointer"
                      aria-label={`移除 #${t}`}
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </span>
                ))}
                <input
                  type="text"
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing) return;
                    if (e.key === "Enter" || e.key === ",") {
                      e.preventDefault();
                      addDraftTag(tagInput);
                    }
                  }}
                  placeholder="输入标签回车添加…"
                  className="field !w-40 !h-6 !text-[11.5px] !rounded-full"
                />
              </div>
              {usedTags.length > 0 && (
                <div className="mt-2 flex flex-wrap items-center gap-1">
                  {usedTags
                    .filter(
                      (ut) =>
                        !draftTags.some(
                          (dt) => dt.toLowerCase() === ut.toLowerCase(),
                        ),
                    )
                    .slice(0, 8)
                    .map((ut) => (
                      <button
                        key={ut}
                        type="button"
                        onClick={() => toggleDraftTag(ut)}
                        className="chip !h-[22px] !text-[11px]"
                      >
                        + #{ut}
                      </button>
                    ))}
                </div>
              )}
            </div>

            {/* Prompt body */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label
                  className="text-[11.5px] font-medium"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Prompt 正文
                </label>
                <span
                  className="text-[11px]"
                  style={{ color: "var(--text-muted)" }}
                >
                  用{" "}
                  <code
                    className="px-1 py-0.5 rounded font-mono text-[10.5px]"
                    style={{ background: "var(--bg-subtle)" }}
                  >
                    {"{{变量名}}"}
                  </code>{" "}
                  或{" "}
                  <code
                    className="px-1 py-0.5 rounded font-mono text-[10.5px]"
                    style={{ background: "var(--bg-subtle)" }}
                  >
                    {"{{变量名:默认值}}"}
                  </code>{" "}
                  标记可替换变量
                </span>
              </div>
              <textarea
                value={draftContent}
                onChange={(e) => setDraftContent(e.target.value)}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    (e.metaKey || e.ctrlKey) &&
                    !e.nativeEvent.isComposing
                  ) {
                    e.preventDefault();
                    void handleSaveEditor();
                  }
                }}
                rows={11}
                placeholder="粘贴或编写 Prompt 正文…&#10;&#10;例如：&#10;你是一位资深架构师，请从扩展性、容错和运维成本三个维度评审以下方案：&#10;{{方案描述}}"
                className="field !h-auto !py-2.5 !text-[13px] leading-[1.65] resize-y min-h-[220px]"
              />

              {draftVars.length > 0 && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span
                    className="inline-flex items-center gap-1 font-medium"
                    style={{ color: "var(--accent-ink)" }}
                  >
                    <Braces className="w-3 h-3" />
                    <span>检测到 {draftVars.length} 个变量：</span>
                  </span>
                  {draftVars.map((v) => (
                    <span
                      key={v.name}
                      className="px-1.5 py-0.5 rounded-md font-mono text-[11px]"
                      style={{
                        background: "var(--accent-soft)",
                        color: "var(--accent-ink)",
                      }}
                    >
                      {v.defaultValue
                        ? `{{${v.name}:${v.defaultValue}}}`
                        : `{{${v.name}}}`}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div
              className="pt-3 border-t flex items-center justify-between gap-2"
              style={{ borderColor: "var(--border-hairline)" }}
            >
              <span
                className="inline-flex items-center gap-1.5 text-[11px]"
                style={{ color: "var(--text-muted)" }}
              >
                <kbd className="kbd">⌘↵</kbd>
                <span>保存</span>
                <kbd className="kbd ml-1">Esc</kbd>
                <span>取消</span>
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={cancelEditor}
                  className="btn"
                >
                  取消
                </button>
                <button
                  type="button"
                  disabled={!draftContent.trim() || saving}
                  onClick={() => void handleSaveEditor()}
                  className="btn btn-primary"
                >
                  保存 Prompt
                </button>
              </div>
            </div>
          </div>
        ) : selectedPrompt ? (
          <div className="max-w-3xl mx-auto space-y-4 pb-6 animate-fade-slide">
            {/* Prompt detail header */}
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0 space-y-1.5">
                <h1
                  className="font-display text-[21px] font-semibold leading-snug break-words"
                  style={{ color: "var(--text-primary)" }}
                >
                  {selectedPrompt.title}
                </h1>
                {selectedPrompt.description && (
                  <p
                    className="text-[13px] leading-relaxed"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    {selectedPrompt.description}
                  </p>
                )}

                <div
                  className="pt-0.5 flex flex-wrap items-center gap-2 text-[11.5px] tabular-nums"
                  style={{ color: "var(--text-muted)" }}
                >
                  {selectedPrompt.tags.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() =>
                        setTagFilter((curr) =>
                          curr?.toLowerCase() === tag.toLowerCase()
                            ? null
                            : tag,
                        )
                      }
                      className="chip"
                    >
                      #{tag}
                    </button>
                  ))}
                  {selectedPrompt.sourceUrl && (
                    <button
                      type="button"
                      onClick={() => onOpenLink(selectedPrompt.sourceUrl!)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                      style={{
                        background: "var(--bg-subtle)",
                        color: "var(--accent-ink)",
                      }}
                      title={`打开来源：${selectedPrompt.sourceUrl}`}
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span className="max-w-[200px] truncate">
                        {displayURL(selectedPrompt.sourceUrl)}
                      </span>
                    </button>
                  )}
                  <span>已用 {selectedPrompt.useCount ?? 0} 次</span>
                  <span>· 更新于 {formatNoteTime(selectedPrompt.updatedAt)}</span>
                </div>
              </div>

              {/* Quiet secondary actions */}
              <div className="shrink-0 flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => void onTogglePin(selectedPrompt.id)}
                  className="btn btn-sm btn-icon"
                  style={{
                    color: selectedPrompt.pinned
                      ? "var(--pin-ink)"
                      : "var(--text-muted)",
                  }}
                  title={selectedPrompt.pinned ? "取消置顶" : "置顶"}
                  aria-label={selectedPrompt.pinned ? "取消置顶" : "置顶"}
                >
                  <Pin className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => openEdit(selectedPrompt)}
                  className="btn btn-sm"
                  title="编辑 Prompt"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>编辑</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeletePrompt(selectedPrompt.id)}
                  className={`btn btn-sm ${
                    confirmDeleteId === selectedPrompt.id
                      ? "btn-danger-solid"
                      : "btn-icon btn-danger"
                  }`}
                  title={
                    confirmDeleteId === selectedPrompt.id
                      ? "再次点击确认删除"
                      : "删除 Prompt"
                  }
                  aria-label="删除 Prompt"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {confirmDeleteId === selectedPrompt.id && (
                    <span>确认删除</span>
                  )}
                </button>
              </div>
            </div>

            {/* Interactive {{variable}} fill panel */}
            {selectedVars.length > 0 && (
              <section className="surface-card rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Braces
                      className="w-3.5 h-3.5"
                      style={{ color: "var(--accent-ink)" }}
                    />
                    <span
                      className="text-[12.5px] font-semibold"
                      style={{ color: "var(--text-primary)" }}
                    >
                      变量填充
                    </span>
                    <span
                      className="text-[11px] tabular-nums"
                      style={{ color: "var(--text-muted)" }}
                    >
                      填入后下方实时替换，点复制即可带走成品
                    </span>
                  </div>
                  {filledCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setVarValues({})}
                      className="btn btn-xs"
                      title="清空已填变量"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>清空</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {selectedVars.map((v, idx) => {
                    const spanFull =
                      selectedVars.length % 2 === 1 &&
                      idx === selectedVars.length - 1;
                    return (
                      <div
                        key={v.name}
                        className={`space-y-1 ${spanFull ? "md:col-span-2" : ""}`}
                      >
                        <label
                          className="flex items-center justify-between text-[11.5px] font-medium"
                          style={{ color: "var(--text-secondary)" }}
                        >
                          <span className="font-mono">{v.name}</span>
                          {v.defaultValue && (
                            <span
                              className="text-[10.5px] truncate max-w-[140px]"
                              style={{ color: "var(--text-muted)" }}
                            >
                              默认：{v.defaultValue}
                            </span>
                          )}
                        </label>
                        <textarea
                          rows={1}
                          value={varValues[v.name] ?? ""}
                          onChange={(e) =>
                            setVarValues((prev) => ({
                              ...prev,
                              [v.name]: e.target.value,
                            }))
                          }
                          placeholder={
                            v.defaultValue || `输入 ${v.name} 的内容…`
                          }
                          className="field !h-auto !min-h-[32px] !py-1.5 !text-[12.5px] leading-snug resize-y"
                        />
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Prompt content surface + hero Copy action */}
            <section className="surface-card rounded-2xl overflow-hidden">
              <div
                className="px-4 py-2.5 border-b flex items-center justify-between gap-2"
                style={{
                  borderColor: "var(--border-hairline)",
                  background: "var(--bg-sidebar)",
                }}
              >
                <div
                  className="flex items-center gap-2 text-[11.5px] tabular-nums"
                  style={{ color: "var(--text-muted)" }}
                >
                  <Sparkles
                    className="w-3.5 h-3.5"
                    style={{ color: "var(--accent-ink)" }}
                  />
                  <span
                    className="font-medium"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Prompt 正文
                  </span>
                  <span>{renderedText.length} 字</span>
                  {selectedVars.length > 0 && filledCount > 0 && (
                    <span
                      className="px-1.5 py-0.5 rounded-full text-[10.5px] font-medium"
                      style={{
                        background: "var(--accent-soft)",
                        color: "var(--accent-ink)",
                      }}
                    >
                      已代入 {filledCount}/{selectedVars.length}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  {selectedVars.length > 0 && filledCount > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyPrompt(
                          selectedPrompt,
                          selectedPrompt.content,
                          true,
                        )
                      }
                      className="btn btn-sm btn-secondary"
                      title="复制未替换变量的原始模板"
                    >
                      {copiedRaw ? (
                        <Check
                          className="w-3.5 h-3.5"
                          style={{ color: "var(--success-ink)" }}
                        />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedRaw ? "已复制模板" : "复制模板"}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyPrompt(selectedPrompt, renderedText)
                    }
                    className="btn btn-sm btn-primary"
                  >
                    {copiedId === selectedPrompt.id ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>已复制</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>
                          {filledCount > 0 ? "复制成品" : "复制 Prompt"}
                        </span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div
                className="p-5 text-[13.5px] leading-[1.74] whitespace-pre-wrap break-words select-text"
                style={{ color: "var(--text-primary)" }}
              >
                {tokens.map((tok, idx) =>
                  tok.kind === "text" ? (
                    <span key={idx}>{tok.text}</span>
                  ) : (
                    <span
                      key={idx}
                      className="px-1.5 py-0.5 mx-0.5 rounded-md font-medium"
                      style={{
                        background: tok.filled
                          ? "var(--accent-soft)"
                          : "var(--bg-subtle)",
                        color: tok.filled
                          ? "var(--accent-ink)"
                          : "var(--text-secondary)",
                        boxShadow:
                          "inset 0 0 0 1px color-mix(in srgb, var(--accent-ink) 22%, transparent)",
                      }}
                      title={`变量：${tok.name}`}
                    >
                      {tok.display}
                    </span>
                  ),
                )}
              </div>
            </section>
          </div>
        ) : (
          <div
            className="h-full flex flex-col items-center justify-center text-center px-6 text-xs leading-relaxed"
            style={{ color: "var(--text-muted)" }}
          >
            <div
              className="w-12 h-12 rounded-2xl flex items-center justify-center mb-3.5"
              style={{ background: "var(--bg-subtle)" }}
            >
              <Terminal
                className="w-5 h-5"
                style={{ color: "var(--accent-ink)" }}
              />
            </div>
            <div
              className="text-[14px] font-semibold"
              style={{ color: "var(--text-primary)" }}
            >
              维护你的高质量 Prompt 资产库
            </div>
            <p className="mt-1.5 max-w-sm">
              收藏在 X、文档或实战中打磨出的优质 Prompt，支持{" "}
              <code
                className="px-1 py-0.5 rounded font-mono text-[11px]"
                style={{ background: "var(--bg-subtle)" }}
              >
                {"{{变量}}"}
              </code>{" "}
              动态填充、按使用频率排序与一键复制。
            </p>
            <button
              type="button"
              onClick={openCreate}
              className="btn btn-primary mt-4"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>新建第一条 Prompt</span>
            </button>
          </div>
        )}
      </main>
    </div>
  );
}
