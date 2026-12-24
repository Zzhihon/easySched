package cli

import (
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"time"

	"schednautix/internal/mcp"
	"schednautix/internal/model"
	"schednautix/internal/workspace"
)

// Env carries runtime metadata injected by main so CLI/MCP works identically
// from the bundled macOS .app, dev runs, and unit tests.
type Env struct {
	Version    string
	DataDir    string
	Executable string
	SkillMD    string
	Stdin      io.Reader
	Stdout     io.Writer
	Stderr     io.Writer
}

// ShouldHandle returns true when process arguments represent a CLI/MCP invocation
// rather than a GUI app launch (macOS Finder may pass legacy -psn_* flags).
func ShouldHandle(args []string) bool {
	if len(args) == 0 {
		return false
	}
	first := args[0]
	if strings.HasPrefix(first, "-psn_") {
		return false
	}
	return true
}

// Run executes the CLI or MCP subcommand and returns a POSIX exit code.
func Run(args []string, env Env) int {
	if env.Stdin == nil {
		env.Stdin = os.Stdin
	}
	if env.Stdout == nil {
		env.Stdout = os.Stdout
	}
	if env.Stderr == nil {
		env.Stderr = os.Stderr
	}
	if env.Version == "" {
		env.Version = "0.0.0-dev"
	}

	// Extract global --json and --data-dir anywhere in args.
	jsonOut := false
	dataDir := env.DataDir
	filtered := make([]string, 0, len(args))
	for i := 0; i < len(args); i++ {
		a := args[i]
		switch {
		case a == "--json":
			jsonOut = true
		case a == "--data-dir" && i+1 < len(args):
			dataDir = args[i+1]
			i++
		case strings.HasPrefix(a, "--data-dir="):
			dataDir = strings.TrimPrefix(a, "--data-dir=")
		default:
			filtered = append(filtered, a)
		}
	}

	if len(filtered) == 0 {
		printUsage(env.Stdout)
		return 0
	}

	cmd := filtered[0]
	rest := filtered[1:]

	switch cmd {
	case "-h", "--help", "help":
		printUsage(env.Stdout)
		return 0
	case "-v", "--version", "version":
		if jsonOut {
			writeJSON(env.Stdout, map[string]string{"version": env.Version})
		} else {
			fmt.Fprintf(env.Stdout, "schednautix %s\n", env.Version)
		}
		return 0
	}

	client := workspace.NewClient(dataDir)
	r := &runner{
		client:  client,
		env:     env,
		jsonOut: jsonOut,
	}

	var err error
	switch cmd {
	case "mcp":
		err = mcp.NewServer(client, env.Version).ServeStdio(env.Stdin, env.Stdout)
	case "mcp-config":
		err = r.cmdMCPConfig(rest)
	case "status":
		err = r.cmdStatus()
	case "today":
		err = r.cmdToday(rest)
	case "block", "blocks":
		err = r.cmdBlock(rest)
	case "task", "tasks":
		err = r.cmdTask(rest)
	case "calendar", "cal":
		err = r.cmdCalendar(rest)
	case "note", "notes":
		err = r.cmdNote(rest)
	case "inspiration", "inspirations", "insp", "diagram", "diagrams":
		err = r.cmdInspiration(rest)
	case "prompt", "prompts":
		err = r.cmdPrompt(rest)
	case "essay", "essays":
		err = r.cmdEssay(rest)
	case "reminder", "reminders":
		err = r.cmdReminder(rest)
	case "open":
		err = r.cmdOpen(rest)
	case "quick":
		err = r.cmdQuick()
	case "skill", "skills":
		err = r.cmdSkill(rest)
	case "install-cli":
		err = r.cmdInstallCLI(rest)
	default:
		err = fmt.Errorf("未知命令 %q（运行 `schednautix --help` 查看全部子命令）", cmd)
	}

	if err != nil {
		if jsonOut {
			writeJSON(env.Stderr, map[string]string{"error": err.Error()})
		} else {
			fmt.Fprintf(env.Stderr, "错误: %s\n", err.Error())
		}
		return 1
	}
	return 0
}

type runner struct {
	client  *workspace.Client
	env     Env
	jsonOut bool
}

func (r *runner) out(v any, human func()) {
	if r.jsonOut {
		writeJSON(r.env.Stdout, v)
		return
	}
	human()
}

func (r *runner) cmdStatus() error {
	ping, live := r.client.PingLive()
	snap, err := r.client.Snapshot()
	if err != nil {
		return err
	}
	overview := workspace.BuildTodayOverview(snap, time.Now())
	integ := InspectIntegration(r.env.Executable, r.client.DataDir(), live)
	res := map[string]any{
		"version":     r.env.Version,
		"dataDir":     r.client.DataDir(),
		"dataPath":    r.client.DataPath(),
		"ipcActive":   live,
		"ipcPid":      ping.PID,
		"counts":      overview.Counts,
		"todayDone":   overview.DoneCount,
		"todayTotal":  overview.TotalCount,
		"integration": integ,
	}
	r.out(res, func() {
		mode := "离线直连 data.json"
		if live {
			mode = fmt.Sprintf("实时连接桌面端 (IPC PID %d)", ping.PID)
		}
		fmt.Fprintf(r.env.Stdout, "SchedNautix %s · %s\n", r.env.Version, mode)
		fmt.Fprintf(r.env.Stdout, "数据文件: %s\n", r.client.DataPath())
		fmt.Fprintf(r.env.Stdout, "今日进度: %d/%d · 色块 %d · 随手记 %d · 灵感 %d (图解 %d) · Prompt %d · 随笔 %d · 提醒 %d\n",
			overview.DoneCount, overview.TotalCount,
			overview.Counts.Blocks, overview.Counts.Notes,
			overview.Counts.Inspirations, overview.Counts.Diagrams,
			overview.Counts.Prompts, overview.Counts.Essays, overview.Counts.Reminders)
		fmt.Fprintf(r.env.Stdout, "CLI 软链: %s (%v) · 别名 %s (%v) · Skill (%v)\n",
			integ.CLIPath, integ.CLIInstalled, integ.AliasPath, integ.AliasInstalled, integ.SkillInstalled)
	})
	return nil
}

