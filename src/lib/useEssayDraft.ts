import { useCallback, useEffect, useRef, useState } from "react";
import type { Essay, UpdateEssayInput, UpdateEssayResult } from "../mygo";

export interface EssayDraft {
  title: string;
  content: string;
  tags: string[];
}

export type SaveState = "saved" | "saving" | "error";

/** While typing, text reaches the disk at least this often. */
const SAVE_INTERVAL_MS = 800;
const RETRY_MS = 4000;

function draftOf(e: Essay): EssayDraft {
  return { title: e.title, content: e.content, tags: e.tags };
}

function sameDraft(a: EssayDraft, b: EssayDraft): boolean {
  return (
    a.title === b.title &&
    a.content === b.content &&
    a.tags.join("\n") === b.tags.join("\n")
  );
}

/**
 * The editable copy of one essay, saved automatically: every SAVE_INTERVAL_MS
 * while typing, when the window loses focus, and when the editor closes.
 *
 * The CLI or an AI may change the same essay. With nothing unsaved here their
 * version is adopted; otherwise the text being typed wins and `onConflict` keeps
 * the other version as a separate essay, so neither is lost.
 *
 * Use one instance per essay (key the component by essay id).
 */
export function useEssayDraft(
  essay: Essay,
  onSave: (input: UpdateEssayInput) => Promise<UpdateEssayResult>,
  onConflict: (theirs: Essay) => Promise<void>,
  onCloseUnsaved: (draft: EssayDraft) => void,
) {
  const [draft, setDraft] = useState(() => draftOf(essay));
  const [saveState, setSaveState] = useState<SaveState>("saved");

  const latest = useRef(draft);
  const base = useRef({ revision: essay.revision, draft });
  const saving = useRef(false);
  const mounted = useRef(true);
  const discarded = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const callbacks = useRef({ onSave, onConflict, onCloseUnsaved });
  callbacks.current = { onSave, onConflict, onCloseUnsaved };

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    // A save in progress looks for newer text when it finishes.
    if (saving.current || discarded.current) return;
    if (sameDraft(latest.current, base.current.draft)) {
      setSaveState("saved");
      return;
    }
    saving.current = true;
    let failed = false;
    try {
      const sent = latest.current;
      const { essay: stored, conflict } = await callbacks.current.onSave({
        id: essay.id,
        ...sent,
        baseRevision: base.current.revision,
      });
      if (conflict) {
        await callbacks.current.onConflict(stored);
        base.current = { revision: stored.revision, draft: draftOf(stored) };
      } else {
        base.current = { revision: stored.revision, draft: sent };
      }
    } catch (err) {
      console.error("save essay failed:", err);
      failed = true;
    } finally {
      saving.current = false;
    }

    if (discarded.current) return;
    if (failed) {
      if (mounted.current) {
        setSaveState("error");
        timer.current = window.setTimeout(() => void flush(), RETRY_MS);
      } else {
        callbacks.current.onCloseUnsaved(latest.current);
      }
    } else if (sameDraft(latest.current, base.current.draft)) {
      setSaveState("saved");
    } else if (mounted.current) {
      timer.current ??= window.setTimeout(() => void flush(), SAVE_INTERVAL_MS);
    } else {
      void flush();
    }
  }, [essay.id]);

  const edit = useCallback(
    (patch: Partial<EssayDraft>) => {
      latest.current = { ...latest.current, ...patch };
      setDraft(latest.current);
      setSaveState((s) => (s === "error" ? s : "saving"));
      timer.current ??= window.setTimeout(() => void flush(), SAVE_INTERVAL_MS);
    },
    [flush],
  );

  /** Stops saving: the essay is about to be deleted. */
  const discard = useCallback(() => {
    discarded.current = true;
    window.clearTimeout(timer.current);
  }, []);

  // Adopt changes made elsewhere. Snapshots can lag behind our own saves, so
  // only a newer revision counts.
  useEffect(() => {
    if (
      saving.current ||
      essay.revision <= base.current.revision ||
      !sameDraft(latest.current, base.current.draft)
    ) {
      return;
    }
    latest.current = draftOf(essay);
    base.current = { revision: essay.revision, draft: latest.current };
    setDraft(latest.current);
  }, [essay, saveState]);

  useEffect(() => {
    mounted.current = true;
    const onLeave = () => void flush();
    window.addEventListener("blur", onLeave);
    window.addEventListener("pagehide", onLeave);
    return () => {
      mounted.current = false;
      window.removeEventListener("blur", onLeave);
      window.removeEventListener("pagehide", onLeave);
      void flush();
    };
  }, [flush]);

  return { draft, edit, saveState, flush, discard };
}
