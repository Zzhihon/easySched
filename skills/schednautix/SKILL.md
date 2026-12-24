---
name: schednautix
description: >-
  Operate the user's local SchedNautix (随身记 / easySched) desktop companion app via MCP tools or
  the `schednautix` / `easysched` CLI: read and manage today's color-block tasks, calendar DDLs and
  events, quick scratchpad notes (随手记), inspirations and multi-figure architecture diagrams (灵感集与图解),
  reusable {{variable}} prompts (Prompt 库), long-form essays and memos with loose materials (随笔与素材),
  and #tag scheduled reminders. Trigger whenever the user
  mentions 随身记, SchedNautix, easysched, 今日待办/任务, 记到随手记, 存到灵感集/图解/子图, 查/存/渲染 Prompt 库, 写随笔/年度总结/存素材,
  or wants an AI session to sync tasks, notes, diagrams, or prompts with their local desktop app.
---

# SchedNautix (随身记) — CLI & MCP Guide

SchedNautix runs locally on the user's machine (`~/Library/Application Support/SchedNautix/`).
Always operate it through **MCP tools** or the **`schednautix` / `easysched` CLI** — never edit `data.json` directly, because the CLI and MCP server talk to the running desktop app over its local Unix socket (`ipc.sock`) for instant live UI sync, automatic link preview fetching, and reminder scheduling (falling back safely with file locking when the GUI is closed).

## 1. Choose the Interface

1. **If the `schednautix` MCP server is connected in this session**: prefer calling its MCP tools directly (`get_today`, `create_task`, `toggle_task`, `create_note`, `save_inspiration`, `save_diagram`, `add_diagram_sub_images`, `list_prompts`, `get_and_render_prompt`, `save_prompt`, `get_essay`, `add_essay_material`, `save_essay`, etc.).
2. **Otherwise**: invoke the CLI `schednautix` (alias `easysched`) with **`--json`** for structured output.
   - Check connectivity first if unsure: `schednautix status --json`

## 2. Common CLI Workflows (Prefer `--json`)

### Today & Tasks (每日任务 · 色块)
```bash
schednautix today --json
schednautix block list --json
schednautix task list --status open --json
schednautix task add "排查网关限流边界 #架构" --block 工作推进 --tag 网关 --json
schednautix task add "提交架构评审终稿" --block 工作推进 --date 2026-12-15 --ddl --json
schednautix task done <taskId> --json
schednautix task rollover --json
```

### Calendar DDLs & Events (日历与事件)
```bash
schednautix calendar upcoming --days 14 --json
schednautix calendar mark-add --date 2026-12-20 "v1.0 发版日" --color rose --json
schednautix calendar mark-delete <markId> --json
```

### Quick Notes (随手记)
```bash
schednautix note list --query 架构 --json
schednautix note add "把限流与熔断策略拆分成独立配置层 #架构" --json
schednautix note to-task <noteId> --block 工作推进 --json
schednautix note to-essay <noteId> --json   # moves the note into a new essay
```

### Inspirations & Multi-Figure Diagrams (灵感集与架构图解)
```bash
schednautix inspiration list --kind image --json
schednautix inspiration add "https://github.com/egoist/mygo 值得参考 #工具" --json
# Save 1 or more local images as a single diagram card (1st is cover, rest are sub-diagrams):
schednautix inspiration add-image /abs/overview.png /abs/seq.png --caption "整体架构" --caption "请求时序" --note "网关控制面分层 #架构" --json
# Append sub-diagrams to an existing diagram card:
schednautix inspiration add-sub-images <inspirationId> /abs/storage.png --caption "容灾拓扑" --json
# Remove a single sub-diagram (keep the card):
schednautix inspiration delete <inspirationId> --image <imageId> --json
```

### Prompt Library (Prompt 库与 `{{变量}}` 渲染)
```bash
schednautix prompt list --query 架构 --json
schednautix prompt render "架构评审" --var 系统名称=网关 --var 核心瓶颈=写放大 --json
schednautix prompt add --title "Go 并发 Review" --tag Go --tag 评审 --desc "PR 合并前排查" "请重点检查 {{模块名}} 的锁粒度与 goroutine 生命周期" --json
```

### Essays & Materials (随笔与素材)
```bash
schednautix essay list --query 总结 --json
schednautix essay get "2026 年度总结" --json
schednautix essay add-material "2026 年度总结" "搬家那天下了一整天的雨" --json
schednautix essay update-material "2026 年度总结" <materialId> "补充后的素材内容" --json
schednautix essay add --title "读书笔记" --tag 阅读 --file /abs/draft.md --json
schednautix essay update <essayId> --file /abs/revised.md --json   # replaces the whole text
```

### Reminders & Window Summon
```bash
schednautix reminder list --json
schednautix reminder add --tag 日报 --time 17:30 --repeat weekdays --only-open --json
schednautix open --tag 架构
schednautix quick
```

## 3. MCP Server Setup

Run `schednautix mcp-config` to print the standard stdio MCP configuration:

```json
{
  "mcpServers": {
    "schednautix": {
      "command": "schednautix",
      "args": ["mcp"]
    }
  }
}
```

## 4. Operating Rules

- **Resolve blocks by name or ID**: both MCP tools and CLI accept either the human block name (e.g. `工作推进`) or `blk_...` ID.
- **Keep Markdown headings intact in Prompts**: Prompt `content` does not auto-extract `#tags` so Markdown `# Role` headings stay untouched; pass tags via `--tag` / `tags`.
- **Essays are the user's own writing**: contribute ideas with `add_essay_material` / `essay add-material`. Replace an essay's text only when asked to, after reading its latest version (`get_essay`), and pass that `revision` as `baseRevision`; if the save is refused, read again and merge.
- **Confirm ambiguous deletions**: only delete tasks, notes, essays, inspirations, diagrams, or prompts when the user explicitly requests deletion and the target ID is unambiguous.
- **Inspecting saved diagrams**: MCP `list_inspirations` and `schednautix://inspirations` return resolved `localPath` fields pointing into `media/`, which multimodal agents can read directly.