func (r *runner) cmdToday(args []string) error {
	fs := newFlagSet("today")
	dateStr := fs.String("date", "", "目标日期 YYYY-MM-DD（默认今天）")
	if err := parseFlags(fs, args, nil); err != nil {
		return err
	}
	snap, err := r.client.Snapshot()
	if err != nil {
		return err
	}
	target := time.Now()
	if strings.TrimSpace(*dateStr) != "" {
		dt, err := time.ParseInLocation("2006-01-02", strings.TrimSpace(*dateStr), time.Local)
		if err != nil {
			return errors.New("日期格式需为 YYYY-MM-DD")
		}
		target = dt
	}
	ov := workspace.BuildTodayOverview(snap, target)
	r.out(ov, func() {
		fmt.Fprintf(r.env.Stdout, "%s  今日完成 %d/%d\n", ov.Date, ov.DoneCount, ov.TotalCount)
		if len(ov.TodayMarks) > 0 {
			titles := make([]string, 0, len(ov.TodayMarks))
			for _, m := range ov.TodayMarks {
				titles = append(titles, m.Title)
			}
			fmt.Fprintf(r.env.Stdout, "当日事件: %s\n", strings.Join(titles, " · "))
		}
		for _, bg := range ov.Blocks {
			fmt.Fprintf(r.env.Stdout, "\n[%s] (%s)\n", bg.Block.Name, bg.Block.ID)
			if len(bg.Tasks) == 0 {
				fmt.Fprintln(r.env.Stdout, "  (暂无任务)")
				continue
			}
			for _, t := range bg.Tasks {
				mark := "[ ]"
				if t.Done {
					mark = "[x]"
				}
				extra := ""
				if t.Deadline {
					extra += " [DDL]"
				}
				if t.ReminderTime != "" {
					extra += " @" + t.ReminderTime
				}
				if len(t.Tags) > 0 {
					extra += " #" + strings.Join(t.Tags, " #")
				}
				fmt.Fprintf(r.env.Stdout, "  %s %s%s  (%s)\n", mark, t.Title, extra, t.ID)
			}
		}
		if len(ov.UpcomingDDLs) > 0 {
			fmt.Fprintln(r.env.Stdout, "\n临近 DDL:")
			for _, d := range ov.UpcomingDDLs {
				fmt.Fprintf(r.env.Stdout, "  - %s (%+d天) %s  (%s)\n", d.Task.Date, d.DaysLeft, d.Task.Title, d.Task.ID)
			}
		}
	})
	return nil
}

// ── Blocks ─────────────────────────────────────────────────────────────────

func (r *runner) cmdBlock(args []string) error {
	if len(args) == 0 {
		return r.cmdBlock([]string{"list"})
	}
	sub, rest := args[0], args[1:]
	switch sub {
	case "list", "ls":
		snap, err := r.client.Snapshot()
		if err != nil {
			return err
		}
		blocks := workspace.SortedBlocks(snap.Blocks)
		r.out(blocks, func() {
			for _, b := range blocks {
				fmt.Fprintf(r.env.Stdout, "%s\t%s\t(%s)\n", b.ID, b.Name, b.Color)
			}
		})
		return nil

	case "create", "add":
		fs := newFlagSet("block create")
		color := fs.String("color", "sky", "配色: sky|sage|amber|rose|violet|teal|coral|stone|pearl|oat")
		if err := parseFlags(fs, rest, nil); err != nil {
			return err
		}
		name := strings.TrimSpace(strings.Join(fs.Args(), " "))
		if name == "" {
			return errors.New("用法: schednautix block create <名称> [--color sky]")
		}
		b, err := r.client.CreateBlock(model.CreateBlockInput{Name: name, Color: model.ColorKey(*color)})
		if err != nil {
			return err
		}
		r.out(b, func() {
			fmt.Fprintf(r.env.Stdout, "已创建色块: %s (%s, %s)\n", b.Name, b.ID, b.Color)
		})
		return nil

	case "update":
		fs := newFlagSet("block update")
		name := fs.String("name", "", "新名称")
		color := fs.String("color", "", "新配色")
		if err := parseFlags(fs, rest, nil); err != nil {
			return err
		}
		if fs.NArg() < 1 {
			return errors.New("用法: schednautix block update <id|名称> [--name 新名称] [--color 配色]")
		}
		snap, err := r.client.Snapshot()
		if err != nil {
			return err
		}
		bid, err := workspace.ResolveBlockID(snap, fs.Arg(0))
		if err != nil {
			return err
		}
		var cur model.ProjectBlock
		for _, b := range snap.Blocks {
			if b.ID == bid {
				cur = b
				break
			}
		}
		in := model.UpdateBlockInput{ID: cur.ID, Name: cur.Name, Color: cur.Color}
		if *name != "" {
			in.Name = *name
		}
		if *color != "" {
			in.Color = model.ColorKey(*color)
		}
		b, err := r.client.UpdateBlock(in)
		if err != nil {
			return err
		}
		r.out(b, func() {
			fmt.Fprintf(r.env.Stdout, "已更新色块: %s (%s, %s)\n", b.Name, b.ID, b.Color)
		})
		return nil

	case "delete", "rm":
		fs := newFlagSet("block delete")
		moveTo := fs.String("move-to", "", "将原色块下的任务迁移到的色块 ID 或名称")
		if err := parseFlags(fs, rest, nil); err != nil {
			return err
		}
		if fs.NArg() < 1 {
			return errors.New("用法: schednautix block delete <id|名称> [--move-to 目标色块]")
		}
		snap, err := r.client.Snapshot()
		if err != nil {
			return err
		}
		bid, err := workspace.ResolveBlockID(snap, fs.Arg(0))
		if err != nil {
			return err
		}
		moveID := ""
		if *moveTo != "" {
			moveID, err = workspace.ResolveBlockID(snap, *moveTo)
			if err != nil {
				return err
			}
		}
		if err := r.client.DeleteBlock(bid, moveID); err != nil {
			return err
		}
		r.out(map[string]any{"deleted": true, "id": bid}, func() {
			fmt.Fprintf(r.env.Stdout, "已删除色块 %s\n", bid)
		})
		return nil

	default:
		return fmt.Errorf("未知 block 子命令 %q（支持: list, create, update, delete）", sub)
	}
}

