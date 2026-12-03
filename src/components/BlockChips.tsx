import type { ProjectBlock } from "../mygo";
import { getPalette } from "../lib/colors";

interface BlockChipsProps {
  blocks: ProjectBlock[];
  selectedId: string;
  isDark: boolean;
  onSelect: (blockId: string) => void;
}

/** Chips to pick the color block a new task goes into. */
export function BlockChips({ blocks, selectedId, isDark, onSelect }: BlockChipsProps) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {blocks.map((b) => {
        const p = getPalette(b.color);
        const active = selectedId === b.id;
        return (
          <button
            key={b.id}
            type="button"
            onClick={() => onSelect(b.id)}
            className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[11.5px] font-medium transition-all"
            style={{
              background: active
                ? isDark
                  ? p.cardBgDark
                  : p.cardBgLight
                : "var(--bg-canvas)",
              borderColor: active ? p.accent : "var(--border-hairline)",
              color: active
                ? isDark
                  ? p.headerInkDark
                  : p.headerInkLight
                : "var(--text-secondary)",
            }}
          >
            <span className="w-2 h-2 rounded-full" style={{ background: p.accent }} />
            <span>{b.name}</span>
          </button>
        );
      })}
    </div>
  );
}
