import { useState } from "react";
import { Check, CornerDownLeft, Trash2, X } from "lucide-react";
import type { EssayMaterial } from "../mygo";
import { formatNoteTime } from "../lib/dates";

interface EssayMaterialsProps {
  materials: EssayMaterial[];
  onAdd: (content: string) => Promise<boolean>;
  onInsert: (material: EssayMaterial) => void;
  onSetUsed: (id: string, used: boolean) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}

/** Loose ideas waiting beside an essay. Those already in the text sink to the bottom. */
export function EssayMaterials({
  materials,
  onAdd,
  onInsert,
  onSetUsed,
  onDelete,
  onClose,
}: EssayMaterialsProps) {
  const [text, setText] = useState("");
  const [adding, setAdding] = useState(false);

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
        <div className="surface-card rounded-xl px-3 py-2 focus-within:border-[var(--accent-ink)] focus-within:ring-2 focus-within:ring-[var(--accent-soft)]">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                void submit();
              }
            }}
            rows={2}
            placeholder="想到一点先放这里，回车保存"
            aria-label="添加素材"
            className="w-full text-[13px] leading-relaxed bg-transparent outline-none resize-none placeholder:text-[var(--text-muted)]"
            style={{ color: "var(--text-primary)" }}
          />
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
        {ordered.map((m) => (
          <article
            key={m.id}
            className="surface-card reveal-host rounded-xl px-3 pt-2.5 pb-1.5"
          >
            <p
              className="text-[13px] leading-[1.58] whitespace-pre-wrap break-words select-text"
              style={{
                color: m.used ? "var(--text-muted)" : "var(--text-primary)",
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
          </article>
        ))}
      </div>
    </aside>
  );
}