// ── Tasks ──────────────────────────────────────────────────────────────────

func (r *runner) cmdTask(args []string) error {
	if len(args) == 0 {
		return r.cmdTask([]string{"list"})
	}
	sub, rest := args[0], args[1:]
	switch sub {
	case "list", "ls":
		fs := newFlagSet("task list")
		date := fs.String("date", "", "按日期 YYYY-MM-DD 筛选")
		block := fs.String("block", "", "按色块 ID 或名称筛选")
		tag := fs.String("tag", "", "按标签筛选")
		status := fs.String("status", "all", "状态: all|open|done")
		ddlOnly := fs.Bool("ddl", false, "仅看 DDL")
		query := fs.String("query", "", "关键词搜索")
		if err := parseFlags(fs, rest, map[string]bool{"ddl": true}); err != nil {
			return err
		}
		snap, err := r.client.Snapshot()
		if err != nil {
			return err
		}
		blockID := ""
		if *block != "" {
			blockID, err = workspace.ResolveBlockID(snap, *block)
			if err != nil {
				return err
			}
		}
		tagLower := strings.ToLower(strings.TrimLeft(strings.TrimSpace(*tag), "#"))
		qLower := strings.ToLower(strings.TrimSpace(*query))
		names := workspace.BlockNameMap(snap.Blocks)
		var list []model.Task
		for _, t := range snap.Tasks {
			if *date != "" && t.Date != *date {
				continue
			}
			if blockID != "" && t.BlockID != blockID {
				continue
			}
			if *status == "open" && t.Done {
				continue
			}
			if *status == "done" && !t.Done {
				continue
			}
			if *ddlOnly && !t.Deadline {
				continue
			}
			if tagLower != "" && !containsTag(t.Tags, tagLower) {
				continue
			}
			if qLower != "" && !strings.Contains(strings.ToLower(t.Title+"\n"+t.Note), qLower) {
				continue
			}
			list = append(list, t)
		}
		sort.Slice(list, func(i, j int) bool {
			if list[i].Date != list[j].Date {
				return list[i].Date > list[j].Date
			}
			return list[i].Order < list[j].Order
		})
		if list == nil {
			list = []model.Task{}
		}
		r.out(list, func() {
			if len(list) == 0 {
				fmt.Fprintln(r.env.Stdout, "(无匹配任务)")
				return
			}
			for _, t := range list {
				mark := "[ ]"
				if t.Done {
					mark = "[x]"
				}
				fmt.Fprintf(r.env.Stdout, "%s %s [%s] %s  (%s)\n", mark, t.Date, names[t.BlockID], t.Title, t.ID)
			}
		})
		return nil

	case "add", "create":
		fs := newFlagSet("task add")
		block := fs.String("block", "", "色块 ID 或名称")
		date := fs.String("date", "", "日期 YYYY-MM-DD（默认今天）")
		note := fs.String("note", "", "备注")
		reminder := fs.String("remind", "", "提醒时间 HH:MM")
		ddl := fs.Bool("ddl", false, "标记为 DDL")
		noRollover := fs.Bool("no-rollover", false, "不自动顺延")
		var tags multiString
		fs.Var(&tags, "tag", "标签（可重复）")
		if err := parseFlags(fs, rest, map[string]bool{"ddl": true, "no-rollover": true}); err != nil {
			return err
		}
		title := strings.TrimSpace(strings.Join(fs.Args(), " "))
		if title == "" {
			return errors.New("用法: schednautix task add <标题> [--block 色块] [--date YYYY-MM-DD] [--tag 标签] [--ddl]")
		}
		snap, err := r.client.Snapshot()
		if err != nil {
			return err
		}
		blockID, err := workspace.ResolveBlockID(snap, *block)
		if err != nil {
			return err
		}
		targetDate := strings.TrimSpace(*date)
		if targetDate == "" {
			targetDate = time.Now().Format("2006-01-02")
		}
		t, err := r.client.CreateTask(model.CreateTaskInput{
			BlockID:      blockID,
			Date:         targetDate,
			Title:        title,
			Note:         *note,
			Tags:         tags,
			ReminderTime: *reminder,
			Deadline:     *ddl,
			NoRollover:   *noRollover,
		})
		if err != nil {
			return err
		}
		r.out(t, func() {
			fmt.Fprintf(r.env.Stdout, "已添加任务: %s (%s)\n", t.Title, t.ID)
		})
		return nil

	case "done":
		if len(rest) < 1 {
			return errors.New("用法: schednautix task done <taskId>")
		}
		id := rest[0]
		snap, err := r.client.Snapshot()
		if err != nil {
			return err
		}
		for _, t := range snap.Tasks {
			if t.ID == id && t.Done {
				r.out(t, func() { fmt.Fprintf(r.env.Stdout, "任务已完成: %s (%s)\n", t.Title, t.ID) })
				return nil
			}
		}
		t, err := r.client.ToggleTask(id)
		if err != nil {
			return err
		}
		r.out(t, func() { fmt.Fprintf(r.env.Stdout, "已标记完成: %s (%s)\n", t.Title, t.ID) })
		return nil

	case "toggle":
		if len(rest) < 1 {
			return errors.New("用法: schednautix task toggle <taskId>")
		}
		t, err := r.client.ToggleTask(rest[0])
		if err != nil {
			return err
		}
		r.out(t, func() {
			state := "未完成"
			if t.Done {
				state = "已完成"
			}
			fmt.Fprintf(r.env.Stdout, "已切换为%s: %s (%s)\n", state, t.Title, t.ID)
		})
		return nil

	case "move-today":
		if len(rest) < 1 {
			return errors.New("用法: schednautix task move-today <taskId>")
		}
		t, err := r.client.MoveTaskToToday(rest[0])
		if err != nil {
			return err
		}
		r.out(t, func() { fmt.Fprintf(r.env.Stdout, "已移至今天: %s (%s)\n", t.Title, t.ID) })
		return nil

	case "rollover":
		fs := newFlagSet("task rollover")
		toDate := fs.String("date", "", "目标日期 YYYY-MM-DD（默认今天）")
		if err := parseFlags(fs, rest, nil); err != nil {
			return err
		}
		moved, err := r.client.RolloverOverdue(*toDate)
		if err != nil {
			return err
		}
		r.out(map[string]int{"moved": moved}, func() {
			fmt.Fprintf(r.env.Stdout, "已顺延 %d 项未完成任务\n", moved)
		})
		return nil

	case "delete", "rm":
		if len(rest) < 1 {
			return errors.New("用法: schednautix task delete <taskId>")
		}
		if err := r.client.DeleteTask(rest[0]); err != nil {
			return err
		}
		r.out(map[string]any{"deleted": true, "id": rest[0]}, func() {
			fmt.Fprintf(r.env.Stdout, "已删除任务 %s\n", rest[0])
		})
		return nil

	default:
		return fmt.Errorf("未知 task 子命令 %q（支持: list, add, done, toggle, move-today, rollover, delete）", sub)
	}
}

