package mcp

import (
	"encoding/json"
	"errors"
	"fmt"
	"sort"
	"strings"
	"time"

	"schednautix/internal/model"
	"schednautix/internal/workspace"
)

type enrichedDiagramImage struct {
	ID        string `json:"id"`
	File      string `json:"file,omitempty"`
	LocalPath string `json:"localPath,omitempty"`
	URL       string `json:"url,omitempty"`
	Caption   string `json:"caption,omitempty"`
	CreatedAt string `json:"createdAt,omitempty"`
}

type enrichedInspiration struct {
	model.Inspiration
	MediaPath   string                 `json:"mediaPath,omitempty"`
	FigurePaths []enrichedDiagramImage `json:"figurePaths,omitempty"`
}

type enrichedPrompt struct {
	model.Prompt
	Variables []workspace.PromptVar `json:"variables"`
}

func (s *Server) enrichInspirations(items []model.Inspiration) []enrichedInspiration {
	out := make([]enrichedInspiration, 0, len(items))
	for _, insp := range items {
		ei := enrichedInspiration{
			Inspiration: insp,
			MediaPath:   s.client.MediaAbsPath(insp.Preview.ImageFile),
		}
		if len(insp.Images) > 0 {
			ei.FigurePaths = make([]enrichedDiagramImage, 0, len(insp.Images))
			for _, img := range insp.Images {
				ei.FigurePaths = append(ei.FigurePaths, enrichedDiagramImage{
					ID:        img.ID,
					File:      img.File,
					LocalPath: s.client.MediaAbsPath(img.File),
					URL:       img.URL,
					Caption:   img.Caption,
					CreatedAt: img.CreatedAt,
				})
			}
		}
		out = append(out, ei)
	}
	return out
}

func (s *Server) enrichPrompts(items []model.Prompt) []enrichedPrompt {
	out := make([]enrichedPrompt, 0, len(items))
	for _, p := range items {
		out = append(out, enrichedPrompt{
			Prompt:    p,
			Variables: workspace.ExtractPromptVars(p.Content),
		})
	}
	return out
}

func objSchema(props map[string]any, required ...string) map[string]any {
	m := map[string]any{
		"type":       "object",
		"properties": props,
	}
	if len(required) > 0 {
		m["required"] = required
	}
	return m
}

func strProp(desc string) map[string]any {
	return map[string]any{"type": "string", "description": desc}
}

func boolProp(desc string) map[string]any {
	return map[string]any{"type": "boolean", "description": desc}
}

func intProp(desc string) map[string]any {
	return map[string]any{"type": "integer", "description": desc}
}

func strArrayProp(desc string) map[string]any {
	return map[string]any{
		"type":        "array",
		"items":       map[string]any{"type": "string"},
		"description": desc,
	}
}

func decodeArgs(raw json.RawMessage, dst any) error {
	if len(raw) == 0 || string(raw) == "null" {
		return nil
	}
	if err := json.Unmarshal(raw, dst); err != nil {
		return fmt.Errorf("invalid arguments: %w", err)
	}
	return nil
}

