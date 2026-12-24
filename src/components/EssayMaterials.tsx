import { useState } from "react";
import {
  Check,
  CornerDownLeft,
  Pencil,
  SendHorizontal,
  Trash2,
  X,
} from "lucide-react";
import type { EssayMaterial } from "../mygo";
import { formatNoteTime } from "../lib/dates";

interface EssayMaterialsProps {
  materials: EssayMaterial[];
  onAdd: (content: string) => Promise<boolean>;
  onUpdate: (id: string, content: string) => Promise<boolean>;
  onInsert: (material: EssayMaterial) => void;
  onSetUsed: (id: string, used: boolean) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}

/** Loose ideas waiting beside an essay. Those already in the text sink to the bottom. */
export function EssayMaterials({
  materials,
  onAdd,
  onUpdate,
  onInsert,
  onSetUsed,
  onDelete,
  onClose,
}: EssayMaterialsProps) {
  const [text, setText] = useState("");
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const waiting = materials.filter((m) => !m.used);
  const ordered = [...waiting, ...materials.filter((m) => m.used)];

  const submit = async () => {
    const content = text.trim();
    if (!content || adding) return;
    setAdding(true);
    try {
      if (await onAdd(content)) setText("");
    } finally {
      setAdding(false);
    }
  };

  const startEdit = (m: EssayMaterial) => {
    setEditingId(m.id);
    setEditText(m.content);
  };

  const saveEdit = async (m: EssayMaterial) => {
    const content = editText.trim();
    if (!content || savingEdit) return;
    if (content === m.content) {
      setEditingId(null);
      return;
    }
    setSavingEdit(true);
    try {
      if (await onUpdate(m.id, content)) {
        setEditingId(null);
      }
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <aside
      className="w-[280px] shrink-0 h-full flex flex-col border-l max-lg:absolute max-lg:inset-y-0 max-lg:right-0 max-lg:z-20 max-lg:shadow-[var(--shadow-float)]"
      style={{
        borderColor: "var(--border-hairline)",
        background: "var(--bg-sidebar)",
      }}
      aria-label="素材"
    >
      <div className="pl-4 pr-2.5 pt-3 pb-2.5 flex items-center gap-2">
        <h2
          className="text-[14px] font-semibold"
          style={{ color: "var(--text-primary)" }}
        >
          素材
        </h2>
        {waiting.length > 0 && (
          <span className="count-badge" title={`${waiting.length} 条还没用上`}>
            {waiting.length}
          </span>
        )}
        <button
          type="button"
          onClick={onClose}
          className="btn btn-xs btn-icon ml-auto"
          title="收起素材栏"
          aria-label="收起素材栏"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="px-3 pb-3">
        <div className="surface-card rounded-xl px-3 pt-2 pb-2 focus-within:border-[var(--accent-ink)] focus-within:ring-2 focus-within:ring-[var(--accent-soft)]">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                (e.metaKey || e.ctrlKey) &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                void submit();
              }
            }}
            rows={2}
            placeholder="想到一点先放这里…（Enter 换行，⌘↵ 保存）"
            aria-label="添加素材"
            className="w-full text-[13px] leading-relaxed bg-transparent outline-none resize-none placeholder:text-[var(--text-muted)]"
            style={{ color: "var(--text-primary)" }}
          />
          <div
            className="mt-1.5 pt-1.5 border-t flex items-center justify-end gap-1.5"
            style={{ borderColor: "var(--border-hairline)" }}
          >
            <kbd className="kbd" title="快捷键保存">
              ⌘↵
            </kbd>
            <button
              type="button"
              onClick={() => void submit()}
              disabled={!text.trim() || adding}
              className="btn btn-xs btn-primary"
            >
              <SendHorizontal className="w-3 h-3" />
              <span>存入</span>
            </button>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-3 pb-4 space-y-2">
        {ordered.length === 0 && (
          <p
            className="text-center py-8 px-3 text-xs leading-relaxed"
            style={{ color: "var(--text-muted)" }}
          >
            平时冒出的灵感会攒在这里。在任何界面呼出速记框，选「随笔」也能存进来。
          </p>
        )}
        {ordered.map((m) => {
          const isEditing = editingId === m.id;
          return (
            <article
              key={m.id}
              className="surface-card reveal-host rounded-xl px-3 pt-2.5 pb-1.5"
            >
              {isEditing ? (
                <div className="space-y-2 pb-1">
                  <textarea
                    value={editText}
                    onChange={(e) => setEditText(e.target.value)}
                    onKeyDown={(e) => {
                      if (
                        e.key === "Enter" &&
                        (e.metaKey || e.ctrlKey) &&
                        !e.nativeEvent.isComposing
                      ) {
                        e.preventDefault();
                        void saveEdit(m);
                      } else if (e.key === "Escape") {
                        e.preventDefault();
                        e.stopPropagation();
                        setEditingId(null);
                      }
                    }}
                    rows={3}
                    autoFocus
                    aria-label="编辑素材"
                    className="field !h-auto !py-1.5 !text-[13px] leading-relaxed resize-none"
                  />
                  <div className="flex items-center justify-end gap-1.5">
                    <kbd className="kbd mr-auto" title="快捷键保存">
                      ⌘↵
                    </kbd>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="btn btn-xs"
                    >
                      取消
                    </button>
                    <button
                      type="button"
                      onClick={() => void saveEdit(m)}
                      disabled={!editText.trim() || savingEdit}
                      className="btn btn-xs btn-primary"
                    >
                      <Check className="w-3 h-3" />
                      <span>保存</span>
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <p
                    onDoubleClick={() => startEdit(m)}
                    title="双击可编辑"
                    className="text-[13px] leading-[1.58] whitespace-pre-wrap break-words select-text"
                    style={{
                      color: m.used
                        ? "var(--text-muted)"
                        : "var(--text-primary)",
                    }}
                  >
                    {m.content}
                  </p>
                  <div className="mt-1 h-6 flex items-center gap-1">
                    <span
                      className="text-[11px] tabular-nums mr-auto"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {formatNoteTime(m.createdAt)}
                    </span>
                    <button
                      type="button"
                      onClick={() => startEdit(m)}
                      className="btn btn-xs btn-icon reveal-on-hover"
                      title="编辑素材"
                      aria-label="编辑素材"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(m.id)}
                      className="btn btn-xs btn-icon btn-danger reveal-on-hover"
                      title="删除素材"
                      aria-label="删除素材"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                    {m.used ? (
                      <button
                        type="button"
                        onClick={() => onSetUsed(m.id, false)}
                        className="btn btn-xs"
                        style={{ color: "var(--success-ink)" }}
                        title="已写进正文，点击改回未用"
                      >
                        <Check className="w-3 h-3" />
                        <span>已用</span>
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => onSetUsed(m.id, true)}
                          className="btn btn-xs btn-icon reveal-on-hover"
                          title="标记为已用（不插入）"
                          aria-label="标记为已用"
                        >
                          <Check className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onInsert(m)}
                          className="btn btn-xs"
                          style={{ color: "var(--accent-ink)" }}
                          title="插入到光标所在段落之后"
                        >
                          <CornerDownLeft className="w-3 h-3" />
                          <span>插入正文</span>
                        </button>
                      </>
                    )}
                  </div>
                </>
              )}
            </article>
          );
        })}
      </div>
    </aside>
  );
}
