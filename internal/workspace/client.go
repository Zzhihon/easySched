package workspace

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"sort"
	"strings"
	"time"

	"schednautix/internal/ipc"
	"schednautix/internal/linkpreview"
	"schednautix/internal/model"
	"schednautix/internal/store"
)

// Client talks to SchedNautix via live GUI IPC when the desktop app is running,
// and transparently falls back to file-locked direct access to data.json when offline.
type Client struct {
	dataDir string
	ipc     *ipc.Client
}

// NewClient constructs a workspace client targeting dataDir.
func NewClient(dataDir string) *Client {
	return &Client{
		dataDir: dataDir,
		ipc:     ipc.NewClient(ipc.SocketPath(dataDir)),
	}
}

// DataDir returns the resolved user data directory containing data.json and media/.
func (c *Client) DataDir() string { return c.dataDir }

// DataPath returns the path to data.json.
func (c *Client) DataPath() string { return filepath.Join(c.dataDir, "data.json") }

// MediaDir returns the local media cache directory.
func (c *Client) MediaDir() string { return filepath.Join(c.dataDir, "media") }

// SocketPath returns the IPC Unix socket path.
func (c *Client) SocketPath() string { return ipc.SocketPath(c.dataDir) }

// MediaAbsPath resolves a cached media filename to its absolute local path if valid.
func (c *Client) MediaAbsPath(file string) string {
	mc := &linkpreview.MediaCache{Dir: c.MediaDir()}
	if p, ok := mc.Path(file); ok {
		return p
	}
	return ""
}

// PingLive checks whether a live SchedNautix GUI instance is reachable via IPC.
func (c *Client) PingLive() (ipc.PingInfo, bool) {
	info, err := c.ipc.Ping()
	if err != nil {
		return ipc.PingInfo{}, false
	}
	return info, true
}

// Call dispatches an RPC method to the live GUI if running, else executes offline
// under an exclusive file lock against data.json.
func (c *Client) Call(method string, params any, out any) error {
	err := c.ipc.Call(method, params, out)
	if err == nil {
		return nil
	}
	if !errors.Is(err, ipc.ErrUnavailable) {
		return err
	}
	return c.callDirect(method, params, out)
}

func (c *Client) callDirect(method string, params any, out any) error {
	if err := os.MkdirAll(c.dataDir, 0o755); err != nil {
		return fmt.Errorf("prepare data dir: %w", err)
	}
	lock, err := acquireFileLock(filepath.Join(c.dataDir, "data.lock"))
	if err != nil {
		return fmt.Errorf("acquire workspace lock: %w", err)
	}
	defer lock.Release()

	st, err := store.Open(c.DataPath())
	if err != nil {
		return fmt.Errorf("open workspace store: %w", err)
	}
	svc := &Service{
		Store: st,
		Media: &linkpreview.MediaCache{Dir: c.MediaDir()},
	}
	var rawParams json.RawMessage
	if params != nil {
		b, err := json.Marshal(params)
		if err != nil {
			return err
		}
		rawParams = b
	}
	res, err := svc.Dispatch(method, rawParams)
	if err != nil {
		return err
	}
	if out != nil && res != nil {
		b, err := json.Marshal(res)
		if err != nil {
			return err
		}
		if err := json.Unmarshal(b, out); err != nil {
			return err
		}
	}
	return nil
}

// Typed convenience methods

func (c *Client) Snapshot() (model.WorkspaceSnapshot, error) {
	var snap model.WorkspaceSnapshot
	err := c.Call(MethodSnapshot, nil, &snap)
	return snap, err
}

func (c *Client) CreateBlock(in model.CreateBlockInput) (model.ProjectBlock, error) {
	var out model.ProjectBlock
	err := c.Call(MethodCreateBlock, in, &out)
	return out, err
}

func (c *Client) UpdateBlock(in model.UpdateBlockInput) (model.ProjectBlock, error) {
	var out model.ProjectBlock
	err := c.Call(MethodUpdateBlock, in, &out)
	return out, err
}

func (c *Client) DeleteBlock(blockID, moveToBlockID string) error {
	return c.Call(MethodDeleteBlock, DeleteBlockParam{BlockID: blockID, MoveToBlockID: moveToBlockID}, nil)
}

