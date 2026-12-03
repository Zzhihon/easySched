import { useEffect, useState } from "react";
import { X } from "lucide-react";
import type { ProjectBlock } from "../mygo";
import { BlockChips } from "./BlockChips";

interface DeleteBlockDialogProps {
  block: ProjectBlock | null;
  otherBlocks: ProjectBlock[];
  taskCount: number;
  isDark: boolean;
  onClose: () => void;
  onConfirm: (blockId: string, moveToBlockId: string) => Promise<void>;
}

export function DeleteBlockDialog({
  block,
  otherBlocks,
  taskCount,
  isDark,
  onClose,
  onConfirm,
}: DeleteBlockDialogProps) {
  const [mode, setMode] = useState<"move" | "delete">("move");
  const [moveTargetId, setMoveTargetId] = useState("");
  const [working, setWorking] = useState(false);

  useEffect(() => {
    if (block) {
      setMode("move");
      setMoveTargetId(otherBlocks[0]?.id ?? "");
    }
  }, [block, otherBlocks]);

  useEffect(() => {
    if (!block) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [block, onClose]);

  if (!block) return null;

  const handleConfirm = async () => {
    setWorking(true);
    try {
      await onConfirm(
        block.id,
        taskCount > 0 && mode === "move" ? moveTargetId : "",
      );
      onClose();
    } finally {
      setWorking(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card w-full max-w-[420px] p-5 animate-modal space-y-4"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={`删除色块「${block.name}」`}
      >
        <div className="flex items-center justify-between gap-2">
          <h3
            className="text-[15px] font-semibold tracking-[-0.01em] truncate"
            style={{ color: "var(--text-primary)" }}
          >
            删除色块「{block.name}」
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

        {taskCount > 0 ? (
          <div className="space-y-3">
            <p
              className="text-[12.5px] leading-relaxed"
              style={{ color: "var(--text-secondary)" }}
            >
              该分区共有{" "}
              <span
                className="font-semibold tabular-nums"
                style={{ color: "var(--text-primary)" }}
              >
                {taskCount}
              </span>{" "}
              条任务，请选择处理方式：
            </p>

            <div className="settings-group">
              <div
                role="button"
                tabIndex={0}
                onClick={() => setMode("move")}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setMode("move");
                  }
                }}
                className="p-3 cursor-pointer transition-colors hover:bg-[var(--bg-hover)] space-y-2.5"
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className="w-4 h-4 rounded-full border-[1.5px] flex items-center justify-center shrink-0"
                    style={{
                      borderColor:
                        mode === "move"
                          ? "var(--accent-ink)"
                          : "var(--border-strong)",
                    }}
                  >
                    {mode === "move" && (
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ background: "var(--accent-ink)" }}
                      />
                    )}
                  </span>
                  <span
                    className="text-[13px] font-medium"
                    style={{ color: "var(--text-primary)" }}
                  >
                    将任务转移到其他分区
                  </span>
                </div>

                {mode === "move" && (
                  <div
                    className="pl-6"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <BlockChips
                      blocks={otherBlocks}
                      selectedId={moveTargetId}
                      isDark={isDark}
                      onSelect={setMoveTargetId}
                    />
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setMode("delete")}
                className="w-full p-3 flex items-center gap-2.5 text-left cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
              >
                <span
                  className="w-4 h-4 rounded-full border-[1.5px] flex items-center justify-center shrink-0"
                  style={{
                    borderColor:
                      mode === "delete"
                        ? "var(--danger-ink)"
                        : "var(--border-strong)",
                  }}
                >
                  {mode === "delete" && (
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ background: "var(--danger-ink)" }}
                    />
                  )}
                </span>
                <span
                  className="text-[13px] font-medium"
                  style={{ color: "var(--danger-ink)" }}
                >
                  连同这 {taskCount} 条任务一并删除
                </span>
              </button>
            </div>
          </div>
        ) : (
          <p
            className="text-[13px] leading-relaxed"
            style={{ color: "var(--text-secondary)" }}
          >
            该色块下暂无任务，确定删除吗？
          </p>
        )}

        <div
          className="flex items-center justify-end gap-1.5 pt-2 border-t"
          style={{ borderColor: "var(--border-hairline)" }}
        >
          <button type="button" onClick={onClose} className="btn">
            取消
          </button>
          <button
            type="button"
            disabled={working || (taskCount > 0 && mode === "move" && !moveTargetId)}
            onClick={() => void handleConfirm()}
            className="btn btn-danger-solid"
          >
            确认删除
          </button>
        </div>
      </div>
    </div>
  );
}
