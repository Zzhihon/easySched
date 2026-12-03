interface ToggleSwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  className?: string;
}

/** The on/off switch shared by every settings row and reminder rule. */
export function ToggleSwitch({
  checked,
  onChange,
  label,
  className = "",
}: ToggleSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`shrink-0 relative w-9 h-5 rounded-full cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[var(--accent-ink)] focus-visible:outline-offset-2 ${className}`}
      style={{
        background: checked ? "var(--accent-solid)" : "var(--border-strong)",
        boxShadow: "inset 0 1px 2px rgba(0, 0, 0, 0.14)",
      }}
    >
      <span
        className="absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform duration-150"
        style={{
          transform: checked ? "translateX(16px)" : "translateX(0px)",
          boxShadow: "0 1px 2px rgba(0, 0, 0, 0.22)",
        }}
      />
    </button>
  );
}