func (c *Client) CreateTask(in model.CreateTaskInput) (model.Task, error) {
	var out model.Task
	err := c.Call(MethodCreateTask, in, &out)
	return out, err
}

func (c *Client) UpdateTask(in model.UpdateTaskInput) (model.Task, error) {
	var out model.Task
	err := c.Call(MethodUpdateTask, in, &out)
	return out, err
}

func (c *Client) ToggleTask(id string) (model.Task, error) {
	var out model.Task
	err := c.Call(MethodToggleTask, IDParam{ID: id}, &out)
	return out, err
}

func (c *Client) SetTaskDeadline(id string, deadline bool) (model.Task, error) {
	var out model.Task
	err := c.Call(MethodSetTaskDeadline, SetTaskDeadlineParam{ID: id, Deadline: deadline}, &out)
	return out, err
}

func (c *Client) DeleteTask(id string) error {
	return c.Call(MethodDeleteTask, IDParam{ID: id}, nil)
}

func (c *Client) MoveTaskToToday(id string) (model.Task, error) {
	var out model.Task
	err := c.Call(MethodMoveTaskToToday, IDParam{ID: id}, &out)
	return out, err
}

func (c *Client) RolloverOverdue(toDate string) (int, error) {
	var out struct {
		Moved int `json:"moved"`
	}
	err := c.Call(MethodRolloverOverdue, RolloverParam{ToDate: toDate}, &out)
	return out.Moved, err
}

func (c *Client) UpsertDayMark(in model.UpsertDayMarkInput) (model.DayMark, error) {
	var out model.DayMark
	err := c.Call(MethodUpsertDayMark, in, &out)
	return out, err
}

func (c *Client) DeleteDayMark(id string) error {
	return c.Call(MethodDeleteDayMark, IDParam{ID: id}, nil)
}

func (c *Client) CreateNote(in model.CreateNoteInput) (model.QuickNote, error) {
	var out model.QuickNote
	err := c.Call(MethodCreateNote, in, &out)
	return out, err
}

func (c *Client) UpdateNote(in model.UpdateNoteInput) (model.QuickNote, error) {
	var out model.QuickNote
	err := c.Call(MethodUpdateNote, in, &out)
	return out, err
}

func (c *Client) TogglePinNote(id string) (model.QuickNote, error) {
	var out model.QuickNote
	err := c.Call(MethodTogglePinNote, IDParam{ID: id}, &out)
	return out, err
}

func (c *Client) DeleteNote(id string) error {
	return c.Call(MethodDeleteNote, IDParam{ID: id}, nil)
}

func (c *Client) ConvertNoteToTask(in model.ConvertNoteInput) (model.Task, error) {
	var out model.Task
	err := c.Call(MethodConvertNoteToTask, in, &out)
	return out, err
}

func (c *Client) CreateInspiration(in model.CreateInspirationInput) (model.CreateInspirationResult, error) {
	var out model.CreateInspirationResult
	err := c.Call(MethodCreateInspiration, in, &out)
	return out, err
}

func (c *Client) SaveDiagramFiles(in SaveDiagramFilesInput) (model.Inspiration, error) {
	var out model.Inspiration
	err := c.Call(MethodSaveDiagramFiles, in, &out)
	return out, err
}

func (c *Client) AddSubImageFiles(in AddSubImageFilesInput) (model.Inspiration, error) {
	var out model.Inspiration
	err := c.Call(MethodAddSubImageFiles, in, &out)
	return out, err
}

func (c *Client) UpdateInspiration(in model.UpdateInspirationInput) (model.Inspiration, error) {
	var out model.Inspiration
	err := c.Call(MethodUpdateInspiration, in, &out)
	return out, err
}

func (c *Client) UpdateInspirationImage(in model.UpdateInspirationImageInput) (model.Inspiration, error) {
	var out model.Inspiration
	err := c.Call(MethodUpdateInspirationImage, in, &out)
	return out, err
}

func (c *Client) SetInspirationCoverImage(inspirationID, imageID string) (model.Inspiration, error) {
	var out model.Inspiration
	err := c.Call(MethodSetInspirationCover, ImageTargetParam{InspirationID: inspirationID, ImageID: imageID}, &out)
	return out, err
}

