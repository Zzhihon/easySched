import { BellRing, CheckCircle2, X } from "lucide-react";

export interface ToastMessage {
  id: string;
  title: string;
  body?: string;
  kind?: "info" | "reminder";
  tag?: string;
  taskDate?: string;
}

interface ToastBannerProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
  onFocusToast?: (toast: ToastMessage) => void;
}

export function ToastBanner({
  toasts,
  onDismiss,
  onFocusToast,
}: ToastBannerProps) {
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 w-80 pointer-events-none">
      {toasts.map((t) => {
        const isReminder = t.kind === "reminder";
        const clickable = Boolean(t.tag || t.taskDate);
        return (
          <div
            key={t.id}
            onClick={() => {
              if (onFocusToast && clickable) {
                onFocusToast(t);
                onDismiss(t.id);
              }
            }}
            className={`popover-card pointer-events-auto relative overflow-hidden rounded-2xl pl-4 pr-3 py-3 animate-fade-slide flex items-start gap-2.5 ${
              clickable ? "cursor-pointer" : ""
            }`}
            style={{
              borderColor: isReminder
                ? "color-mix(in srgb, var(--accent-ink) 32%, transparent)"
                : undefined,
            }}
          >
            <span
              aria-hidden
              className="absolute left-0 top-0 bottom-0 w-[3px]"
              style={{
                background: isReminder
                  ? "var(--accent-solid)"
                  : "var(--success-ink)",
              }}
            />
            {isReminder ? (
              <BellRing
                className="w-4 h-4 mt-0.5 shrink-0"
                style={{ color: "var(--accent-ink)" }}
              />
            ) : (
              <CheckCircle2
                className="w-4 h-4 mt-0.5 shrink-0"
                style={{ color: "var(--success-ink)" }}
              />
            )}
            <div className="min-w-0 flex-1">
              <div
                className="text-xs font-semibold leading-snug"
                style={{ color: "var(--text-primary)" }}
              >
                {t.title}
              </div>
              {t.body && (
                <p
                  className="mt-1 text-[11.5px] leading-relaxed whitespace-pre-wrap break-words"
                  style={{ color: "var(--text-secondary)" }}
                >
                  {t.body}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDismiss(t.id);
              }}
              className="btn btn-xs btn-icon shrink-0"
              title="关闭"
              aria-label="关闭提示"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