func (s *Server) registerTools() {
	s.registerEssayTools()

	// ── Overview & Window ──────────────────────────────────────────────────
	s.addTool(toolSchema{
		Name:        "get_today",
		Description: "Get today's tasks grouped by color block, today's calendar marks, upcoming DDLs (overdue + next 7 days), upcoming events, and workspace counts.",
		InputSchema: objSchema(map[string]any{
			"date": strProp("Optional YYYY-MM-DD date to inspect (defaults to today)."),
		}),
	}, func(raw json.RawMessage) (any, error) {
		var args struct {
			Date string `json:"date"`
		}
		if err := decodeArgs(raw, &args); err != nil {
			return nil, err
		}
		snap, err := s.client.Snapshot()
		if err != nil {
			return nil, err
		}
		target := time.Now()
		if strings.TrimSpace(args.Date) != "" {
			parsed, err := time.ParseInLocation("2006-01-02", strings.TrimSpace(args.Date), time.Local)
			if err != nil {
				return nil, errors.New("date must be YYYY-MM-DD")
			}
			target = parsed
		}
		overview := workspace.BuildTodayOverview(snap, target)
		_, live := s.client.PingLive()
		return map[string]any{
			"liveGuiConnected": live,
			"overview":         overview,
		}, nil
	})

	// ── Blocks ─────────────────────────────────────────────────────────────
	s.addTool(toolSchema{
		Name:        "list_blocks",
		Description: "List all project color blocks (sections for grouping daily tasks).",
		InputSchema: objSchema(map[string]any{}),
	}, func(json.RawMessage) (any, error) {
		snap, err := s.client.Snapshot()
		if err != nil {
			return nil, err
		}
		return workspace.SortedBlocks(snap.Blocks), nil
	})

	s.addTool(toolSchema{
		Name:        "create_block",
		Description: "Create a new color block section for organizing daily tasks.",
		InputSchema: objSchema(map[string]any{
			"name":  strProp("Display name of the block, e.g. '架构推进'."),
			"color": strProp("Optional palette key: sky, sage, amber, rose, violet, teal, coral, stone, pearl, oat."),
		}, "name"),
	}, func(raw json.RawMessage) (any, error) {
		var args struct {
			Name  string `json:"name"`
			Color string `json:"color"`
		}
		if err := decodeArgs(raw, &args); err != nil {
			return nil, err
		}
		return s.client.CreateBlock(model.CreateBlockInput{
			Name:  args.Name,
			Color: model.ColorKey(args.Color),
		})
	})

	// ── Tasks ──────────────────────────────────────────────────────────────
	s.addTool(toolSchema{
		Name:        "list_tasks",
		Description: "List and filter tasks by date, color block (ID or name), tag, completion status, deadline flag, or search query.",
		InputSchema: objSchema(map[string]any{
			"date":         strProp("Filter by YYYY-MM-DD date. Omit to search across all dates."),
			"block":        strProp("Filter by block ID or block name."),
			"tag":          strProp("Filter by tag (with or without leading '#')."),
			"status":       strProp("Filter by status: 'all' (default), 'open', or 'done'."),
			"deadlineOnly": boolProp("If true, return only DDL (deadline) tasks."),
			"query":        strProp("Case-insensitive substring match against title, note, or tags."),
			"limit":        intProp("Maximum items to return (default 50)."),
		}),
	}, func(raw json.RawMessage) (any, error) {
		var args struct {
			Date         string `json:"date"`
			Block        string `json:"block"`
			Tag          string `json:"tag"`
			Status       string `json:"status"`
			DeadlineOnly bool   `json:"deadlineOnly"`
			Query        string `json:"query"`
			Limit        int    `json:"limit"`
		}
		if err := decodeArgs(raw, &args); err != nil {
			return nil, err
		}
		snap, err := s.client.Snapshot()
		if err != nil {
			return nil, err
		}
		blockFilterID := ""
		if strings.TrimSpace(args.Block) != "" {
			blockFilterID, err = workspace.ResolveBlockID(snap, args.Block)
			if err != nil {
				return nil, err
			}
		}
		tagFilter := strings.ToLower(strings.TrimLeft(strings.TrimSpace(args.Tag), "#"))
		q := strings.ToLower(strings.TrimSpace(args.Query))
		status := strings.ToLower(strings.TrimSpace(args.Status))
		blockNames := workspace.BlockNameMap(snap.Blocks)

		type taskView struct {
			model.Task
			BlockName string `json:"blockName"`
		}
		out := make([]taskView, 0)
		for _, t := range snap.Tasks {
			if args.Date != "" && t.Date != args.Date {
				continue
			}
			if blockFilterID != "" && t.BlockID != blockFilterID {
				continue
			}
			if status == "open" && t.Done {
				continue
			}
			if status == "done" && !t.Done {
				continue
			}
			if args.DeadlineOnly && !t.Deadline {
				continue
			}
			if tagFilter != "" && !hasTagIgnoreCase(t.Tags, tagFilter) {
				continue
			}
			if q != "" {
				hay := strings.ToLower(t.Title + "\n" + t.Note + "\n" + strings.Join(t.Tags, " "))
				if !strings.Contains(hay, q) {
					continue
				}
			}
			out = append(out, taskView{Task: t, BlockName: blockNames[t.BlockID]})
		}
		sort.Slice(out, func(i, j int) bool {
			if out[i].Date != out[j].Date {
				return out[i].Date > out[j].Date
			}
			return out[i].Order < out[j].Order
		})
		limit := args.Limit
		if limit <= 0 {
			limit = 50
		}
		if len(out) > limit {
			out = out[:limit]
		}
		return out, nil
	})

	s.addTool(toolSchema{
		Name:        "create_task",
		Description: "Add a daily task or deadline (DDL) inside a color block. Supports inline #tags and #ddl in title.",
		InputSchema: objSchema(map[string]any{
			"title":        strProp("Task title (may include inline #tags or #ddl)."),
			"block":        strProp("Target color block ID or name (defaults to the first block)."),
			"date":         strProp("Target date YYYY-MM-DD (defaults to today)."),
			"note":         strProp("Optional detailed note."),
			"tags":         strArrayProp("Optional tags (without '#')."),
			"reminderTime": strProp("Optional HH:MM (24h) reminder time on that date."),
			"deadline":     boolProp("Mark as a deadline (DDL); shown on calendar and never rolled over."),
			"noRollover":   boolProp("Keep strictly on its date without auto-rollover."),
		}, "title"),
	}, func(raw json.RawMessage) (any, error) {
		var args struct {
			Title        string   `json:"title"`
			Block        string   `json:"block"`
			Date         string   `json:"date"`
			Note         string   `json:"note"`
			Tags         []string `json:"tags"`
			ReminderTime string   `json:"reminderTime"`
			Deadline     bool     `json:"deadline"`
			NoRollover   bool     `json:"noRollover"`
		}
		if err := decodeArgs(raw, &args); err != nil {
			return nil, err
		}
		snap, err := s.client.Snapshot()
		if err != nil {
			return nil, err
		}
		blockID, err := workspace.ResolveBlockID(snap, args.Block)
		if err != nil {
			return nil, err
		}
		date := strings.TrimSpace(args.Date)
		if date == "" {
			date = time.Now().Format("2006-01-02")
		}
		return s.client.CreateTask(model.CreateTaskInput{
			BlockID:      blockID,
			Date:         date,
			Title:        args.Title,
			Note:         args.Note,
			Tags:         args.Tags,
			ReminderTime: args.ReminderTime,
			Deadline:     args.Deadline,
			NoRollover:   args.NoRollover,
		})
	})

	s.addTool(toolSchema{
		Name:        "update_task",
		Description: "Partially update an existing task (title, block, date, note, tags, done, reminderTime, deadline, noRollover).",
		InputSchema: objSchema(map[string]any{
			"id":           strProp("Task ID to update."),
			"title":        strProp("New title."),
			"block":        strProp("New block ID or name."),
			"date":         strProp("New YYYY-MM-DD date."),
			"note":         strProp("New note."),
			"done":         boolProp("Completion state."),
			"tags":         strArrayProp("Replacement tags list."),
			"reminderTime": strProp("Reminder time HH:MM (pass '' to clear)."),
			"deadline":     boolProp("Set or clear DDL flag."),
			"noRollover":   boolProp("Set or clear noRollover flag."),
		}, "id"),
	}, func(raw json.RawMessage) (any, error) {
		var args struct {
			ID           string    `json:"id"`
			Title        *string   `json:"title"`
			Block        *string   `json:"block"`
			Date         *string   `json:"date"`
			Note         *string   `json:"note"`
			Done         *bool     `json:"done"`
			Tags         *[]string `json:"tags"`
			ReminderTime *string   `json:"reminderTime"`
			Deadline     *bool     `json:"deadline"`
			NoRollover   *bool     `json:"noRollover"`
		}
		if err := decodeArgs(raw, &args); err != nil {
			return nil, err
		}
		snap, err := s.client.Snapshot()
		if err != nil {
			return nil, err
		}
		var existing *model.Task
		for i := range snap.Tasks {
			if snap.Tasks[i].ID == args.ID {
				existing = &snap.Tasks[i]
				break
			}
		}
		if existing == nil {
			return nil, fmt.Errorf("未找到任务 %s", args.ID)
		}
		in := model.UpdateTaskInput{
			ID:           existing.ID,
			BlockID:      existing.BlockID,
			Date:         existing.Date,
			Title:        existing.Title,
			Note:         existing.Note,
			Done:         existing.Done,
			Tags:         existing.Tags,
			ReminderTime: existing.ReminderTime,
			NoRollover:   existing.NoRollover,
		}
		if args.Title != nil {
			in.Title = *args.Title
		}
		if args.Block != nil {
			bid, err := workspace.ResolveBlockID(snap, *args.Block)
			if err != nil {
				return nil, err
			}
			in.BlockID = bid
		}
		if args.Date != nil {
			in.Date = *args.Date
		}
		if args.Note != nil {
			in.Note = *args.Note
		}
		if args.Done != nil {
			in.Done = *args.Done
		}
		if args.Tags != nil {
			in.Tags = *args.Tags
		}
		if args.ReminderTime != nil {
			in.ReminderTime = *args.ReminderTime
		}
		if args.NoRollover != nil {
			in.NoRollover = *args.NoRollover
		}
		updated, err := s.client.UpdateTask(in)
		if err != nil {
			return nil, err
		}
		if args.Deadline != nil && updated.Deadline != *args.Deadline {
			updated, err = s.client.SetTaskDeadline(updated.ID, *args.Deadline)
			if err != nil {
				return nil, err
			}
		}
		return updated, nil
	})

	s.addTool(toolSchema{
		Name:        "toggle_task",
		Description: "Mark a task completed or incomplete. Pass explicit 'done' for idempotent updates, or omit to toggle.",
		InputSchema: objSchema(map[string]any{
			"id":   strProp("Task ID."),
			"done": boolProp("Optional explicit target done state."),
		}, "id"),
	}, func(raw json.RawMessage) (any, error) {
		var args struct {
			ID   string `json:"id"`
			Done *bool  `json:"done"`
		}
		if err := decodeArgs(raw, &args); err != nil {
			return nil, err
		}
		if args.Done != nil {
			snap, err := s.client.Snapshot()
			if err != nil {
				return nil, err
			}
			for _, t := range snap.Tasks {
				if t.ID == args.ID && t.Done == *args.Done {
					return t, nil
				}
			}
		}
		return s.client.ToggleTask(args.ID)
	})

	s.addTool(toolSchema{
		Name:        "delete_task",
		Description: "Delete a single task by ID.",
		InputSchema: objSchema(map[string]any{
			"id": strProp("Task ID to delete."),
		}, "id"),
	}, func(raw json.RawMessage) (any, error) {
		var args struct {
			ID string `json:"id"`
		}
		if err := decodeArgs(raw, &args); err != nil {
			return nil, err
		}
		if err := s.client.DeleteTask(args.ID); err != nil {
			return nil, err
		}
		return map[string]any{"deleted": true, "id": args.ID}, nil
	})

	s.addTool(toolSchema{
		Name:        "rollover_overdue_tasks",
		Description: "Move unfinished non-DDL tasks from earlier dates forward to today (or a specified date).",
		InputSchema: objSchema(map[string]any{
			"toDate": strProp("Optional target YYYY-MM-DD date (defaults to today)."),
		}),
	}, func(raw json.RawMessage) (any, error) {
		var args struct {
			ToDate string `json:"toDate"`
		}
		if err := decodeArgs(raw, &args); err != nil {
			return nil, err
		}
		moved, err := s.client.RolloverOverdue(args.ToDate)
		if err != nil {
			return nil, err
		}
		return map[string]int{"moved": moved}, nil
	})

	// ── Calendar & Day Marks ───────────────────────────────────────────────
	s.addTool(toolSchema{
		Name:        "list_calendar",
		Description: "List upcoming deadlines (DDLs) and calendar day marks (events/milestones/birthdays) across a date window.",
		InputSchema: objSchema(map[string]any{
			"days": intProp("Number of days ahead to include (default 14)."),
		}),
	}, func(raw json.RawMessage) (any, error) {
		var args struct {
			Days int `json:"days"`
		}
		if err := decodeArgs(raw, &args); err != nil {
			return nil, err
		}
		if args.Days <= 0 {
			args.Days = 14
		}
		snap, err := s.client.Snapshot()
		if err != nil {
			return nil, err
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
				if diff <= args.Days {
					ddls = append(ddls, workspace.UpcomingDeadline{Task: t, DaysLeft: diff})
				}
			}
		}
		sort.Slice(ddls, func(i, j int) bool { return ddls[i].DaysLeft < ddls[j].DaysLeft })
		var marks []workspace.UpcomingMark
		for _, m := range snap.DayMarks {
			for offset := 0; offset <= args.Days; offset++ {
				dateStr := todayMidnight.AddDate(0, 0, offset).Format("2006-01-02")
				if workspace.DayMarkMatchesDate(m, dateStr) {
					marks = append(marks, workspace.UpcomingMark{Date: dateStr, DaysLeft: offset, Mark: m})
					break
				}
			}
		}
		sort.Slice(marks, func(i, j int) bool { return marks[i].DaysLeft < marks[j].DaysLeft })
		if ddls == nil {
			ddls = []workspace.UpcomingDeadline{}
		}
		if marks == nil {
			marks = []workspace.UpcomingMark{}
		}
		return map[string]any{
			"deadlines": ddls,
			"dayMarks":  marks,
		}, nil
	})

	s.addTool(toolSchema{
		Name:        "upsert_day_mark",
		Description: "Create or edit a calendar event annotation (birthday, release day, milestone — not a checkbox task).",
		InputSchema: objSchema(map[string]any{
			"id":     strProp("Optional existing day mark ID to edit."),
			"date":   strProp("Date YYYY-MM-DD."),
			"title":  strProp("Event label."),
			"color":  strProp("Optional color key (rose, amber, sky, sage, violet, teal, coral, stone)."),
			"yearly": boolProp("Repeat every year on this month and day."),
		}, "date", "title"),
	}, func(raw json.RawMessage) (any, error) {
		var args struct {
			ID     string `json:"id"`
			Date   string `json:"date"`
			Title  string `json:"title"`
			Color  string `json:"color"`
			Yearly bool   `json:"yearly"`
		}
		if err := decodeArgs(raw, &args); err != nil {
			return nil, err
		}
		return s.client.UpsertDayMark(model.UpsertDayMarkInput{
			ID:     args.ID,
			Date:   args.Date,
			Title:  args.Title,
			Color:  model.ColorKey(args.Color),
			Yearly: args.Yearly,
		})
	})

	s.addTool(toolSchema{
		Name:        "delete_day_mark",
		Description: "Delete a calendar day mark by ID.",
		InputSchema: objSchema(map[string]any{
			"id": strProp("Day mark ID."),
		}, "id"),
	}, func(raw json.RawMessage) (any, error) {
		var args struct {
			ID string `json:"id"`
		}
		if err := decodeArgs(raw, &args); err != nil {
			return nil, err
		}
		if err := s.client.DeleteDayMark(args.ID); err != nil {
			return nil, err
		}
		return map[string]any{"deleted": true, "id": args.ID}, nil
	})

	// ── Quick Notes (随手记) ───────────────────────────────────────────────
	s.addTool(toolSchema{
		Name:        "list_notes",
		Description: "Search or list quick scratchpad notes (随手记).",
		InputSchema: objSchema(map[string]any{
			"query":      strProp("Optional case-insensitive substring search."),
			"tag":        strProp("Optional tag filter."),
			"pinnedOnly": boolProp("If true, return only pinned notes."),
			"limit":      intProp("Maximum items (default 30)."),
		}),
	}, func(raw json.RawMessage) (any, error) {
		var args struct {
			Query      string `json:"query"`
			Tag        string `json:"tag"`
			PinnedOnly bool   `json:"pinnedOnly"`
			Limit      int    `json:"limit"`
		}
		if err := decodeArgs(raw, &args); err != nil {
			return nil, err
		}
		snap, err := s.client.Snapshot()
		if err != nil {
			return nil, err
		}
		tagFilter := strings.ToLower(strings.TrimLeft(strings.TrimSpace(args.Tag), "#"))
		q := strings.ToLower(strings.TrimSpace(args.Query))
		out := make([]model.QuickNote, 0)
		for _, n := range snap.Notes {
			if args.PinnedOnly && !n.Pinned {
				continue
			}
			if tagFilter != "" && !hasTagIgnoreCase(n.Tags, tagFilter) {
				continue
			}
			if q != "" && !strings.Contains(strings.ToLower(n.Content+"\n"+strings.Join(n.Tags, " ")), q) {
				continue
			}
			out = append(out, n)
		}
		limit := args.Limit
		if limit <= 0 {
			limit = 30
		}
		if len(out) > limit {
			out = out[:limit]
		}
		return out, nil
	})

	s.addTool(toolSchema{
		Name:        "create_note",
		Description: "Add a quick note to the scratchpad (随手记). Inline #tags in content are extracted automatically.",
		InputSchema: objSchema(map[string]any{
			"content": strProp("Note text."),
			"tags":    strArrayProp("Optional additional tags."),
		}, "content"),
	}, func(raw json.RawMessage) (any, error) {
		var args struct {
			Content string   `json:"content"`
			Tags    []string `json:"tags"`
		}
		if err := decodeArgs(raw, &args); err != nil {
			return nil, err
		}
		return s.client.CreateNote(model.CreateNoteInput{
			Content: args.Content,
			Tags:    args.Tags,
		})
	})

	s.addTool(toolSchema{
		Name:        "update_note",
		Description: "Edit a quick note's content, tags, or pin status.",
		InputSchema: objSchema(map[string]any{
			"id":      strProp("Note ID."),
			"content": strProp("Optional updated content."),
			"tags":    strArrayProp("Optional updated tags."),
			"pinned":  boolProp("Optional pin state."),
		}, "id"),
	}, func(raw json.RawMessage) (any, error) {
		var args struct {
			ID      string    `json:"id"`
			Content *string   `json:"content"`
			Tags    *[]string `json:"tags"`
			Pinned  *bool     `json:"pinned"`
		}
		if err := decodeArgs(raw, &args); err != nil {
			return nil, err
		}
		snap, err := s.client.Snapshot()
		if err != nil {
			return nil, err
		}
		var existing *model.QuickNote
		for i := range snap.Notes {
			if snap.Notes[i].ID == args.ID {
				existing = &snap.Notes[i]
				break
			}
		}
		if existing == nil {
			return nil, fmt.Errorf("未找到随手记 %s", args.ID)
		}
		in := model.UpdateNoteInput{
			ID:      existing.ID,
			Content: existing.Content,
			Tags:    existing.Tags,
			Pinned:  existing.Pinned,
		}
		if args.Content != nil {
			in.Content = *args.Content
		}
		if args.Tags != nil {
			in.Tags = *args.Tags
		}
		if args.Pinned != nil {
			in.Pinned = *args.Pinned
		}
		return s.client.UpdateNote(in)
	})

	s.addTool(toolSchema{
		Name:        "delete_note",
		Description: "Delete a single quick note by ID.",
		InputSchema: objSchema(map[string]any{
			"id": strProp("Note ID."),
		}, "id"),
	}, func(raw json.RawMessage) (any, error) {
		var args struct {
			ID string `json:"id"`
		}
		if err := decodeArgs(raw, &args); err != nil {
			return nil, err
		}
		if err := s.client.DeleteNote(args.ID); err != nil {
			return nil, err
		}
		return map[string]any{"deleted": true, "id": args.ID}, nil
	})

	s.addTool(toolSchema{
		Name:        "convert_note_to_task",
		Description: "Convert a quick note into a daily task inside a color block.",
		InputSchema: objSchema(map[string]any{
			"noteId":       strProp("Source quick note ID."),
			"block":        strProp("Target color block ID or name."),
			"date":         strProp("Target date YYYY-MM-DD (defaults to today)."),
			"reminderTime": strProp("Optional HH:MM reminder."),
			"deleteNote":   boolProp("If true, delete the source note after conversion."),
		}, "noteId"),
	}, func(raw json.RawMessage) (any, error) {
		var args struct {
			NoteID       string `json:"noteId"`
			Block        string `json:"block"`
			Date         string `json:"date"`
			ReminderTime string `json:"reminderTime"`
			DeleteNote   bool   `json:"deleteNote"`
		}
		if err := decodeArgs(raw, &args); err != nil {
			return nil, err
		}
		snap, err := s.client.Snapshot()
		if err != nil {
			return nil, err
		}
		blockID, err := workspace.ResolveBlockID(snap, args.Block)
		if err != nil {
			return nil, err
		}
		date := strings.TrimSpace(args.Date)
		if date == "" {
			date = time.Now().Format("2006-01-02")
		}
		return s.client.ConvertNoteToTask(model.ConvertNoteInput{
			NoteID:       args.NoteID,
			BlockID:      blockID,
			Date:         date,
			ReminderTime: args.ReminderTime,
			DeleteNote:   args.DeleteNote,
		})
	})

	// ── Inspirations & Architecture Diagrams (灵感集与图解) ─────────────────
	s.addTool(toolSchema{
		Name:        "list_inspirations",
		Description: "Search and list inspirations and architecture diagram sets (including resolved local media paths for diagrams and sub-diagrams).",
		InputSchema: objSchema(map[string]any{
			"query":  strProp("Optional search query across title, note, URL, tags, and sub-diagram captions."),
			"kind":   strProp("Optional kind filter: all, image (图解), github, x, link, text."),
			"status": strProp("Optional status filter: all, todo (想试试), tried (已试过)."),
			"tag":    strProp("Optional tag filter."),
			"limit":  intProp("Maximum items (default 30)."),
		}),
	}, func(raw json.RawMessage) (any, error) {
		var args struct {
			Query  string `json:"query"`
			Kind   string `json:"kind"`
			Status string `json:"status"`
			Tag    string `json:"tag"`
			Limit  int    `json:"limit"`
		}
		if err := decodeArgs(raw, &args); err != nil {
			return nil, err
		}
		snap, err := s.client.Snapshot()
		if err != nil {
			return nil, err
		}
		kind := strings.ToLower(strings.TrimSpace(args.Kind))
		status := strings.ToLower(strings.TrimSpace(args.Status))
		tagFilter := strings.ToLower(strings.TrimLeft(strings.TrimSpace(args.Tag), "#"))
		q := strings.ToLower(strings.TrimSpace(args.Query))

		filtered := make([]model.Inspiration, 0)
		for _, insp := range snap.Inspirations {
			if kind != "" && kind != "all" && string(insp.Kind) != kind {
				continue
			}
			if status == "todo" && insp.Tried {
				continue
			}
			if status == "tried" && !insp.Tried {
				continue
			}
			if tagFilter != "" && !hasTagIgnoreCase(insp.Tags, tagFilter) {
				continue
			}
			if q != "" {
				var caps []string
				for _, img := range insp.Images {
					if img.Caption != "" {
						caps = append(caps, img.Caption)
					}
				}
				hay := strings.ToLower(strings.Join([]string{
					insp.URL, insp.Note, strings.Join(insp.Tags, " "),
					insp.Preview.Title, insp.Preview.Description,
					insp.Preview.AuthorName, insp.Preview.AuthorHandle,
					strings.Join(caps, " "),
				}, "\n"))
				if !strings.Contains(hay, q) {
					continue
				}
			}
			filtered = append(filtered, insp)
		}
		limit := args.Limit
		if limit <= 0 {
			limit = 30
		}
		if len(filtered) > limit {
			filtered = filtered[:limit]
		}
		return s.enrichInspirations(filtered), nil
	})

	s.addTool(toolSchema{
		Name:        "save_inspiration",
		Description: "Save a URL (GitHub repo, X post, web article) with optional note and #tags, or a plain text idea. Automatically fetches link previews when the desktop app is running.",
		InputSchema: objSchema(map[string]any{
			"text": strProp("Link and/or personal note, e.g. 'https://github.com/org/repo 值得参考 #架构'."),
			"tags": strArrayProp("Optional additional tags."),
		}, "text"),
	}, func(raw json.RawMessage) (any, error) {
		var args struct {
			Text string   `json:"text"`
			Tags []string `json:"tags"`
		}
		if err := decodeArgs(raw, &args); err != nil {
			return nil, err
		}
		return s.client.CreateInspiration(model.CreateInspirationInput{
			Text: args.Text,
			Tags: args.Tags,
		})
	})

	s.addTool(toolSchema{
		Name:        "save_diagram",
		Description: "Save one or more local image files (PNG/JPG/WebP/GIF/SVG/AVIF) as a new architecture diagram card. When multiple files are provided, the first is the cover and the rest become sub-diagrams.",
		InputSchema: objSchema(map[string]any{
			"files":    strArrayProp("Absolute local paths to image file(s)."),
			"captions": strArrayProp("Optional per-image captions matching files order."),
			"note":     strProp("Optional overall note describing this architecture diagram (supports #tags)."),
			"url":      strProp("Optional source URL where the diagram came from."),
			"tags":     strArrayProp("Optional tags."),
		}, "files"),
	}, func(raw json.RawMessage) (any, error) {
		var args workspace.SaveDiagramFilesInput
		if err := decodeArgs(raw, &args); err != nil {
			return nil, err
		}
		insp, err := s.client.SaveDiagramFiles(args)
		if err != nil {
			return nil, err
		}
		return s.enrichInspirations([]model.Inspiration{insp})[0], nil
	})

	s.addTool(toolSchema{
		Name:        "add_diagram_sub_images",
		Description: "Append one or more local image files as sub-diagrams under an existing diagram card.",
		InputSchema: objSchema(map[string]any{
			"inspirationId": strProp("Existing diagram inspiration ID."),
			"files":         strArrayProp("Absolute local paths to sub-diagram image file(s)."),
			"captions":      strArrayProp("Optional captions matching files order."),
		}, "inspirationId", "files"),
	}, func(raw json.RawMessage) (any, error) {
		var args workspace.AddSubImageFilesInput
		if err := decodeArgs(raw, &args); err != nil {
			return nil, err
		}
		insp, err := s.client.AddSubImageFiles(args)
		if err != nil {
			return nil, err
		}
		return s.enrichInspirations([]model.Inspiration{insp})[0], nil
	})

	s.addTool(toolSchema{
		Name:        "update_inspiration",
		Description: "Update an inspiration or diagram card's note, tags, pin state, or tried status.",
		InputSchema: objSchema(map[string]any{
			"id":     strProp("Inspiration ID."),
			"note":   strProp("Optional updated note."),
			"tags":   strArrayProp("Optional updated tags."),
			"pinned": boolProp("Optional pin state."),
			"tried":  boolProp("Optional tried state (已试过)."),
		}, "id"),
	}, func(raw json.RawMessage) (any, error) {
		var args struct {
			ID     string    `json:"id"`
			Note   *string   `json:"note"`
			Tags   *[]string `json:"tags"`
			Pinned *bool     `json:"pinned"`
			Tried  *bool     `json:"tried"`
		}
		if err := decodeArgs(raw, &args); err != nil {
			return nil, err
		}
		snap, err := s.client.Snapshot()
		if err != nil {
			return nil, err
		}
		var existing *model.Inspiration
		for i := range snap.Inspirations {
			if snap.Inspirations[i].ID == args.ID {
				existing = &snap.Inspirations[i]
				break
			}
		}
		if existing == nil {
			return nil, fmt.Errorf("未找到灵感 %s", args.ID)
		}
		in := model.UpdateInspirationInput{
			ID:     existing.ID,
			Note:   existing.Note,
			Tags:   existing.Tags,
			Pinned: existing.Pinned,
			Tried:  existing.Tried,
		}
		if args.Note != nil {
			in.Note = *args.Note
		}
		if args.Tags != nil {
			in.Tags = *args.Tags
		}
		if args.Pinned != nil {
			in.Pinned = *args.Pinned
		}
		if args.Tried != nil {
			in.Tried = *args.Tried
		}
		return s.client.UpdateInspiration(in)
	})

	s.addTool(toolSchema{
		Name:        "delete_inspiration",
		Description: "Delete an inspiration/diagram card (or delete one specific sub-diagram when imageId is provided).",
		InputSchema: objSchema(map[string]any{
			"id":      strProp("Inspiration ID."),
			"imageId": strProp("Optional sub-diagram ID to remove just that figure instead of the entire card."),
		}, "id"),
	}, func(raw json.RawMessage) (any, error) {
		var args struct {
			ID      string `json:"id"`
			ImageID string `json:"imageId"`
		}
		if err := decodeArgs(raw, &args); err != nil {
			return nil, err
		}
		if strings.TrimSpace(args.ImageID) != "" {
			return s.client.RemoveInspirationImage(args.ID, args.ImageID)
		}
		if err := s.client.DeleteInspiration(args.ID); err != nil {
			return nil, err
		}
		return map[string]any{"deleted": true, "id": args.ID}, nil
	})

	// ── Prompt Library ─────────────────────────────────────────────────────
	s.addTool(toolSchema{
		Name:        "list_prompts",
		Description: "Search and list reusable prompts from the Prompt Library along with detected {{variable}} definitions.",
		InputSchema: objSchema(map[string]any{
			"query": strProp("Optional search query matching title, description, content, or tags."),
			"tag":   strProp("Optional tag filter."),
			"sort":  strProp("Sort mode: 'popular' (default, pinned -> useCount) or 'recent' (pinned -> updatedAt)."),
			"limit": intProp("Maximum items (default 30)."),
		}),
	}, func(raw json.RawMessage) (any, error) {
		var args struct {
			Query string `json:"query"`
			Tag   string `json:"tag"`
			Sort  string `json:"sort"`
			Limit int    `json:"limit"`
		}
		if err := decodeArgs(raw, &args); err != nil {
			return nil, err
		}
		snap, err := s.client.Snapshot()
		if err != nil {
			return nil, err
		}
		tagFilter := strings.ToLower(strings.TrimLeft(strings.TrimSpace(args.Tag), "#"))
		q := strings.ToLower(strings.TrimSpace(args.Query))
		filtered := make([]model.Prompt, 0)
		for _, p := range snap.Prompts {
			if tagFilter != "" && !hasTagIgnoreCase(p.Tags, tagFilter) {
				continue
			}
			if q != "" {
				hay := strings.ToLower(strings.Join([]string{
					p.Title, p.Description, p.Content, p.SourceURL, strings.Join(p.Tags, " "),
				}, "\n"))
				if !strings.Contains(hay, q) {
					continue
				}
			}
			filtered = append(filtered, p)
		}
		mode := strings.ToLower(strings.TrimSpace(args.Sort))
		sort.Slice(filtered, func(i, j int) bool {
			if filtered[i].Pinned != filtered[j].Pinned {
				return filtered[i].Pinned
			}
			if mode != "recent" && filtered[i].UseCount != filtered[j].UseCount {
				return filtered[i].UseCount > filtered[j].UseCount
			}
			return filtered[i].UpdatedAt > filtered[j].UpdatedAt
		})
		limit := args.Limit
		if limit <= 0 {
			limit = 30
		}
		if len(filtered) > limit {
			filtered = filtered[:limit]
		}
		return s.enrichPrompts(filtered), nil
	})

	s.addTool(toolSchema{
		Name:        "get_and_render_prompt",
		Description: "Fetch a saved prompt by ID or title query, optionally substitute {{var}} / {{var:default}} placeholders, and record usage.",
		InputSchema: objSchema(map[string]any{
			"idOrQuery": strProp("Prompt ID, exact title, or title substring."),
			"variables": map[string]any{
				"type":                 "object",
				"additionalProperties": map[string]any{"type": "string"},
				"description":          "Optional key-value map for substituting {{var}} placeholders.",
			},
			"recordUse": boolProp("If true (default when variables are provided), increment the prompt's useCount."),
		}, "idOrQuery"),
	}, func(raw json.RawMessage) (any, error) {
		var args struct {
			IDOrQuery string            `json:"idOrQuery"`
			Variables map[string]string `json:"variables"`
			RecordUse *bool             `json:"recordUse"`
		}
		if err := decodeArgs(raw, &args); err != nil {
			return nil, err
		}
		snap, err := s.client.Snapshot()
		if err != nil {
			return nil, err
		}
		p, ok := workspace.FindPrompt(snap.Prompts, args.IDOrQuery)
		if !ok {
			return nil, fmt.Errorf("未找到匹配的 Prompt: %q", args.IDOrQuery)
		}
		shouldRecord := len(args.Variables) > 0
		if args.RecordUse != nil {
			shouldRecord = *args.RecordUse
		}
		if shouldRecord {
			if updated, err := s.client.RecordPromptUse(p.ID); err == nil {
				p = updated
			}
		}
		return map[string]any{
			"prompt":    p,
			"variables": workspace.ExtractPromptVars(p.Content),
			"rendered":  workspace.RenderPrompt(p.Content, args.Variables),
		}, nil
	})

	s.addTool(toolSchema{
		Name:        "save_prompt",
		Description: "Create a new prompt or update an existing prompt (when 'id' is provided) in the Prompt Library.",
		InputSchema: objSchema(map[string]any{
			"id":          strProp("Optional prompt ID; omit to create a new prompt."),
			"title":       strProp("Prompt title (optional when creating; defaults to first line of content)."),
			"content":     strProp("Prompt body text; supports {{var}} and {{var:default}} placeholders and Markdown headings."),
			"description": strProp("Optional usage scenario / model note."),
			"sourceUrl":   strProp("Optional source URL."),
			"tags":        strArrayProp("Optional tags (without '#')."),
			"pinned":      boolProp("Optional pin state (used when updating)."),
		}, "content"),
	}, func(raw json.RawMessage) (any, error) {
		var args struct {
			ID          string    `json:"id"`
			Title       *string   `json:"title"`
			Content     string    `json:"content"`
			Description *string   `json:"description"`
			SourceURL   *string   `json:"sourceUrl"`
			Tags        *[]string `json:"tags"`
			Pinned      *bool     `json:"pinned"`
		}
		if err := decodeArgs(raw, &args); err != nil {
			return nil, err
		}
		if strings.TrimSpace(args.ID) == "" {
			in := model.CreatePromptInput{Content: args.Content}
			if args.Title != nil {
				in.Title = *args.Title
			}
			if args.Description != nil {
				in.Description = *args.Description
			}
			if args.SourceURL != nil {
				in.SourceURL = *args.SourceURL
			}
			if args.Tags != nil {
				in.Tags = *args.Tags
			}
			created, err := s.client.CreatePrompt(in)
			if err != nil {
				return nil, err
			}
			return s.enrichPrompts([]model.Prompt{created})[0], nil
		}
		snap, err := s.client.Snapshot()
		if err != nil {
			return nil, err
		}
		var existing *model.Prompt
		for i := range snap.Prompts {
			if snap.Prompts[i].ID == args.ID {
				existing = &snap.Prompts[i]
				break
			}
		}
		if existing == nil {
			return nil, fmt.Errorf("未找到 Prompt %s", args.ID)
		}
		in := model.UpdatePromptInput{
			ID:          existing.ID,
			Title:       existing.Title,
			Content:     args.Content,
			Description: existing.Description,
			SourceURL:   existing.SourceURL,
			Tags:        existing.Tags,
			Pinned:      existing.Pinned,
		}
		if args.Title != nil {
			in.Title = *args.Title
		}
		if args.Description != nil {
			in.Description = *args.Description
		}
		if args.SourceURL != nil {
			in.SourceURL = *args.SourceURL
		}
		if args.Tags != nil {
			in.Tags = *args.Tags
		}
		if args.Pinned != nil {
			in.Pinned = *args.Pinned
		}
		updated, err := s.client.UpdatePrompt(in)
		if err != nil {
			return nil, err
		}
		return s.enrichPrompts([]model.Prompt{updated})[0], nil
	})

	s.addTool(toolSchema{
		Name:        "delete_prompt",
		Description: "Delete a single prompt by ID.",
		InputSchema: objSchema(map[string]any{
			"id": strProp("Prompt ID."),
		}, "id"),
	}, func(raw json.RawMessage) (any, error) {
		var args struct {
			ID string `json:"id"`
		}
		if err := decodeArgs(raw, &args); err != nil {
			return nil, err
		}
		if err := s.client.DeletePrompt(args.ID); err != nil {
			return nil, err
		}
		return map[string]any{"deleted": true, "id": args.ID}, nil
	})

	// ── Tag Reminders ──────────────────────────────────────────────────────
	s.addTool(toolSchema{
		Name:        "list_reminders",
		Description: "List configured #tag scheduled reminder rules.",
		InputSchema: objSchema(map[string]any{}),
	}, func(json.RawMessage) (any, error) {
		snap, err := s.client.Snapshot()
		if err != nil {
			return nil, err
		}
		return snap.TagReminders, nil
	})

	s.addTool(toolSchema{
		Name:        "upsert_reminder",
		Description: "Create or update a #tag scheduled reminder rule.",
		InputSchema: objSchema(map[string]any{
			"id":           strProp("Optional existing reminder ID to edit."),
			"tag":          strProp("Tag name (without '#')."),
			"time":         strProp("24-hour HH:MM trigger time."),
			"repeat":       strProp("Cadence: 'daily', 'weekdays', 'custom', or 'once'."),
			"daysOfWeek":   map[string]any{"type": "array", "items": map[string]any{"type": "integer"}, "description": "0=Sun..6=Sat when repeat=='custom'."},
			"onceDate":     strProp("YYYY-MM-DD when repeat=='once'."),
			"onlyWhenOpen": boolProp("Skip firing if no open tasks match tag."),
			"message":      strProp("Optional custom reminder body."),
			"enabled":      boolProp("Whether enabled (defaults to true)."),
		}, "tag", "time", "repeat"),
	}, func(raw json.RawMessage) (any, error) {
		var args struct {
			ID           string `json:"id"`
			Tag          string `json:"tag"`
			Time         string `json:"time"`
			Repeat       string `json:"repeat"`
			DaysOfWeek   []int  `json:"daysOfWeek"`
			OnceDate     string `json:"onceDate"`
			OnlyWhenOpen bool   `json:"onlyWhenOpen"`
			Message      string `json:"message"`
			Enabled      *bool  `json:"enabled"`
		}
		if err := decodeArgs(raw, &args); err != nil {
			return nil, err
		}
		enabled := true
		if args.Enabled != nil {
			enabled = *args.Enabled
		}
		return s.client.UpsertTagReminder(model.UpsertTagReminderInput{
			ID:           args.ID,
			Tag:          args.Tag,
			Time:         args.Time,
			Repeat:       model.RepeatType(args.Repeat),
			DaysOfWeek:   args.DaysOfWeek,
			OnceDate:     args.OnceDate,
			OnlyWhenOpen: args.OnlyWhenOpen,
			Message:      args.Message,
			Enabled:      enabled,
		})
	})

	s.addTool(toolSchema{
		Name:        "delete_reminder",
		Description: "Delete a #tag reminder rule by ID.",
		InputSchema: objSchema(map[string]any{
			"id": strProp("Reminder ID."),
		}, "id"),
	}, func(raw json.RawMessage) (any, error) {
		var args struct {
			ID string `json:"id"`
		}
		if err := decodeArgs(raw, &args); err != nil {
			return nil, err
		}
		if err := s.client.DeleteTagReminder(args.ID); err != nil {
			return nil, err
		}
		return map[string]any{"deleted": true, "id": args.ID}, nil
	})
}

func hasTagIgnoreCase(tags []string, targetLower string) bool {
	for _, t := range tags {
		if strings.ToLower(t) == targetLower {
			return true
		}
	}
	return false
}