func (c *Client) RemoveInspirationImage(inspirationID, imageID string) (model.Inspiration, error) {
	var out model.Inspiration
	err := c.Call(MethodRemoveInspirationImage, ImageTargetParam{InspirationID: inspirationID, ImageID: imageID}, &out)
	return out, err
}

func (c *Client) DeleteInspiration(id string) error {
	return c.Call(MethodDeleteInspiration, IDParam{ID: id}, nil)
}

func (c *Client) ConvertInspirationToTask(in model.ConvertInspirationInput) (model.Task, error) {
	var out model.Task
	err := c.Call(MethodConvertInspirationTask, in, &out)
	return out, err
}

func (c *Client) CreatePrompt(in model.CreatePromptInput) (model.Prompt, error) {
	var out model.Prompt
	err := c.Call(MethodCreatePrompt, in, &out)
	return out, err
}

func (c *Client) UpdatePrompt(in model.UpdatePromptInput) (model.Prompt, error) {
	var out model.Prompt
	err := c.Call(MethodUpdatePrompt, in, &out)
	return out, err
}

func (c *Client) TogglePinPrompt(id string) (model.Prompt, error) {
	var out model.Prompt
	err := c.Call(MethodTogglePinPrompt, IDParam{ID: id}, &out)
	return out, err
}

func (c *Client) RecordPromptUse(id string) (model.Prompt, error) {
	var out model.Prompt
	err := c.Call(MethodRecordPromptUse, IDParam{ID: id}, &out)
	return out, err
}

func (c *Client) DeletePrompt(id string) error {
	return c.Call(MethodDeletePrompt, IDParam{ID: id}, nil)
}

func (c *Client) ConvertNoteToEssay(noteID string) (model.Essay, error) {
	var out model.Essay
	err := c.Call(MethodConvertNoteToEssay, IDParam{ID: noteID}, &out)
	return out, err
}

func (c *Client) CreateEssay(in model.CreateEssayInput) (model.Essay, error) {
	var out model.Essay
	err := c.Call(MethodCreateEssay, in, &out)
	return out, err
}

// UpdateEssay saves an essay's text; an essay changed since in.BaseRevision is an error.
func (c *Client) UpdateEssay(in model.UpdateEssayInput) (model.Essay, error) {
	var out model.UpdateEssayResult
	if err := c.Call(MethodUpdateEssay, in, &out); err != nil {
		return model.Essay{}, err
	}
	if out.Conflict {
		return model.Essay{}, fmt.Errorf("随笔已被修改（当前 revision %d，提交基于 %d），请重新读取后再保存", out.Essay.Revision, in.BaseRevision)
	}
	return out.Essay, nil
}

func (c *Client) TogglePinEssay(id string) (model.Essay, error) {
	var out model.Essay
	err := c.Call(MethodTogglePinEssay, IDParam{ID: id}, &out)
	return out, err
}

func (c *Client) DeleteEssay(id string) error {
	return c.Call(MethodDeleteEssay, IDParam{ID: id}, nil)
}

func (c *Client) AddEssayMaterial(in model.AddEssayMaterialInput) (model.Essay, error) {
	var out model.Essay
	err := c.Call(MethodAddEssayMaterial, in, &out)
	return out, err
}

func (c *Client) UpdateEssayMaterial(in model.UpdateEssayMaterialInput) (model.Essay, error) {
	var out model.Essay
	err := c.Call(MethodUpdateEssayMaterial, in, &out)
	return out, err
}

func (c *Client) SetEssayMaterialUsed(in EssayMaterialUsedParam) (model.Essay, error) {
	var out model.Essay
	err := c.Call(MethodSetEssayMaterialUsed, in, &out)
	return out, err
}

func (c *Client) UpsertTagReminder(in model.UpsertTagReminderInput) (model.TagReminder, error) {
	var out model.TagReminder
	err := c.Call(MethodUpsertTagReminder, in, &out)
	return out, err
}

func (c *Client) ToggleTagReminder(id string, enabled bool) (model.TagReminder, error) {
	var out model.TagReminder
	err := c.Call(MethodToggleTagReminder, ToggleReminderParam{ID: id, Enabled: enabled}, &out)
	return out, err
}

func (c *Client) DeleteTagReminder(id string) error {
	return c.Call(MethodDeleteTagReminder, IDParam{ID: id}, nil)
}

