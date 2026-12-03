import { isMyGo } from "mygo-runtime";
import {
  AppService,
  events,
  type WorkspaceSnapshot,
  type SystemStatus,
  type UpdateStatus,
  type ReminderNotification,
} from "../mygo";
import { shiftDateKey, todayKey } from "./dates";

export { AppService, events };

export function inDesktopRuntime(): boolean {
  try {
    return isMyGo();
  } catch {
    return false;
  }
}

export function createBrowserPreviewSnapshot(): WorkspaceSnapshot {
  const today = todayKey();
  const now = new Date().toISOString();
  return {
    version: 1,
    blocks: [
      { id: "blk_1", name: "工作推进", color: "sky", order: 0, createdAt: now },
      {
        id: "blk_2",
        name: "个人与生活",
        color: "sage",
        order: 1,
        createdAt: now,
      },
      {
        id: "blk_3",
        name: "学习与复盘",
        color: "amber",
        order: 2,
        createdAt: now,
      },
    ],
    tasks: [
      {
        id: "tsk_1",
        blockId: "blk_1",
        date: today,
        title: "梳理本周重点议题并确认优先级",
        done: false,
        tags: ["工作", "晨间"],
        order: 0,
        createdAt: now,
      },
      {
        id: "tsk_2",
        blockId: "blk_1",
        date: today,
        title: "整理进度同步与待办清单",
        done: false,
        tags: ["日报"],
        reminderTime: "17:30",
        order: 1,
        createdAt: now,
      },
      {
        id: "tsk_3",
        blockId: "blk_2",
        date: today,
        title: "傍晚散步或拉伸 20 分钟",
        done: true,
        tags: ["健康"],
        order: 0,
        createdAt: now,
      },
      {
        id: "tsk_4",
        blockId: "blk_3",
        date: shiftDateKey(today, 2),
        title: "交论文终稿",
        done: false,
        deadline: true,
        tags: [],
        order: 0,
        createdAt: now,
      },
      {
        id: "tsk_5",
        blockId: "blk_1",
        date: shiftDateKey(today, -1),
        title: "提交报销单",
        done: false,
        deadline: true,
        tags: [],
        order: 0,
        createdAt: now,
      },
    ],
    notes: [
      {
        id: "nte_1",
        content:
          "欢迎使用随身记！随时写下灵感，支持 #标签 自动归类并一键转任务。#使用提示",
        tags: ["使用提示"],
        pinned: true,
        createdAt: now,
        updatedAt: now,
      },
    ],
    tagReminders: [
      {
        id: "rem_1",
        tag: "日报",
        time: "17:30",
        repeat: "weekdays",
        onlyWhenOpen: false,
        message: "工作日下班前花 3 分钟梳理一下今天的产出",
        enabled: true,
        createdAt: now,
      },
    ],
    dayMarks: [
      { id: "dmk_1", date: shiftDateKey(today, 1), title: "发版日", color: "rose", createdAt: now },
      { id: "dmk_2", date: today, title: "妈妈生日", color: "amber", yearly: true, createdAt: now },
    ],
    inspirations: [
      {
        id: "isp_1",
        url: "https://github.com/egoist/mygo",
        kind: "github",
        note: "想用它把周报小工具做成桌面应用 #工具",
        tags: ["工具"],
        pinned: true,
        preview: {
          state: "ready",
          siteName: "GitHub",
          title: "egoist/mygo",
          description: "Develop desktop apps with native UI or web frontend in Go",
          authorName: "egoist",
          authorHandle: "egoist",
          avatarUrl: "https://avatars.githubusercontent.com/u/8784712?s=96&v=4",
          imageUrl: "https://opengraph.githubassets.com/1/egoist/mygo",
          language: "Go",
          topics: ["desktop", "webview"],
          stars: 7463,
          forks: 492,
          fetchedAt: now,
        },
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "isp_2",
        url: "https://x.com/i/status/20",
        kind: "x",
        tags: [],
        tried: true,
        preview: {
          state: "ready",
          siteName: "X",
          description: "just setting up my twttr",
          authorName: "jack",
          authorHandle: "jack",
          likes: 327625,
          replies: 19262,
          publishedAt: "2006-03-21T20:50:14.000Z",
          fetchedAt: now,
        },
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "isp_3",
        url: "https://example.com/slow-page",
        kind: "link",
        tags: [],
        preview: { state: "pending" },
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "isp_4",
        url: "https://example.com/offline",
        kind: "link",
        tags: [],
        preview: { state: "failed", error: "网络请求失败" },
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "isp_5",
        kind: "text",
        note: "用墨水屏做一个只显示今日任务的桌面摆件 #硬件",
        tags: ["硬件"],
        preview: { state: "ready" },
        createdAt: now,
        updatedAt: now,
      },
    ],
    settings: {
      quickShortcut: "Alt+Shift+Space",
      themeMode: "system",
      blockLayout: "grid",
      rolloverMode: "auto",
    },
    knownTags: ["工作", "晨间", "日报", "健康", "使用提示"],
  };
}

export function createBrowserPreviewStatus(): SystemStatus {
  return {
    dataPath: "~/Library/Application Support/SchedNautix/data.json",
    notificationsSupported: false,
    quickShortcut: "Alt+Shift+Space",
    shortcutActive: false,
    shortcutError:
      "当前在浏览器预览模式，请通过桌面客户端运行以启用系统通知与全局快捷键",
  };
}

export function createBrowserPreviewUpdateStatus(): UpdateStatus {
  return {
    currentVersion: "0.0.0-preview",
    canUpdate: false,
    automaticChecks: false,
  };
}

export function notifyLabel(n: ReminderNotification): string {
  if (n.osNotified) return "已发送系统通知";
  if (n.osNotifyErr) return n.osNotifyErr;
  return "应用内提醒";
}