// ── Calendar ───────────────────────────────────────────────────────────────

func (r *runner) cmdCalendar(args []string) error {
	if len(args) == 0 {
		return r.cmdCalendar([]string{"upcoming"})
	}
	sub, rest := args[0], args[1:]
	switch sub {
	case "upcoming", "list":
		fs := newFlagSet("calendar upcoming")
		days := fs.Int("days", 14, "未来天数")
		if err := parseFlags(fs, rest, nil); err != nil {
			return err
		}
		snap, err := r.client.Snapshot()
		if err != nil {
			return err
		}
		now := time.Now()
		todayMidnight := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location())
		var ddls []workspace.UpcomingDeadline
		for _, t := range snap.Tasks {
			if !t.Deadline || t.Done {
				continue
			}
			if dt, err := time.ParseInLocation("2006-01-02", t.Date, now.Location()); err == nil {
				diff := int(dt.Sub(todayMidnight).Hours() / 24)
				if diff <= *days {
					ddls = append(ddls, workspace.UpcomingDeadline{Task: t, DaysLeft: diff})
				}
			}
		}
		var marks []workspace.UpcomingMark
		for _, m := range snap.DayMarks {
			for offset := 0; offset <= *days; offset++ {
				ds := todayMidnight.AddDate(0, 0, offset).Format("2006-01-02")
				if workspace.DayMarkMatchesDate(m, ds) {
					marks = append(marks, workspace.UpcomingMark{Date: ds, DaysLeft: offset, Mark: m})
					break
				}
			}
		}
		res := map[string]any{"deadlines": ddls, "dayMarks": marks}
		r.out(res, func() {
			fmt.Fprintf(r.env.Stdout, "未来 %d 天日程：\n", *days)
			for _, d := range ddls {
				fmt.Fprintf(r.env.Stdout, "  [DDL] %s (%+d天) %s  (%s)\n", d.Task.Date, d.DaysLeft, d.Task.Title, d.Task.ID)
			}
			for _, m := range marks {
				fmt.Fprintf(r.env.Stdout, "  [事件] %s (%+d天) %s  (%s)\n", m.Date, m.DaysLeft, m.Mark.Title, m.Mark.ID)
			}
		})
		return nil

	case "mark-add":
		fs := newFlagSet("calendar mark-add")
		date := fs.String("date", "", "日期 YYYY-MM-DD（必填）")
		color := fs.String("color", "amber", "颜色")
		yearly := fs.Bool("yearly", false, "每年重复")
		if err := parseFlags(fs, rest, map[string]bool{"yearly": true}); err != nil {
			return err
		}
		title := strings.TrimSpace(strings.Join(fs.Args(), " "))
		if *date == "" || title == "" {
			return errors.New("用法: schednautix calendar mark-add --date YYYY-MM-DD <事件名> [--color amber] [--yearly]")
		}
		m, err := r.client.UpsertDayMark(model.UpsertDayMarkInput{
			Date:   *date,
			Title:  title,
			Color:  model.ColorKey(*color),
			Yearly: *yearly,
		})
		if err != nil {
			return err
		}
		r.out(m, func() { fmt.Fprintf(r.env.Stdout, "已添加事件: %s %s (%s)\n", m.Date, m.Title, m.ID) })
		return nil

	case "mark-delete":
		if len(rest) < 1 {
			return errors.New("用法: schednautix calendar mark-delete <markId>")
		}
		if err := r.client.DeleteDayMark(rest[0]); err != nil {
			return err
		}
		r.out(map[string]any{"deleted": true, "id": rest[0]}, func() {
			fmt.Fprintf(r.env.Stdout, "已删除事件 %s\n", rest[0])
		})
		return nil

	default:
		return fmt.Errorf("未知 calendar 子命令 %q（支持: upcoming, mark-add, mark-delete）", sub)
	}
}

// ── Notes ──────────────────────────────────────────────────────────────────

