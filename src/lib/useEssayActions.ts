import {
  useCallback,
  useMemo,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import type {
  CreateEssayInput,
  Essay,
  QuickNote,
  UpdateEssayInput,
  UpdateEssayResult,
  WorkspaceSnapshot,
} from "../mygo";
import { AppService, inDesktopRuntime } from "./bridge";
import {
  essayTitle,
  isBlankEssay,
  loadCurrentEssayId,
  storeCurrentEssayId,
} from "./essays";

type SetWorkspace = Dispatch<SetStateAction<WorkspaceSnapshot | null>>;
type EssayMethod =
  | "createEssay"
  | "updateEssay"
  | "togglePinEssay"
  | "deleteEssay"
  | "addEssayMaterial"
  | "updateEssayMaterial"
  | "setEssayMaterialUsed"
  | "deleteEssayMaterial"
  | "convertNoteToEssay"
  | "exportEssay";
type EssayBackend = {
  [M in EssayMethod]: (
    ...args: Parameters<(typeof AppService)[M]>
  ) => Promise<Awaited<ReturnType<(typeof AppService)[M]>>>;
};

/** Keeps essays in page memory so the board can be tried in a plain browser. */
function createPreviewBackend(setWorkspace: SetWorkspace): EssayBackend {
  let seq = 0;
  const id = (prefix: string) => `${prefix}_preview_${Date.now()}_${seq++}`;
  const change = (essayId: string, fn: (e: Essay) => Essay) =>
    new Promise<Essay>((resolve, reject) => {
      setWorkspace((prev) => {
        const current = prev?.essays.find((e) => e.id === essayId);
        if (!prev || !current) {
          reject(new Error("未找到对应随笔"));
          return prev;
        }
        const next = fn(current);
        resolve(next);
        return {
          ...prev,
          essays: prev.essays.map((e) => (e.id === essayId ? next : e)),
        };
      });
    });
  const insert = (input: CreateEssayInput, noteId?: string) => {
    const now = new Date().toISOString();
    const essay: Essay = {
      id: id("esy"),
      title: input.title ?? "",
      content: input.content ?? "",
      tags: input.tags ?? [],
      revision: 1,
      materials: [],
      createdAt: now,
      updatedAt: now,
    };
    setWorkspace(
      (prev) =>
        prev && {
          ...prev,
          essays: [essay, ...prev.essays],
          notes: prev.notes.filter((n) => n.id !== noteId),
        },
    );
    return essay;
  };
  return {
    createEssay: async (input) => insert(input),
    updateEssay: async ({ id: essayId, title, content, tags }) => ({
      essay: await change(essayId, (e) => ({
        ...e,
        title,
        content,
        tags,
        revision: e.revision + 1,
        updatedAt: new Date().toISOString(),
      })),
      conflict: false,
    }),
    togglePinEssay: (essayId) =>
      change(essayId, (e) => ({ ...e, pinned: !e.pinned })),
    deleteEssay: async (essayId) => {
      setWorkspace(
        (prev) =>
          prev && {
            ...prev,
            essays: prev.essays.filter((e) => e.id !== essayId),
          },
      );
    },
    addEssayMaterial: ({ essayId, content }) => {
      const createdAt = new Date().toISOString();
      const material = { id: id("mat"), content, createdAt };
      return change(essayId, (e) => ({
        ...e,
        materials: [material, ...e.materials],
        updatedAt: createdAt,
      }));
    },
    updateEssayMaterial: ({ essayId, materialId, content }) =>
      change(essayId, (e) => ({
        ...e,
        materials: e.materials.map((m) =>
          m.id === materialId ? { ...m, content } : m,
        ),
        updatedAt: new Date().toISOString(),
      })),
    setEssayMaterialUsed: (essayId, materialId, used) =>
      change(essayId, (e) => ({
        ...e,
        materials: e.materials.map((m) =>
          m.id === materialId ? { ...m, used } : m,
        ),
      })),
    deleteEssayMaterial: (essayId, materialId) =>
      change(essayId, (e) => ({
        ...e,
        materials: e.materials.filter((m) => m.id !== materialId),
      })),
    convertNoteToEssay: async (noteId) => {
      const note = await new Promise<QuickNote | undefined>((resolve) => {
        setWorkspace((prev) => {
          resolve(prev?.notes.find((n) => n.id === noteId));
          return prev;
        });
      });
      if (!note) throw new Error("未找到对应随手记");
      return insert({ content: note.content, tags: note.tags }, noteId);
    },
    exportEssay: async () => "",
  };
}

export interface EssayActions {
  currentId: string | null;
  select: (id: string) => void;
  /** Opens a blank essay, reusing one that was never written in. */
  startNew: (essays: Essay[]) => Promise<void>;
  save: (input: UpdateEssayInput) => Promise<UpdateEssayResult>;
  keepConflictCopy: (theirs: Essay) => Promise<void>;
  recoverUnsaved: (draft: CreateEssayInput) => void;
  togglePin: (id: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
  addMaterial: (essayId: string, content: string) => Promise<boolean>;
  updateMaterial: (
    essayId: string,
    id: string,
    content: string,
  ) => Promise<boolean>;
  setMaterialUsed: (essayId: string, id: string, used: boolean) => Promise<void>;
  removeMaterial: (essayId: string, id: string) => Promise<void>;
  convertNote: (noteId: string) => Promise<boolean>;
  exportMarkdown: (id: string) => Promise<void>;
}

/** Everything the interface can do to essays, with failures reported as toasts. */
export function useEssayActions(
  setWorkspace: SetWorkspace,
  pushToast: (toast: { title: string; body?: string }, ttlMs?: number) => void,
): EssayActions {
  const [currentId, setCurrentId] = useState<string | null>(loadCurrentEssayId);

  const select = useCallback((id: string) => {
    setCurrentId(id);
    storeCurrentEssayId(id);
  }, []);

  return useMemo(() => {
    const backend: EssayBackend = inDesktopRuntime()
      ? AppService
      : createPreviewBackend(setWorkspace);
    const attempt = async (failure: string, run: () => Promise<unknown>) => {
      try {
        await run();
        return true;
      } catch (err) {
        pushToast({
          title: failure,
          body: err instanceof Error ? err.message : String(err),
        });
        return false;
      }
    };
    const done = async (work: Promise<boolean>) => void (await work);

    return {
      currentId,
      select,
      startNew: (essays) =>
        done(
          attempt("新建随笔失败", async () => {
            const blank = essays.find(isBlankEssay);
            select((blank ?? (await backend.createEssay({}))).id);
          }),
        ),
      save: (input) => backend.updateEssay(input),
      keepConflictCopy: async (theirs) => {
        await backend.createEssay({
          title: `${essayTitle(theirs)}（外部修改版本）`,
          content: theirs.content,
          tags: theirs.tags,
        });
        pushToast(
          {
            title: "这篇随笔同时被其他程序修改过",
            body: "已保留你正在写的内容，另一个版本存成了单独一篇「外部修改版本」。",
          },
          12_000,
        );
      },
      // The editor is gone and its last save failed: usually the essay was deleted elsewhere.
      recoverUnsaved: (draft) =>
        void attempt("随笔最后的改动没能保存", async () => {
          if (!`${draft.title}${draft.content}`.trim()) return;
          await backend.createEssay({
            ...draft,
            title: `${essayTitle({ title: draft.title ?? "", content: draft.content ?? "" })}（恢复的草稿）`,
          });
          pushToast({
            title: "原随笔无法保存",
            body: "最后的内容已另存为「恢复的草稿」。",
          });
        }),
      togglePin: (id) =>
        done(attempt("置顶失败", () => backend.togglePinEssay(id))),
      remove: (id) =>
        done(
          attempt("删除随笔失败", async () => {
            await backend.deleteEssay(id);
            pushToast({ title: "已删除随笔" });
          }),
        ),
      addMaterial: (essayId, content) =>
        attempt("保存素材失败", () =>
          backend.addEssayMaterial({ essayId, content }),
        ),
      updateMaterial: (essayId, id, content) =>
        attempt("更新素材失败", () =>
          backend.updateEssayMaterial({ essayId, materialId: id, content }),
        ),
      setMaterialUsed: (essayId, id, used) =>
        done(
          attempt("更新素材失败", () =>
            backend.setEssayMaterialUsed(essayId, id, used),
          ),
        ),
      removeMaterial: (essayId, id) =>
        done(
          attempt("删除素材失败", () => backend.deleteEssayMaterial(essayId, id)),
        ),
      convertNote: (noteId) =>
        attempt("转为随笔失败", async () => {
          select((await backend.convertNoteToEssay(noteId)).id);
        }),
      exportMarkdown: (id) =>
        done(
          attempt("导出失败", async () => {
            const path = await backend.exportEssay(id);
            if (path) pushToast({ title: "已导出随笔", body: path });
          }),
        ),
    };
  }, [currentId, select, setWorkspace, pushToast]);
}