func (c *Client) OpenMainWindow(target model.FocusTarget) error {
	return c.ipc.Call(MethodOpenMainWindow, target, nil)
}

func (c *Client) ShowQuickPanel() error {
	return c.ipc.Call(MethodShowQuickPanel, nil, nil)
}

// Shared lookup & view-model helpers (used by both CLI and MCP)

// ResolveBlockID accepts either a block ID, a case-insensitive block name, or "" (first block).
func ResolveBlockID(snap model.WorkspaceSnapshot, idOrName string) (string, error) {
	blocks := SortedBlocks(snap.Blocks)
	if len(blocks) == 0 {
		return "", errors.New("工作区里还没有色块分区")
	}
	q := strings.TrimSpace(idOrName)
	if q == "" {
		return blocks[0].ID, nil
	}
	for _, b := range blocks {
		if b.ID == q {
			return b.ID, nil
		}
	}
	for _, b := range blocks {
		if strings.EqualFold(b.Name, q) {
			return b.ID, nil
		}
	}
	for _, b := range blocks {
		if strings.Contains(strings.ToLower(b.Name), strings.ToLower(q)) {
			return b.ID, nil
		}
	}
	return "", fmt.Errorf("未找到名为 %q 的色块分区", q)
}

// SortedBlocks returns project blocks ordered by their Order field.
func SortedBlocks(in []model.ProjectBlock) []model.ProjectBlock {
	out := slices.Clone(in)
	sort.Slice(out, func(i, j int) bool { return out[i].Order < out[j].Order })
	return out
}

// BlockNameMap returns blockID -> blockName lookup map.
func BlockNameMap(blocks []model.ProjectBlock) map[string]string {
	m := make(map[string]string, len(blocks))
	for _, b := range blocks {
		m[b.ID] = b.Name
	}
	return m
}

// FindPrompt resolves a prompt by exact ID, exact title (case-insensitive), or substring match.
func FindPrompt(prompts []model.Prompt, idOrQuery string) (model.Prompt, bool) {
	q := strings.TrimSpace(idOrQuery)
	if q == "" {
		return model.Prompt{}, false
	}
	for _, p := range prompts {
		if p.ID == q {
			return p, true
		}
	}
	for _, p := range prompts {
		if strings.EqualFold(p.Title, q) {
			return p, true
		}
	}
	lower := strings.ToLower(q)
	for _, p := range prompts {
		if strings.Contains(strings.ToLower(p.Title), lower) ||
			strings.Contains(strings.ToLower(p.Description), lower) {
			return p, true
		}
	}
	return model.Prompt{}, false
}

// BlockTasks groups tasks under their color block for TodaySummary output.
type BlockTasks struct {
	Block model.ProjectBlock `json:"block"`
	Tasks []model.Task       `json:"tasks"`
}

// UpcomingDeadline represents an overdue or soon-due DDL task.
type UpcomingDeadline struct {
	Task     model.Task `json:"task"`
	DaysLeft int        `json:"daysLeft"` // negative = overdue
}

// UpcomingMark represents a calendar DayMark occurring on a specific date.
type UpcomingMark struct {
	Date     string        `json:"date"`
	DaysLeft int           `json:"daysLeft"`
	Mark     model.DayMark `json:"mark"`
}

// TodayOverview aggregates today's schedule, upcoming DDLs, events and workspace counts.
type TodayOverview struct {
	Date          string             `json:"date"`
	DoneCount     int                `json:"doneCount"`
	TotalCount    int                `json:"totalCount"`
	Blocks        []BlockTasks       `json:"blocks"`
	TodayMarks    []model.DayMark    `json:"todayMarks"`
	UpcomingDDLs  []UpcomingDeadline `json:"upcomingDeadlines"`
	UpcomingMarks []UpcomingMark     `json:"upcomingMarks"`
	Counts        WorkspaceCounts    `json:"counts"`
}

// WorkspaceCounts reports top-level collection sizes.
type WorkspaceCounts struct {
	Blocks       int `json:"blocks"`
	Tasks        int `json:"tasks"`
	Notes        int `json:"notes"`
	Inspirations int `json:"inspirations"`
	Diagrams     int `json:"diagrams"`
	Prompts      int `json:"prompts"`
	Essays       int `json:"essays"`
	Reminders    int `json:"reminders"`
}

