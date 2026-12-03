import { useEffect, useState } from "react";
import { Check, X } from "lucide-react";
import type { ProjectBlock } from "../mygo";
import { BLOCK_PALETTES, getPalette, type PaletteKey } from "../lib/colors";

interface BlockModalProps {
  open: boolean;
  editingBlock: ProjectBlock | null;
  isDark: boolean;
  onClose: () => void;
  onSubmit: (
    name: string,
    color: PaletteKey,
    editingId?: string,
  ) => Promise<void>;
}

export function BlockModal({
  open,
  editingBlock,
  isDark,
  onClose,
  onSubmit,
}: BlockModalProps) {
  const [name, setName] = useState("");
  const [color, setColor] = useState<PaletteKey>("sky");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingBlock) {
      setName(editingBlock.name);
      setColor((editingBlock.color as PaletteKey) || "sky");
    } else {
      setName("");
      setColor("sky");
    }
  }, [open, editingBlock]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const preview = getPalette(color);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    try {
      await onSubmit(trimmed, color, editingBlock?.id);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card w-full max-w-[464px] p-5 animate-modal"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={editingBlock ? "编辑色块分区" : "新建色块分区"}
      >
        <div className="flex items-center justify-between mb-4">
          <h3
            className="text-[15px] font-semibold tracking-[-0.01em]"
            style={{ color: "var(--text-primary)" }}
          >
            {editingBlock ? "编辑色块分区" : "新建色块分区"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="btn btn-sm btn-icon"
            title="关闭"
            aria-label="关闭"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {/* Live pastel stationery card preview */}
          <div
            className="rounded-2xl border px-4 py-3.5 flex items-center justify-between gap-2.5 transition-colors"
            style={{
              background: isDark ? preview.cardBgDark : preview.cardBgLight,
              borderColor: isDark ? preview.borderDark : preview.borderLight,
              boxShadow:
                "inset 0 1px 0 var(--surface-highlight), var(--shadow-card)",
            }}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{
                  background: preview.accent,
                  boxShadow: `0 0 0 3px ${isDark ? preview.accentSoftDark : preview.accentSoftLight}`,
                }}
              />
              <span
                className="text-[14px] font-semibold truncate"
                style={{
                  color: isDark
                    ? preview.headerInkDark
                    : preview.headerInkLight,
                }}
              >
                {name.trim() || "例如：Q4 产品发布 / 个人读书"}
              </span>
            </div>
            <span
              className="shrink-0 text-[10.5px] font-medium px-1.5 py-0.5 rounded-full"
              style={{
                background: isDark
                  ? preview.accentSoftDark
                  : preview.accentSoftLight,
                color: isDark ? preview.headerInkDark : preview.headerInkLight,
              }}
            >
              {preview.label}
            </span>
          </div>

          <div>
            <label
              className="block text-[12px] font-medium mb-1.5"
              style={{ color: "var(--text-secondary)" }}
            >
              项目 / 议题名称
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
              maxLength={32}
              placeholder="输入项目或议题名称…"
              className="field !h-9 !text-[13.5px]"
            />
          </div>

          <div>
            <label
              className="block text-[12px] font-medium mb-2"
              style={{ color: "var(--text-secondary)" }}
            >
              分区色块
            </label>
            <div className="grid grid-cols-5 gap-1.5">
              {BLOCK_PALETTES.map((p) => {
                const selected = p.key === color;
                return (
                  <button
                    key={p.key}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setColor(p.key)}
                    className="flex items-center justify-center gap-1.5 px-2 py-2 rounded-xl border text-[11.5px] font-medium cursor-pointer transition-all hover:opacity-90"
                    style={{
                      background: isDark ? p.cardBgDark : p.cardBgLight,
                      borderColor: selected
                        ? p.accent
                        : isDark
                          ? p.borderDark
                          : p.borderLight,
                      color: isDark ? p.headerInkDark : p.headerInkLight,
                      boxShadow: selected ? `0 0 0 1px ${p.accent}` : "none",
                    }}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0 flex items-center justify-center"
                      style={{ background: p.accent }}
                    >
                      {selected && (
                        <Check className="w-2 h-2 text-white stroke-[3]" />
                      )}
                    </span>
                    <span className="truncate">{p.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div
            className="flex items-center justify-between pt-3 border-t"
            style={{ borderColor: "var(--border-hairline)" }}
          >
            <span
              className="inline-flex items-center gap-1 text-[11px]"
              style={{ color: "var(--text-muted)" }}
            >
              <kbd className="kbd">Esc</kbd>
              <span>取消</span>
            </span>
            <div className="flex items-center gap-1.5">
              <button type="button" onClick={onClose} className="btn">
                取消
              </button>
              <button
                type="submit"
                disabled={!name.trim() || saving}
                className="btn btn-primary"
              >
                {editingBlock ? "保存修改" : "创建色块"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