func (r *runner) cmdNote(args []string) error {
	if len(args) == 0 {
		return r.cmdNote([]string{"list"})
	}
	sub, rest := args[0], args[1:]
	switch sub {
	case "list", "ls":
		fs := newFlagSet("note list")
		tag := fs.String("tag", "", "按标签筛选")
		query := fs.String("query", "", "关键词")
		if err := parseFlags(fs, rest, nil); err != nil {
			return err
		}
		snap, err := r.client.Snapshot()
		if err != nil {
			return err
		}
		tagLower := strings.ToLower(strings.TrimLeft(strings.TrimSpace(*tag), "#"))
		qLower := strings.ToLower(strings.TrimSpace(*query))
		var list []model.QuickNote
		for _, n := range snap.Notes {
			if tagLower != "" && !containsTag(n.Tags, tagLower) {
				continue
			}
			if qLower != "" && !strings.Contains(strings.ToLower(n.Content), qLower) {
				continue
			}
			list = append(list, n)
		}
		if list == nil {
			list = []model.QuickNote{}
		}
		r.out(list, func() {
			for _, n := range list {
				pin := ""
				if n.Pinned {
					pin = "[置顶] "
				}
				fmt.Fprintf(r.env.Stdout, "%s%s  (%s)\n", pin, firstLine(n.Content), n.ID)
			}
		})
		return nil

	case "add", "create":
		fs := newFlagSet("note add")
		var tags multiString
		fs.Var(&tags, "tag", "标签（可重复）")
		if err := parseFlags(fs, rest, nil); err != nil {
			return err
		}
		content := strings.TrimSpace(strings.Join(fs.Args(), " "))
		if content == "" {
			return errors.New("用法: schednautix note add <内容> [--tag 标签]")
		}
		n, err := r.client.CreateNote(model.CreateNoteInput{Content: content, Tags: tags})
		if err != nil {
			return err
		}
		r.out(n, func() { fmt.Fprintf(r.env.Stdout, "已记录随手记 (%s)\n", n.ID) })
		return nil

	case "pin":
		if len(rest) < 1 {
			return errors.New("用法: schednautix note pin <noteId>")
		}
		n, err := r.client.TogglePinNote(rest[0])
		if err != nil {
			return err
		}
		r.out(n, func() { fmt.Fprintf(r.env.Stdout, "随手记置顶状态: %v (%s)\n", n.Pinned, n.ID) })
		return nil

	case "to-essay":
		if len(rest) < 1 {
			return errors.New("用法: schednautix note to-essay <noteId>")
		}
		e, err := r.client.ConvertNoteToEssay(rest[0])
		if err != nil {
			return err
		}
		r.out(e, func() { fmt.Fprintf(r.env.Stdout, "已转为随笔: %s (%s)\n", workspace.EssayTitle(e), e.ID) })
		return nil

	case "to-task":
		fs := newFlagSet("note to-task")
		block := fs.String("block", "", "目标色块 ID 或名称")
		date := fs.String("date", "", "日期 YYYY-MM-DD（默认今天）")
		del := fs.Bool("delete-note", false, "转换后删除原随手记")
		if err := parseFlags(fs, rest, map[string]bool{"delete-note": true}); err != nil {
			return err
		}
		if fs.NArg() < 1 {
			return errors.New("用法: schednautix note to-task <noteId> [--block 色块] [--date YYYY-MM-DD] [--delete-note]")
		}
		snap, err := r.client.Snapshot()
		if err != nil {
			return err
		}
		blockID, err := workspace.ResolveBlockID(snap, *block)
		if err != nil {
			return err
		}
		targetDate := strings.TrimSpace(*date)
		if targetDate == "" {
			targetDate = time.Now().Format("2006-01-02")
		}
		t, err := r.client.ConvertNoteToTask(model.ConvertNoteInput{
			NoteID:     fs.Arg(0),
			BlockID:    blockID,
			Date:       targetDate,
			DeleteNote: *del,
		})
		if err != nil {
			return err
		}
		r.out(t, func() { fmt.Fprintf(r.env.Stdout, "已转为任务: %s (%s)\n", t.Title, t.ID) })
		return nil

	case "delete", "rm":
		if len(rest) < 1 {
			return errors.New("用法: schednautix note delete <noteId>")
		}
		if err := r.client.DeleteNote(rest[0]); err != nil {
			return err
		}
		r.out(map[string]any{"deleted": true, "id": rest[0]}, func() {
			fmt.Fprintf(r.env.Stdout, "已删除随手记 %s\n", rest[0])
		})
		return nil

	default:
		return fmt.Errorf("未知 note 子命令 %q（支持: list, add, pin, to-task, to-essay, delete）", sub)
	}
}

// ── Inspirations & Diagrams ────────────────────────────────────────────────

