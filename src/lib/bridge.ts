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

const SAMPLE_ARCH_SVG =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360">
      <rect width="640" height="360" rx="14" fill="#faf9f5"/>
      <rect x="24" y="24" width="592" height="60" rx="10" fill="#e5eef8" stroke="#6489b5" stroke-width="1.5"/>
      <text x="320" y="59" text-anchor="middle" font-family="-apple-system,sans-serif" font-size="16" font-weight="600" fill="#344e6e">API Gateway / Edge Router (Rate Limit · Auth · Trace)</text>
      <rect x="24" y="128" width="176" height="92" rx="10" fill="#e3f0e9" stroke="#60997e" stroke-width="1.5"/>
      <text x="112" y="166" text-anchor="middle" font-family="-apple-system,sans-serif" font-size="14" font-weight="600" fill="#2f5644">Control Plane</text>
      <text x="112" y="190" text-anchor="middle" font-family="-apple-system,sans-serif" font-size="11.5" fill="#54504a">Policy · Quota · Routing</text>
      <rect x="232" y="128" width="176" height="92" rx="10" fill="#f7ebd6" stroke="#c2924e" stroke-width="1.5"/>
      <text x="320" y="166" text-anchor="middle" font-family="-apple-system,sans-serif" font-size="14" font-weight="600" fill="#6e5025">Execution Worker</text>
      <text x="320" y="190" text-anchor="middle" font-family="-apple-system,sans-serif" font-size="11.5" fill="#54504a">Queue · Retry · Circuit</text>
      <rect x="440" y="128" width="176" height="92" rx="10" fill="#ece7f7" stroke="#8a79b5" stroke-width="1.5"/>
      <text x="528" y="166" text-anchor="middle" font-family="-apple-system,sans-serif" font-size="14" font-weight="600" fill="#4d406e">Observability</text>
      <text x="528" y="190" text-anchor="middle" font-family="-apple-system,sans-serif" font-size="11.5" fill="#54504a">Metrics · Logs · Traces</text>
      <rect x="24" y="264" width="280" height="72" rx="10" fill="#f2ebdd" stroke="#af9878" stroke-width="1.5"/>
      <text x="164" y="305" text-anchor="middle" font-family="-apple-system,sans-serif" font-size="13.5" font-weight="600" fill="#594c3a">PostgreSQL (Primary + Standby)</text>
      <rect x="336" y="264" width="280" height="72" rx="10" fill="#f6e5ea" stroke="#c27a8a" stroke-width="1.5"/>
      <text x="476" y="305" text-anchor="middle" font-family="-apple-system,sans-serif" font-size="13.5" font-weight="600" fill="#733f4d">Cache &amp; Event Bus (Redis / Stream)</text>
      <path d="M112 84 V128 M320 84 V128 M528 84 V128 M112 220 V264 M320 220 L210 264 M320 220 L430 264" stroke="#888278" stroke-width="1.5" fill="none" stroke-dasharray="4 3"/>
    </svg>`,
  );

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
        id: "isp_arch_1",
        url: "https://architecturenotes.co/gateway-control-plane",
        kind: "image",
        note: "高可用网关控制面与执行面解耦分层图，限流/重试/可观测边界非常清晰 #架构 #网关",
        tags: ["架构", "网关"],
        pinned: true,
        preview: {
          state: "ready",
          siteName: "图解",
          title: "gateway-control-plane-architecture",
          imageUrl: SAMPLE_ARCH_SVG,
        },
        createdAt: now,
        updatedAt: now,
      },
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
    prompts: [
      {
        id: "prm_1",
        title: "系统架构设计深度评审",
        description: "评审后端方案或重构提案时使用，聚焦边界、容错、可观测与演进成本",
        sourceUrl: "https://x.com/i/status/architecture-review",
        content:
          "你是一位拥有 15 年分布式系统经验的首席架构师。请从以下 4 个维度深度评审【{{系统名称}}】的设计方案：\n\n1. 关键链路单点与降级策略（重点关注 {{核心瓶颈:高并发写放大}}）\n2. 数据一致性边界与幂等设计\n3. 线上可观测性与故障 5 分钟定位能力\n4. 过度设计识别：哪些模块本期应该做减法\n\n待评审方案：\n{{方案正文}}",
        tags: ["架构", "评审", "Claude"],
        pinned: true,
        useCount: 14,
        lastUsedAt: now,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "prm_2",
        title: "Go 并发与边界条件 Code Review",
        description: "合并核心 Go PR 前排查锁竞争、goroutine 泄漏与错误处理",
        content:
          "请以资深 Go 工程师视角评审下面这段代码，只指出真正会导致线上 Bug、数据竞争、资源泄漏或接口破坏的问题，不要挑格式小毛病。\n\n关注范围：{{重点关注:锁粒度、context 取消与错误传播}}\n\n```go\n{{代码片段}}\n```",
        tags: ["Go", "代码评审"],
        useCount: 8,
        lastUsedAt: now,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "prm_3",
        title: "复杂技术文档提炼一页决策简报",
        description: "把长 RFC / 事故复盘压缩为结论先行的决策摘要",
        content:
          "请将以下技术文档提炼成一份不超过 400 字的一页决策简报，按以下结构输出：\n- 核心结论（1 句话）\n- 关键取舍对比（最多 3 点）\n- 风险与回滚兜底\n- 需要拍板的事项\n\n原文：\n{{文档内容}}",
        tags: ["写作", "效率"],
        useCount: 3,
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
