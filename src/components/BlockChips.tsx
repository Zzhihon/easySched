import type { ProjectBlock } from "../mygo";
import { getPalette } from "../lib/colors";

interface BlockChipsProps {
  blocks: ProjectBlock[];
  selectedId: string;
  isDark: boolean;
  onSelect: (blockId: string) => void;
}

/** Chips to pick the color block a new task goes into. */
export function BlockChips({
  blocks,
  selectedId,
  isDark,
  onSelect,
}: BlockChipsProps) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {blocks.map((b) => {
        const p = getPalette(b.color);
        const active = selectedId === b.id;
        return (
          <button
            key={b.id}
            type="button"
            aria-pressed={active}
            onClick={() => onSelect(b.id)}
            className="inline-flex items-center gap-1.5 h-6 px-2 rounded-lg border text-[11.5px] font-medium cursor-pointer transition-all hover:bg-[var(--bg-hover)]"
            style={{
              background: active
                ? isDark
                  ? p.accentSoftDark
                  : p.cardBgLight
                : "var(--bg-canvas)",
              borderColor: active ? p.accent : "var(--border-hairline)",
              color: active
                ? isDark
                  ? p.headerInkDark
                  : p.headerInkLight
                : "var(--text-secondary)",
              boxShadow: active ? `0 0 0 1px ${p.accent}33` : "none",
            }}
          >
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ background: p.accent }}
            />
            <span>{b.name}</span>
          </button>
        );
      })}
    </div>
  );
}