func (r *runner) cmdInspiration(args []string) error {
	if len(args) == 0 {
		return r.cmdInspiration([]string{"list"})
	}
	sub, rest := args[0], args[1:]
	switch sub {
	case "list", "ls":
		fs := newFlagSet("inspiration list")
		kind := fs.String("kind", "all", "类型: all|image|github|x|link|text")
		tag := fs.String("tag", "", "标签")
		query := fs.String("query", "", "关键词")
		if err := parseFlags(fs, rest, nil); err != nil {
			return err
		}
		snap, err := r.client.Snapshot()
		if err != nil {
			return err
		}
		tagLower := strings.ToLower(strings.TrimLeft(strings.TrimSpace(*tag), "#"))
		qLower := strings.ToLower(strings.TrimSpace(*query))
		var list []model.Inspiration
		for _, i := range snap.Inspirations {
			if *kind != "" && *kind != "all" && string(i.Kind) != *kind {
				continue
			}
			if tagLower != "" && !containsTag(i.Tags, tagLower) {
				continue
			}
			if qLower != "" {
				hay := strings.ToLower(i.URL + "\n" + i.Note + "\n" + i.Preview.Title)
				if !strings.Contains(hay, qLower) {
					continue
				}
			}
			list = append(list, i)
		}
		if list == nil {
			list = []model.Inspiration{}
		}
		r.out(list, func() {
			for _, i := range list {
				title := i.Preview.Title
				if title == "" {
					title = firstLine(i.Note)
				}
				if title == "" {
					title = i.URL
				}
				extra := ""
				if i.Kind == model.InspirationImage && len(i.Images) > 1 {
					extra = fmt.Sprintf(" [%d张]", len(i.Images))
				}
				fmt.Fprintf(r.env.Stdout, "[%s] %s%s  (%s)\n", i.Kind, title, extra, i.ID)
			}
		})
		return nil

	case "add":
		fs := newFlagSet("inspiration add")
		var tags multiString
		fs.Var(&tags, "tag", "标签（可重复）")
		if err := parseFlags(fs, rest, nil); err != nil {
			return err
		}
		text := strings.TrimSpace(strings.Join(fs.Args(), " "))
		if text == "" {
			return errors.New("用法: schednautix inspiration add <链接或灵感说明> [--tag 标签]")
		}
		res, err := r.client.CreateInspiration(model.CreateInspirationInput{Text: text, Tags: tags})
		if err != nil {
			return err
		}
		r.out(res, func() {
			if res.Duplicate {
				fmt.Fprintf(r.env.Stdout, "链接已存在，备注与标签已合并 (%s)\n", res.Inspiration.ID)
			} else {
				fmt.Fprintf(r.env.Stdout, "已收藏灵感 (%s)\n", res.Inspiration.ID)
			}
		})
		return nil

	case "add-image", "save-diagram":
		fs := newFlagSet("inspiration add-image")
		note := fs.String("note", "", "图解说明（支持 #标签）")
		url := fs.String("url", "", "可选来源链接")
		var tags multiString
		var captions multiString
		fs.Var(&tags, "tag", "标签（可重复）")
		fs.Var(&captions, "caption", "对应每张图的标题说明（可重复）")
		if err := parseFlags(fs, rest, nil); err != nil {
			return err
		}
		files := fs.Args()
		if len(files) == 0 {
			return errors.New("用法: schednautix inspiration add-image <图片路径...> [--note 说明] [--url 来源] [--tag 标签]")
		}
		absFiles := make([]string, len(files))
		for i, f := range files {
			if abs, err := filepath.Abs(f); err == nil {
				absFiles[i] = abs
			} else {
				absFiles[i] = f
			}
		}
		insp, err := r.client.SaveDiagramFiles(workspace.SaveDiagramFilesInput{
			Files:    absFiles,
			Captions: captions,
			Note:     *note,
			URL:      *url,
			Tags:     tags,
		})
		if err != nil {
			return err
		}
		r.out(insp, func() {
			fmt.Fprintf(r.env.Stdout, "已收入图解（共 %d 张）(%s)\n", max(1, len(insp.Images)), insp.ID)
		})
		return nil

	case "add-sub-images", "add-sub":
		fs := newFlagSet("inspiration add-sub-images")
		var captions multiString
		fs.Var(&captions, "caption", "对应每张子图的标题说明（可重复）")
		if err := parseFlags(fs, rest, nil); err != nil {
			return err
		}
		if fs.NArg() < 2 {
			return errors.New("用法: schednautix inspiration add-sub-images <inspirationId> <图片路径...> [--caption 说明]")
		}
		id := fs.Arg(0)
		files := fs.Args()[1:]
		absFiles := make([]string, len(files))
		for i, f := range files {
			if abs, err := filepath.Abs(f); err == nil {
				absFiles[i] = abs
			} else {
				absFiles[i] = f
			}
		}
		insp, err := r.client.AddSubImageFiles(workspace.AddSubImageFilesInput{
			InspirationID: id,
			Files:         absFiles,
			Captions:      captions,
		})
		if err != nil {
			return err
		}
		r.out(insp, func() {
			fmt.Fprintf(r.env.Stdout, "已追加子图，当前共 %d 张 (%s)\n", len(insp.Images), insp.ID)
		})
		return nil

	case "delete", "rm":
		fs := newFlagSet("inspiration delete")
		imageID := fs.String("image", "", "可选：仅删除指定子图 ID")
		if err := parseFlags(fs, rest, nil); err != nil {
			return err
		}
		if fs.NArg() < 1 {
			return errors.New("用法: schednautix inspiration delete <inspirationId> [--image imageId]")
		}
		id := fs.Arg(0)
		if *imageID != "" {
			insp, err := r.client.RemoveInspirationImage(id, *imageID)
			if err != nil {
				return err
			}
			r.out(insp, func() { fmt.Fprintf(r.env.Stdout, "已删除子图 %s，剩余 %d 张\n", *imageID, len(insp.Images)) })
			return nil
		}
		if err := r.client.DeleteInspiration(id); err != nil {
			return err
		}
		r.out(map[string]any{"deleted": true, "id": id}, func() {
			fmt.Fprintf(r.env.Stdout, "已删除灵感/图解 %s\n", id)
		})
		return nil

	default:
		return fmt.Errorf("未知 inspiration 子命令 %q（支持: list, add, add-image, add-sub-images, delete）", sub)
	}
}

// ── Prompts ────────────────────────────────────────────────────────────────