// BuildTodayOverview builds the structured summary for a given day (typically time.Now()).
func BuildTodayOverview(snap model.WorkspaceSnapshot, now time.Time) TodayOverview {
	todayStr := now.Format("2006-01-02")
	todayMidnight := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location())

	blocks := SortedBlocks(snap.Blocks)
	byBlock := make(map[string][]model.Task, len(blocks))
	done, total := 0, 0
	var upcomingDDLs []UpcomingDeadline

	for _, t := range snap.Tasks {
		if t.Date == todayStr {
			byBlock[t.BlockID] = append(byBlock[t.BlockID], t)
			total++
			if t.Done {
				done++
			}
		}
		if t.Deadline && !t.Done {
			if dt, err := time.ParseInLocation("2006-01-02", t.Date, now.Location()); err == nil {
				days := int(dt.Sub(todayMidnight).Hours() / 24)
				if days <= 7 {
					upcomingDDLs = append(upcomingDDLs, UpcomingDeadline{Task: t, DaysLeft: days})
				}
			}
		}
	}
	sort.Slice(upcomingDDLs, func(i, j int) bool {
		if upcomingDDLs[i].DaysLeft != upcomingDDLs[j].DaysLeft {
			return upcomingDDLs[i].DaysLeft < upcomingDDLs[j].DaysLeft
		}
		return upcomingDDLs[i].Task.CreatedAt < upcomingDDLs[j].Task.CreatedAt
	})

	blockGroups := make([]BlockTasks, 0, len(blocks))
	for _, b := range blocks {
		ts := byBlock[b.ID]
		if ts == nil {
			ts = []model.Task{}
		}
		sort.Slice(ts, func(i, j int) bool { return ts[i].Order < ts[j].Order })
		blockGroups = append(blockGroups, BlockTasks{Block: b, Tasks: ts})
	}

	var todayMarks []model.DayMark
	var upcomingMarks []UpcomingMark
	for _, m := range snap.DayMarks {
		if DayMarkMatchesDate(m, todayStr) {
			todayMarks = append(todayMarks, m)
		}
		for offset := 1; offset <= 7; offset++ {
			targetDate := todayMidnight.AddDate(0, 0, offset).Format("2006-01-02")
			if DayMarkMatchesDate(m, targetDate) {
				upcomingMarks = append(upcomingMarks, UpcomingMark{
					Date:     targetDate,
					DaysLeft: offset,
					Mark:     m,
				})
				break
			}
		}
	}
	sort.Slice(upcomingMarks, func(i, j int) bool { return upcomingMarks[i].DaysLeft < upcomingMarks[j].DaysLeft })
	if todayMarks == nil {
		todayMarks = []model.DayMark{}
	}
	if upcomingDDLs == nil {
		upcomingDDLs = []UpcomingDeadline{}
	}
	if upcomingMarks == nil {
		upcomingMarks = []UpcomingMark{}
	}

	diagrams := 0
	for _, insp := range snap.Inspirations {
		if insp.Kind == model.InspirationImage {
			diagrams++
		}
	}

	return TodayOverview{
		Date:          todayStr,
		DoneCount:     done,
		TotalCount:    total,
		Blocks:        blockGroups,
		TodayMarks:    todayMarks,
		UpcomingDDLs:  upcomingDDLs,
		UpcomingMarks: upcomingMarks,
		Counts: WorkspaceCounts{
			Blocks:       len(snap.Blocks),
			Tasks:        len(snap.Tasks),
			Notes:        len(snap.Notes),
			Inspirations: len(snap.Inspirations),
			Diagrams:     diagrams,
			Prompts:      len(snap.Prompts),
			Essays:       len(snap.Essays),
			Reminders:    len(snap.TagReminders),
		},
	}
}

// DayMarkMatchesDate reports whether a calendar DayMark occurs on YYYY-MM-DD.
func DayMarkMatchesDate(m model.DayMark, dateStr string) bool {
	if m.Date == dateStr {
		return true
	}
	if m.Yearly && len(m.Date) == 10 && len(dateStr) == 10 {
		return m.Date[5:] == dateStr[5:]
	}
	return false
}