func (r *runner) cmdPrompt(args []string) error {
	if len(args) == 0 {
		return r.cmdPrompt([]string{"list"})
	}
	sub, rest := args[0], args[1:]
	switch sub {
	case "list", "ls":
		fs := newFlagSet("prompt list")
		tag := fs.String("tag", "", "标签筛选")
		query := fs.String("query", "", "关键词")
		if err := parseFlags(fs, rest, nil); err != nil {
			return err
		}
		snap, err := r.client.Snapshot()
		if err != nil {
			return err
		}
		tagLower := strings.ToLower(strings.TrimLeft(strings.TrimSpace(*tag), "#"))
		qLower := strings.ToLower(strings.TrimSpace(*query))
		var list []model.Prompt
		for _, p := range snap.Prompts {
			if tagLower != "" && !containsTag(p.Tags, tagLower) {
				continue
			}
			if qLower != "" && !strings.Contains(strings.ToLower(p.Title+"\n"+p.Description+"\n"+p.Content), qLower) {
				continue
			}
			list = append(list, p)
		}
		if list == nil {
			list = []model.Prompt{}
		}
		r.out(list, func() {
			for _, p := range list {
				vars := workspace.ExtractPromptVars(p.Content)
				fmt.Fprintf(r.env.Stdout, "%s  [已用 %d 次, %d 变量]  (%s)\n", p.Title, p.UseCount, len(vars), p.ID)
			}
		})
		return nil

	case "get", "render":
		fs := newFlagSet("prompt render")
		var kv multiString
		fs.Var(&kv, "var", "变量赋值 key=value（可重复）")
		noCount := fs.Bool("no-count", false, "不增加使用次数")
		if err := parseFlags(fs, rest, map[string]bool{"no-count": true}); err != nil {
			return err
		}
		if fs.NArg() < 1 {
			return errors.New("用法: schednautix prompt render <id|标题关键词> [--var 键=值]")
		}
		snap, err := r.client.Snapshot()
		if err != nil {
			return err
		}
		p, ok := workspace.FindPrompt(snap.Prompts, strings.Join(fs.Args(), " "))
		if !ok {
			return fmt.Errorf("未找到匹配的 Prompt: %q", strings.Join(fs.Args(), " "))
		}
		varsMap := make(map[string]string, len(kv))
		for _, pair := range kv {
			k, v, hasEq := strings.Cut(pair, "=")
			if hasEq {
				varsMap[strings.TrimSpace(k)] = v
			}
		}
		if sub == "render" && !*noCount {
			if updated, err := r.client.RecordPromptUse(p.ID); err == nil {
				p = updated
			}
		}
		rendered := workspace.RenderPrompt(p.Content, varsMap)
		res := map[string]any{
			"prompt":    p,
			"variables": workspace.ExtractPromptVars(p.Content),
			"rendered":  rendered,
		}
		r.out(res, func() {
			fmt.Fprintln(r.env.Stdout, rendered)
		})
		return nil

	case "add", "create":
		fs := newFlagSet("prompt add")
		title := fs.String("title", "", "标题")
		desc := fs.String("desc", "", "适用场景说明")
		source := fs.String("url", "", "来源链接")
		file := fs.String("file", "", "从本地文件读取 Prompt 正文")
		var tags multiString
		fs.Var(&tags, "tag", "标签（可重复）")
		if err := parseFlags(fs, rest, nil); err != nil {
			return err
		}
		content := strings.Join(fs.Args(), " ")
		if *file != "" {
			raw, err := os.ReadFile(*file)
			if err != nil {
				return err
			}
			content = string(raw)
		}
		if strings.TrimSpace(content) == "" {
			return errors.New("用法: schednautix prompt add --title <标题> <正文> 或 --file <文件路径>")
		}
		p, err := r.client.CreatePrompt(model.CreatePromptInput{
			Title:       *title,
			Content:     content,
			Description: *desc,
			SourceURL:   *source,
			Tags:        tags,
		})
		if err != nil {
			return err
		}
		r.out(p, func() { fmt.Fprintf(r.env.Stdout, "已保存 Prompt: %s (%s)\n", p.Title, p.ID) })
		return nil

	case "pin":
		if len(rest) < 1 {
			return errors.New("用法: schednautix prompt pin <promptId>")
		}
		p, err := r.client.TogglePinPrompt(rest[0])
		if err != nil {
			return err
		}
		r.out(p, func() { fmt.Fprintf(r.env.Stdout, "Prompt 置顶状态: %v (%s)\n", p.Pinned, p.ID) })
		return nil

	case "delete", "rm":
		if len(rest) < 1 {
			return errors.New("用法: schednautix prompt delete <promptId>")
		}
		if err := r.client.DeletePrompt(rest[0]); err != nil {
			return err
		}
		r.out(map[string]any{"deleted": true, "id": rest[0]}, func() {
			fmt.Fprintf(r.env.Stdout, "已删除 Prompt %s\n", rest[0])
		})
		return nil

	default:
		return fmt.Errorf("未知 prompt 子命令 %q（支持: list, get, render, add, pin, delete）", sub)
	}
}

// ── Reminders ──────────────────────────────────────────────────────────────

func (r *runner) cmdReminder(args []string) error {
	if len(args) == 0 {
		return r.cmdReminder([]string{"list"})
	}
	sub, rest := args[0], args[1:]
	switch sub {
	case "list", "ls":
		snap, err := r.client.Snapshot()
		if err != nil {
			return err
		}
		r.out(snap.TagReminders, func() {
			for _, rm := range snap.TagReminders {
				state := "开"
				if !rm.Enabled {
					state = "关"
				}
				fmt.Fprintf(r.env.Stdout, "[%s] #%s @%s (%s)  (%s)\n", state, rm.Tag, rm.Time, rm.Repeat, rm.ID)
			}
		})
		return nil

	case "add":
		fs := newFlagSet("reminder add")
		tag := fs.String("tag", "", "标签（必填）")
		tm := fs.String("time", "", "提醒时间 HH:MM（必填）")
		repeat := fs.String("repeat", "daily", "周期: daily|weekdays|custom|once")
		days := fs.String("days", "", "自定义周几，逗号分隔 0-6")
		once := fs.String("once-date", "", "单次日期 YYYY-MM-DD")
		msg := fs.String("message", "", "自定义消息")
		onlyOpen := fs.Bool("only-open", false, "仅存在未完成任务时提醒")
		if err := parseFlags(fs, rest, map[string]bool{"only-open": true}); err != nil {
			return err
		}
		if *tag == "" || *tm == "" {
			return errors.New("用法: schednautix reminder add --tag 日报 --time 17:30 [--repeat weekdays]")
		}
		var dow []int
		if *days != "" {
			for _, part := range strings.Split(*days, ",") {
				if n, err := strconv.Atoi(strings.TrimSpace(part)); err == nil {
					dow = append(dow, n)
				}
			}
		}
		rm, err := r.client.UpsertTagReminder(model.UpsertTagReminderInput{
			Tag:          *tag,
			Time:         *tm,
			Repeat:       model.RepeatType(*repeat),
			DaysOfWeek:   dow,
			OnceDate:     *once,
			OnlyWhenOpen: *onlyOpen,
			Message:      *msg,
			Enabled:      true,
		})
		if err != nil {
			return err
		}
		r.out(rm, func() { fmt.Fprintf(r.env.Stdout, "已创建提醒 #%s @%s (%s)\n", rm.Tag, rm.Time, rm.ID) })
		return nil

	case "delete", "rm":
		if len(rest) < 1 {
			return errors.New("用法: schednautix reminder delete <reminderId>")
		}
		if err := r.client.DeleteTagReminder(rest[0]); err != nil {
			return err
		}
		r.out(map[string]any{"deleted": true, "id": rest[0]}, func() {
			fmt.Fprintf(r.env.Stdout, "已删除提醒 %s\n", rest[0])
		})
		return nil

	default:
		return fmt.Errorf("未知 reminder 子命令 %q（支持: list, add, delete）", sub)
	}
}

// ── Window, Skill, Install & MCP Config ────────────────────────────────────

func (r *runner) cmdOpen(args []string) error {
	fs := newFlagSet("open")
	date := fs.String("date", "", "跳转到日期 YYYY-MM-DD")
	tag := fs.String("tag", "", "筛选标签")
	if err := parseFlags(fs, args, nil); err != nil {
		return err
	}
	if err := r.client.OpenMainWindow(model.FocusTarget{Date: *date, Tag: *tag}); err != nil {
		return errors.New("桌面端当前未运行，请先启动 SchedNautix.app")
	}
	r.out(map[string]bool{"ok": true}, func() {
		fmt.Fprintln(r.env.Stdout, "已唤起 SchedNautix 主窗口")
	})
	return nil
}

func (r *runner) cmdQuick() error {
	if err := r.client.ShowQuickPanel(); err != nil {
		return errors.New("桌面端当前未运行，请先启动 SchedNautix.app")
	}
	r.out(map[string]bool{"ok": true}, func() {
		fmt.Fprintln(r.env.Stdout, "已唤起悬浮速记框")
	})
	return nil
}

func (r *runner) cmdMCPConfig(args []string) error {
	fs := newFlagSet("mcp-config")
	command := fs.String("command", "", "自定义 MCP command（默认自动判断 schednautix 或绝对路径）")
	if err := parseFlags(fs, args, nil); err != nil {
		return err
	}
	cmd := strings.TrimSpace(*command)
	if cmd == "" {
		integ := InspectIntegration(r.env.Executable, r.client.DataDir(), false)
		if integ.CLIInstalled {
			cmd = CLIName
		} else {
			cmd = integ.ExecutablePath
		}
	}
	cfg := MCPConfigJSON(cmd)
	fmt.Fprintln(r.env.Stdout, cfg)
	return nil
}

func (r *runner) cmdSkill(args []string) error {
	if len(args) == 0 {
		return r.cmdSkill([]string{"show"})
	}
	sub, rest := args[0], args[1:]
	switch sub {
	case "show", "get":
		fmt.Fprint(r.env.Stdout, r.env.SkillMD)
		return nil
	case "install":
		fs := newFlagSet("skill install")
		dest := fs.String("path", "", "自定义安装目标文件路径（默认 ~/.agents/skills/schednautix/SKILL.md）")
		if err := parseFlags(fs, rest, nil); err != nil {
			return err
		}
		written, err := InstallSkill(r.env.SkillMD, *dest)
		if err != nil {
			return err
		}
		r.out(map[string]string{"skillPath": written}, func() {
			fmt.Fprintf(r.env.Stdout, "已安装 Agent Skill: %s\n", written)
		})
		return nil
	default:
		return fmt.Errorf("未知 skill 子命令 %q（支持: show, install）", sub)
	}
}

func (r *runner) cmdInstallCLI(args []string) error {
	fs := newFlagSet("install-cli")
	withAlias := fs.Bool("alias", true, "同时安装 easysched 别名软链")
	if err := parseFlags(fs, args, map[string]bool{"alias": true}); err != nil {
		return err
	}
	cliPath, aliasPath, err := InstallCLI(r.env.Executable, *withAlias)
	if err != nil {
		return err
	}
	res := map[string]string{"cliPath": cliPath, "aliasPath": aliasPath}
	r.out(res, func() {
		fmt.Fprintf(r.env.Stdout, "已安装 CLI: %s\n", cliPath)
		if aliasPath != "" {
			fmt.Fprintf(r.env.Stdout, "已安装别名: %s\n", aliasPath)
		}
	})
	return nil
}

// ── Helpers ────────────────────────────────────────────────────────────────

type multiString []string

func (m *multiString) String() string { return strings.Join(*m, ",") }
func (m *multiString) Set(v string) error {
	*m = append(*m, v)
	return nil
}

func newFlagSet(name string) *flag.FlagSet {
	fs := flag.NewFlagSet(name, flag.ContinueOnError)
	fs.SetOutput(io.Discard)
	return fs
}

// parseFlags allows flags to appear before OR after positional arguments.
func parseFlags(fs *flag.FlagSet, args []string, boolFlags map[string]bool) error {
	var flags, pos []string
	for i := 0; i < len(args); i++ {
		a := args[i]
		if a == "--" {
			pos = append(pos, args[i+1:]...)
			break
		}
		if strings.HasPrefix(a, "-") && len(a) > 1 {
			flags = append(flags, a)
			name := strings.TrimLeft(a, "-")
			if strings.Contains(name, "=") || boolFlags[name] {
				continue
			}
			if i+1 < len(args) {
				flags = append(flags, args[i+1])
				i++
			}
			continue
		}
		pos = append(pos, a)
	}
	return fs.Parse(append(flags, pos...))
}

func writeJSON(w io.Writer, v any) {
	enc := json.NewEncoder(w)
	enc.SetIndent("", "  ")
	enc.SetEscapeHTML(false)
	_ = enc.Encode(v)
}

func containsTag(tags []string, lower string) bool {
	for _, t := range tags {
		if strings.ToLower(t) == lower {
			return true
		}
	}
	return false
}

func firstLine(s string) string {
	line, _, _ := strings.Cut(strings.TrimSpace(s), "\n")
	return strings.TrimSpace(line)
}

func printUsage(w io.Writer) {
	fmt.Fprint(w, `随身记 · SchedNautix CLI & MCP Server

用法:
  schednautix <command> [subcommand] [flags] [--json]

常用命令:
  status                         查看运行状态、实时 IPC 连接与数据统计
  today [--date YYYY-MM-DD]      查看今日任务、当日事件与临近 DDL
  task list|add|done|toggle|move-today|rollover|delete
  block list|create|update|delete
  calendar upcoming|mark-add|mark-delete
  note list|add|pin|to-task|to-essay|delete
  inspiration list|add|add-image|add-sub-images|delete   (别名: insp, diagram)
  prompt list|get|render|add|pin|delete
  essay list|get|add|update|add-material|update-material|pin|delete
  reminder list|add|delete
  open [--date ...] [--tag ...]  唤起桌面端主窗口
  quick                          唤起全局悬浮速记框

AI 与集成:
  mcp                            以标准 stdio 模式运行 MCP Server
  mcp-config                     输出标准 MCP 客户端配置 JSON
  skill show|install             查看或安装内置 Agent SKILL.md
  install-cli [--alias=true]     安装 ~/.local/bin/schednautix (及 easysched) 软链

全局选项:
  --json                         以结构化 JSON 输出结果（适合脚本与 AI Agent）
  --data-dir <dir>               指定自定义数据目录
  -v, --version                  显示版本号
  -h, --help                     显示帮助
`)
}
