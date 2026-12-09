package main

import (
	"context"
	_ "embed"
	"errors"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/egoist/mygo"
	"github.com/egoist/mygo/plugins/updater"

	"schednautix/internal/cli"
	"schednautix/internal/ipc"
	"schednautix/internal/model"
	"schednautix/internal/scheduler"
	"schednautix/internal/store"
)

//go:embed resources/tray.png
var trayIconPNG []byte

// Typed events pushed from Go to frontend pages.
var (
	WorkspaceChanged    = mygo.NewEvent[model.WorkspaceSnapshot]("workspace:changed")
	ReminderFired       = mygo.NewEvent[model.ReminderNotification]("reminder:fired")
	QuickPanelOpened    = mygo.NewEvent[bool]("quickpanel:opened")
	FocusRequested      = mygo.NewEvent[model.FocusTarget]("app:focus")
	UpdateStatusChanged = mygo.NewEvent[model.UpdateStatus]("update:status")
)

// AppService exposes the personal companion app's backend methods to TypeScript.
type AppService struct {
	mu             sync.RWMutex
	store          *store.Store
	sched          *scheduler.Scheduler
	inspirations   *inspirationService
	ipcServer      *ipc.Server
	mainWin        *mygo.Window
	quickPanel     *mygo.Window
	tray           *mygo.Tray
	quitting       bool
	activeShortcut string
	shortcutErr    string
}

func (a *AppService) requireStore() (*store.Store, error) {
	a.mu.RLock()
	st := a.store
	a.mu.RUnlock()
	if st == nil {
		return nil, errors.New("数据存储尚未就绪")
	}
	return st, nil
}

// GetWorkspace returns the complete current workspace snapshot.
func (a *AppService) GetWorkspace() (model.WorkspaceSnapshot, error) {
	st, err := a.requireStore()
	if err != nil {
		return model.WorkspaceSnapshot{}, err
	}
	return st.Snapshot(), nil
}

// GetSystemStatus returns runtime info (data path, notification & shortcut status).
func (a *AppService) GetSystemStatus() (model.SystemStatus, error) {
	st, err := a.requireStore()
	if err != nil {
		return model.SystemStatus{}, err
	}
	snap := st.Snapshot()
	a.mu.RLock()
	active := a.activeShortcut != ""
	scErr := a.shortcutErr
	a.mu.RUnlock()
	return model.SystemStatus{
		DataPath:               st.FilePath(),
		NotificationsSupported: mygo.NotificationsSupported(),
		QuickShortcut:          snap.Settings.QuickShortcut,
		ShortcutActive:         active,
		ShortcutError:          scErr,
	}, nil
}

// CreateBlock creates a new color-coded project/topic block.
func (a *AppService) CreateBlock(in model.CreateBlockInput) (model.ProjectBlock, error) {
	st, err := a.requireStore()
	if err != nil {
		return model.ProjectBlock{}, err
	}
	return st.CreateBlock(in)
}

// UpdateBlock renames or recolors a project block.
func (a *AppService) UpdateBlock(in model.UpdateBlockInput) (model.ProjectBlock, error) {
	st, err := a.requireStore()
	if err != nil {
		return model.ProjectBlock{}, err
	}
	return st.UpdateBlock(in)
}

// DeleteBlock removes a color block and optionally moves its tasks to another block.
func (a *AppService) DeleteBlock(blockID string, moveTasksToBlockID string) error {
	st, err := a.requireStore()
	if err != nil {
		return err
	}
	return st.DeleteBlock(blockID, moveTasksToBlockID)
}

// ReorderBlocks updates project block order.
func (a *AppService) ReorderBlocks(orderedIDs []string) error {
	st, err := a.requireStore()
	if err != nil {
		return err
	}
	return st.ReorderBlocks(orderedIDs)
}

// CreateTask creates a daily task inside a color block.
func (a *AppService) CreateTask(in model.CreateTaskInput) (model.Task, error) {
	st, err := a.requireStore()
	if err != nil {
		return model.Task{}, err
	}
	return st.CreateTask(in)
}

// UpdateTask modifies an existing task.
func (a *AppService) UpdateTask(in model.UpdateTaskInput) (model.Task, error) {
	st, err := a.requireStore()
	if err != nil {
		return model.Task{}, err
	}
	return st.UpdateTask(in)
}

// ToggleTask toggles a task's completion status.
func (a *AppService) ToggleTask(taskID string) (model.Task, error) {
	st, err := a.requireStore()
	if err != nil {
		return model.Task{}, err
	}
	return st.ToggleTask(taskID)
}

// DeleteTask deletes a task.
func (a *AppService) DeleteTask(taskID string) error {
	st, err := a.requireStore()
	if err != nil {
		return err
	}
	return st.DeleteTask(taskID)
}

// SetTaskDeadline marks a task's date as its due date (DDL), or clears the mark.
// Deadlines are flagged on the calendar and stay on their date when tasks roll over.
func (a *AppService) SetTaskDeadline(taskID string, deadline bool) (model.Task, error) {
	st, err := a.requireStore()
	if err != nil {
		return model.Task{}, err
	}
	return st.SetTaskDeadline(taskID, deadline)
}

// UpsertDayMark adds or edits a calendar annotation that is not a to-do (a birthday, a release day).
func (a *AppService) UpsertDayMark(in model.UpsertDayMarkInput) (model.DayMark, error) {
	st, err := a.requireStore()
	if err != nil {
		return model.DayMark{}, err
	}
	return st.UpsertDayMark(in)
}

// DeleteDayMark removes a calendar annotation.
func (a *AppService) DeleteDayMark(id string) error {
	st, err := a.requireStore()
	if err != nil {
		return err
	}
	return st.DeleteDayMark(id)
}

// CarryOverTasks moves unfinished tasks from fromDate to toDate.
func (a *AppService) CarryOverTasks(fromDate string, toDate string) (int, error) {
	st, err := a.requireStore()
	if err != nil {
		return 0, err
	}
	return st.CarryOverTasks(fromDate, toDate)
}

// RolloverAllOverdue moves all unfinished tasks from any earlier date into toDate.
func (a *AppService) RolloverAllOverdue(toDate string) (int, error) {
	st, err := a.requireStore()
	if err != nil {
		return 0, err
	}
	if strings.TrimSpace(toDate) == "" {
		toDate = time.Now().Format("2006-01-02")
	}
	return st.RolloverOverdueTasks(toDate, false)
}

// MoveTaskToToday moves a single task to today while preserving its origin date.
func (a *AppService) MoveTaskToToday(taskID string) (model.Task, error) {
	st, err := a.requireStore()
	if err != nil {
		return model.Task{}, err
	}
	return st.MoveTaskToToday(taskID, time.Now().Format("2006-01-02"))
}

// ReturnTaskToOrigin returns a rolled-over task back to its original day and marks it NoRollover.
func (a *AppService) ReturnTaskToOrigin(taskID string) (model.Task, error) {
	st, err := a.requireStore()
	if err != nil {
		return model.Task{}, err
	}
	return st.ReturnTaskToOrigin(taskID)
}

// CreateNote adds a quick capture entry to the scratchpad ("随手记").
func (a *AppService) CreateNote(in model.CreateNoteInput) (model.QuickNote, error) {
	st, err := a.requireStore()
	if err != nil {
		return model.QuickNote{}, err
	}
	return st.CreateNote(in)
}

// UpdateNote updates a quick note.
func (a *AppService) UpdateNote(in model.UpdateNoteInput) (model.QuickNote, error) {
	st, err := a.requireStore()
	if err != nil {
		return model.QuickNote{}, err
	}
	return st.UpdateNote(in)
}

// TogglePinNote pins or unpins a quick note.
func (a *AppService) TogglePinNote(noteID string) (model.QuickNote, error) {
	st, err := a.requireStore()
	if err != nil {
		return model.QuickNote{}, err
	}
	return st.TogglePinNote(noteID)
}

// DeleteNote deletes a quick note.
func (a *AppService) DeleteNote(noteID string) error {
	st, err := a.requireStore()
	if err != nil {
		return err
	}
	return st.DeleteNote(noteID)
}

// ConvertNoteToTask turns a quick note into a daily task inside a color block.
func (a *AppService) ConvertNoteToTask(in model.ConvertNoteInput) (model.Task, error) {
	st, err := a.requireStore()
	if err != nil {
		return model.Task{}, err
	}
	return st.ConvertNoteToTask(in)
}

// AddTag adds a tag to the known tag list.
func (a *AppService) AddTag(tag string) (string, error) {
	st, err := a.requireStore()
	if err != nil {
		return "", err
	}
	return st.AddKnownTag(tag)
}

// UpsertTagReminder creates or updates a tag-based scheduled reminder rule.
func (a *AppService) UpsertTagReminder(in model.UpsertTagReminderInput) (model.TagReminder, error) {
	st, err := a.requireStore()
	if err != nil {
		return model.TagReminder{}, err
	}
	return st.UpsertTagReminder(in)
}

// ToggleTagReminder enables or disables a tag reminder rule.
func (a *AppService) ToggleTagReminder(id string, enabled bool) (model.TagReminder, error) {
	st, err := a.requireStore()
	if err != nil {
		return model.TagReminder{}, err
	}
	return st.ToggleTagReminder(id, enabled)
}

// DeleteTagReminder removes a tag reminder rule.
func (a *AppService) DeleteTagReminder(id string) error {
	st, err := a.requireStore()
	if err != nil {
		return err
	}
	return st.DeleteTagReminder(id)
}

// TestTagReminder fires a real preview notification for a specific tag rule (or general test).
func (a *AppService) TestTagReminder(ruleID string) (model.ReminderNotification, error) {
	st, err := a.requireStore()
	if err != nil {
		return model.ReminderNotification{}, err
	}
	snap := st.Snapshot()
	title := "随身记 · 提醒通知测试"
	body := "通知通道正常！到达设定时间后，系统会按你的 Tag 规则准时提醒。"
	tag := ""

	if ruleID != "" {
		for _, r := range snap.TagReminders {
			if r.ID == ruleID {
				title, body = scheduler.BuildTagPreview(snap, r, time.Now())
				title = "[测试] " + title
				tag = r.Tag
				break
			}
		}
	}

	notif := model.ReminderNotification{
		ID:      fmt.Sprintf("test:%d", time.Now().UnixNano()),
		Kind:    "test",
		Title:   title,
		Body:    body,
		Tag:     tag,
		FiredAt: time.Now().Format(time.RFC3339),
	}
	a.dispatchNotification(notif)
	return notif, nil
}

// UpdateThemeMode applies and persists the light/dark/system theme mode.
func (a *AppService) UpdateThemeMode(mode model.ThemeMode) (model.AppSettings, error) {
	st, err := a.requireStore()
	if err != nil {
		return model.AppSettings{}, err
	}
	snap := st.Snapshot()
	snap.Settings.ThemeMode = mode
	updated, err := st.UpdateSettings(snap.Settings)
	if err != nil {
		return model.AppSettings{}, err
	}
	applyTheme(updated.ThemeMode)
	return updated, nil
}

// UpdateBlockLayout persists the user's preferred color-block arrangement mode.
func (a *AppService) UpdateBlockLayout(layout model.BlockLayout) (model.AppSettings, error) {
	st, err := a.requireStore()
	if err != nil {
		return model.AppSettings{}, err
	}
	snap := st.Snapshot()
	snap.Settings.BlockLayout = layout
	return st.UpdateSettings(snap.Settings)
}

// UpdateRolloverMode switches between automatic next-day rollover and manual carry-over.
// When switched to "auto", immediately rolls overdue tasks into today and returns the moved count.
func (a *AppService) UpdateRolloverMode(mode model.RolloverMode) (int, error) {
	st, err := a.requireStore()
	if err != nil {
		return 0, err
	}
	snap := st.Snapshot()
	snap.Settings.RolloverMode = mode
	if _, err := st.UpdateSettings(snap.Settings); err != nil {
		return 0, err
	}
	if mode == model.RolloverAuto {
		return st.RolloverOverdueTasks(time.Now().Format("2006-01-02"), true)
	}
	return 0, nil
}

// UpdateQuickShortcut changes and re-registers the global floating capture shortcut.
func (a *AppService) UpdateQuickShortcut(shortcut string) (model.SystemStatus, error) {
	st, err := a.requireStore()
	if err != nil {
		return model.SystemStatus{}, err
	}
	sc := strings.TrimSpace(shortcut)
	if sc == "" {
		return model.SystemStatus{}, errors.New("快捷键不能为空")
	}

	if err := a.registerShortcut(sc); err != nil {
		return model.SystemStatus{}, fmt.Errorf("快捷键注册失败（可能已被其他应用占用）：%w", err)
	}

	snap := st.Snapshot()
	snap.Settings.QuickShortcut = sc
	if _, err := st.UpdateSettings(snap.Settings); err != nil {
		return model.SystemStatus{}, err
	}
	return a.GetSystemStatus()
}

// ShowQuickPanel summons the floating quick-capture panel from the UI.
func (a *AppService) ShowQuickPanel() {
	a.showQuickPanel()
}

// HideQuickPanel hides the floating quick-capture panel.
func (a *AppService) HideQuickPanel() {
	a.mu.RLock()
	p := a.quickPanel
	a.mu.RUnlock()
	if p != nil && !p.IsDestroyed() {
		p.Hide()
	}
}

// OpenMainWindow brings the main workspace window to front.
func (a *AppService) OpenMainWindow() {
	a.showMainWindow(model.FocusTarget{})
}

// RevealDataFile opens the local data.json file in Finder / Explorer.
func (a *AppService) RevealDataFile() error {
	st, err := a.requireStore()
	if err != nil {
		return err
	}
	mygo.Shell.ShowItemInFolder(st.FilePath())
	return nil
}

// ExportBackup prompts the user for a path and saves a JSON snapshot backup.
func (a *AppService) ExportBackup(ctx context.Context) (string, error) {
	st, err := a.requireStore()
	if err != nil {
		return "", err
	}
	defaultName := fmt.Sprintf("schednautix-backup-%s.json", time.Now().Format("2006-01-02"))
	path, err := mygo.Dialog.Save(mygo.SaveDialogOptions{
		Parent:      mygo.CallerWindow(ctx),
		Title:       "导出随身记备份",
		DefaultPath: defaultName,
		Filters:     []mygo.FileFilter{{Name: "JSON 备份文件", Extensions: []string{"json"}}},
	})
	if err != nil || path == "" {
		return "", err
	}
	raw, err := st.ExportJSON()
	if err != nil {
		return "", err
	}
	if err := os.WriteFile(path, raw, 0o600); err != nil {
		return "", err
	}
	return path, nil
}

// GetUpdateStatus returns the running version and the self-update preferences.
func (a *AppService) GetUpdateStatus() model.UpdateStatus {
	return currentUpdateStatus()
}

// CheckForUpdates opens the update window and checks GitHub Releases for a newer signed version.
func (a *AppService) CheckForUpdates() {
	updater.CheckForUpdates()
}

// SetAutomaticUpdateChecks turns the background update check (after launch, then daily) on or off.
func (a *AppService) SetAutomaticUpdateChecks(on bool) model.UpdateStatus {
	updater.SetAutomaticChecks(on)
	return currentUpdateStatus()
}

func currentUpdateStatus() model.UpdateStatus {
	status := model.UpdateStatus{
		CurrentVersion:   mygo.App.Version(),
		CanUpdate:        mygo.Updater.Enabled(),
		AutomaticChecks:  updater.AutomaticChecks(),
		AvailableVersion: updater.AvailableVersion(),
	}
	if last := updater.LastCheck(); !last.IsZero() {
		status.LastCheck = last.Format(time.RFC3339)
	}
	return status
}

func (a *AppService) initRuntime() error {
	dir, err := resolveUserDataDir()
	if err != nil {
		return fmt.Errorf("resolve user data dir: %w", err)
	}
	dataPath := filepath.Join(dir, "data.json")
	st, err := store.Open(dataPath)
	if err != nil {
		return fmt.Errorf("open store: %w", err)
	}

	if st.Snapshot().Settings.RolloverMode == model.RolloverAuto {
		if _, err := st.RolloverOverdueTasks(time.Now().Format("2006-01-02"), true); err != nil {
			log.Printf("initial auto rollover warning: %v", err)
		}
	}

	st.SetOnChange(func(snap model.WorkspaceSnapshot) {
		WorkspaceChanged.Broadcast(snap)
	})

	sched := scheduler.New(st, func(n model.ReminderNotification) {
		a.dispatchNotification(n)
	})

	// Windows can only load the schemes registered before they are created.
	mediaDir := mediaDirFor(dir)
	if err := registerMediaScheme(mediaDir); err != nil {
		return fmt.Errorf("register media scheme: %w", err)
	}
	inspirations := newInspirationService(st, mediaDir)

	a.mu.Lock()
	a.store = st
	a.sched = sched
	a.inspirations = inspirations
	a.mu.Unlock()

	snap := st.Snapshot()
	applyTheme(snap.Settings.ThemeMode)

	a.setupMenuBar()
	a.setupMainWindow()
	a.setupQuickPanel()
	a.setupTray(snap.Settings.QuickShortcut)

	if err := a.registerShortcut(snap.Settings.QuickShortcut); err != nil {
		log.Printf("global shortcut %q registration warning: %v", snap.Settings.QuickShortcut, err)
	}

	mygo.Power.OnResume(func() {
		go sched.CheckNow()
	})
	mygo.App.OnDidBecomeActive(func() {
		mygo.ClearNotifications()
	})
	updater.OnChange(func() {
		UpdateStatusChanged.Broadcast(currentUpdateStatus())
	})

	sched.Start()
	if err := a.startIPC(dir); err != nil {
		log.Printf("ipc server warning: %v", err)
	}
	go inspirations.resumePending()
	return nil
}

func (a *AppService) setupMenuBar() {
	mygo.App.SetMenu(mygo.NewMenu([]*mygo.MenuItem{
		// The default app menu, with "Check for Updates…" after About.
		{Role: mygo.RoleAppMenu, Submenu: []*mygo.MenuItem{
			{Role: mygo.RoleAbout},
			updater.MenuItem(),
			mygo.Separator(),
			{Role: mygo.RoleServices},
			mygo.Separator(),
			{Role: mygo.RoleHide},
			{Role: mygo.RoleHideOthers},
			{Role: mygo.RoleUnhide},
			mygo.Separator(),
			{Role: mygo.RoleQuit},
		}},
		{Label: "文件", Submenu: []*mygo.MenuItem{
			{Label: "打开主界面", Accelerator: "CmdOrCtrl+1", Click: func(*mygo.MenuItem, *mygo.Window) {
				a.showMainWindow(model.FocusTarget{})
			}},
			{Label: "呼出悬浮速记", Accelerator: "CmdOrCtrl+Shift+N", Click: func(*mygo.MenuItem, *mygo.Window) {
				a.toggleQuickPanel()
			}},
			mygo.Separator(),
			{Role: mygo.RoleClose},
		}},
		{Role: mygo.RoleEditMenu},
		{Role: mygo.RoleViewMenu},
		{Role: mygo.RoleWindowMenu},
	}))
}

func (a *AppService) setupMainWindow() {
	win := mygo.NewWindow(mygo.WindowOptions{
		Title:           "随身记 · SchedNautix",
		URL:             "/",
		Width:           1120,
		Height:          740,
		MinWidth:        820,
		MinHeight:       540,
		StateKey:        "main",
		Hidden:          true,
		TitleBarStyle:   mygo.TitleBarHiddenInset,
		TitleBarHeight:  48,
		BackgroundColor: "light-dark(#f6f4ef, #121214)",
	})
	win.OnReadyToShow(func() {
		if !mygo.App.WasOpenedAtLogin() {
			win.Show()
		}
	})
	win.OnClose(func(e *mygo.CloseEvent) {
		a.mu.RLock()
		quitting := a.quitting
		a.mu.RUnlock()
		if !quitting {
			// Keep running quietly in tray so reminders and quick capture stay active.
			e.PreventDefault()
			win.Hide()
		}
	})

	a.mu.Lock()
	a.mainWin = win
	a.mu.Unlock()
}

func (a *AppService) setupQuickPanel() {
	panel := mygo.NewWindow(mygo.WindowOptions{
		Title:           "随手速记",
		URL:             "/quick",
		Panel:           true,
		Hidden:          true,
		Frameless:       true,
		Transparent:     true,
		CornerRadius:    18,
		Width:           560,
		Height:          284,
		DisableResize:   true,
		BackgroundColor: "light-dark(#ffffff, #1c1c20)",
	})
	panel.OnClose(func(e *mygo.CloseEvent) {
		a.mu.RLock()
		quitting := a.quitting
		a.mu.RUnlock()
		if !quitting {
			e.PreventDefault()
			panel.Hide()
		}
	})
	panel.OnBlur(func() {
		panel.Hide()
	})

	a.mu.Lock()
	a.quickPanel = panel
	a.mu.Unlock()
}

func (a *AppService) setupTray(shortcut string) {
	tray, err := mygo.NewTray(mygo.TrayOptions{
		ID:             "schednautix-tray",
		Icon:           trayIconPNG,
		IconIsTemplate: true,
		ToolTip:        "随身记 · SchedNautix",
		Menu: mygo.NewMenu([]*mygo.MenuItem{
			{Label: "打开随身记主界面", Click: func(*mygo.MenuItem, *mygo.Window) {
				a.showMainWindow(model.FocusTarget{})
			}},
			{ID: "quick-capture", Label: fmt.Sprintf("悬浮速记 (%s)", shortcut), Click: func(*mygo.MenuItem, *mygo.Window) {
				a.showQuickPanel()
			}},
			mygo.Separator(),
			{Role: mygo.RoleQuit, Label: "退出随身记"},
		}),
	})
	if err != nil {
		log.Println("tray init warning:", err)
		return
	}
	a.mu.Lock()
	a.tray = tray
	a.mu.Unlock()
}

func (a *AppService) registerShortcut(shortcut string) error {
	a.mu.Lock()
	prev := a.activeShortcut
	a.mu.Unlock()

	if prev != "" {
		mygo.GlobalShortcut.Unregister(prev)
	}
	if err := mygo.GlobalShortcut.Register(shortcut, func() {
		a.toggleQuickPanel()
	}); err != nil {
		// Restore previous shortcut if available.
		if prev != "" && prev != shortcut {
			_ = mygo.GlobalShortcut.Register(prev, func() { a.toggleQuickPanel() })
		}
		a.mu.Lock()
		a.shortcutErr = err.Error()
		a.mu.Unlock()
		return err
	}

	a.mu.Lock()
	a.activeShortcut = shortcut
	a.shortcutErr = ""
	tray := a.tray
	a.mu.Unlock()

	if tray != nil {
		tray.SetMenu(mygo.NewMenu([]*mygo.MenuItem{
			{Label: "打开随身记主界面", Click: func(*mygo.MenuItem, *mygo.Window) {
				a.showMainWindow(model.FocusTarget{})
			}},
			{ID: "quick-capture", Label: fmt.Sprintf("悬浮速记 (%s)", shortcut), Click: func(*mygo.MenuItem, *mygo.Window) {
				a.showQuickPanel()
			}},
			mygo.Separator(),
			{Role: mygo.RoleQuit, Label: "退出随身记"},
		}))
	}
	return nil
}

func (a *AppService) toggleQuickPanel() {
	a.mu.RLock()
	p := a.quickPanel
	a.mu.RUnlock()
	if p == nil || p.IsDestroyed() {
		return
	}
	if p.IsVisible() {
		p.Hide()
	} else {
		a.showQuickPanel()
	}
}

func (a *AppService) showQuickPanel() {
	a.mu.RLock()
	p := a.quickPanel
	a.mu.RUnlock()
	if p == nil || p.IsDestroyed() {
		return
	}
	d := mygo.Screen.DisplayNearestPoint(mygo.Screen.CursorScreenPoint())
	w, h := p.Size()
	x := d.WorkArea.X + (d.WorkArea.Width-w)/2
	y := d.WorkArea.Y + max((d.WorkArea.Height-h)/4, 48)
	p.SetPosition(x, y)
	p.Show()
	p.Focus()
	_ = QuickPanelOpened.Emit(p, true)
}

func (a *AppService) showMainWindow(target model.FocusTarget) {
	a.mu.RLock()
	win := a.mainWin
	a.mu.RUnlock()
	if win == nil || win.IsDestroyed() {
		a.setupMainWindow()
		a.mu.RLock()
		win = a.mainWin
		a.mu.RUnlock()
	}
	if win != nil {
		if win.IsMinimized() {
			win.Restore()
		}
		win.Show()
		win.Focus()
		if target.Date != "" || target.Tag != "" || target.TaskID != "" {
			_ = FocusRequested.Emit(win, target)
		}
	}
}

func (a *AppService) dispatchNotification(notif model.ReminderNotification) {
	if mygo.NotificationsSupported() {
		n := mygo.NewNotification(mygo.NotificationOptions{
			ID:    notif.ID,
			Title: notif.Title,
			Body:  notif.Body,
		})
		n.OnClick(func() {
			a.showMainWindow(model.FocusTarget{
				Date:   notif.TaskDate,
				Tag:    notif.Tag,
				TaskID: notif.TaskID,
			})
			n.Close()
		})
		if err := n.Show(); err != nil {
			notif.OSNotified = false
			if errors.Is(err, mygo.ErrNotificationsDenied) {
				notif.OSNotifyErr = "系统通知权限未开启，请在系统设置中允许 SchedNautix 发送通知"
			} else {
				notif.OSNotifyErr = err.Error()
			}
		} else {
			notif.OSNotified = true
		}
	} else {
		notif.OSNotified = false
		notif.OSNotifyErr = "当前运行环境不支持系统原生通知（请使用 mygo dev 或打包应用运行）"
	}

	ReminderFired.Broadcast(notif)
}

func applyTheme(mode model.ThemeMode) {
	switch mode {
	case model.ThemeDark:
		mygo.Theme.SetSource(mygo.ThemeDark)
	case model.ThemeLight:
		mygo.Theme.SetSource(mygo.ThemeLight)
	default:
		mygo.Theme.SetSource(mygo.ThemeSystem)
	}
}

func main() {
	// Headless CLI & MCP stdio mode: handle before touching AppKit or single-instance locks.
	if os.Getenv("MYGO_GENERATE") == "" && cli.ShouldHandle(os.Args[1:]) {
		dataDir, _ := resolveUserDataDir()
		os.Exit(cli.Run(os.Args[1:], cli.Env{
			Version:    mygo.App.Version(),
			DataDir:    dataDir,
			Executable: cli.ResolveExecutable(),
			SkillMD:    embeddedSkillMD,
		}))
	}

	svc := &AppService{}
	mygo.Bind(svc)
	// Sparkle-style update window: checks GitHub Releases after launch and daily, installs signed updates.
	mygo.Use(updater.Plugin)

	// Allow mygo generate to inspect bindings without taking single-instance locks or touching files.
	if os.Getenv("MYGO_GENERATE") == "" {
		if !mygo.App.RequestSingleInstanceLock() {
			return
		}
	}

	mygo.App.OnSecondInstance(func([]string, string) {
		svc.showMainWindow(model.FocusTarget{})
	})
	mygo.App.OnWindowAllClosed(func() {})
	mygo.App.OnActivate(func(hasVisibleWindows bool) {
		if !hasVisibleWindows {
			svc.showMainWindow(model.FocusTarget{})
		}
	})
	mygo.App.OnNotificationClick(func(id string) {
		svc.showMainWindow(model.FocusTarget{})
	})
	mygo.App.OnBeforeQuit(func(*mygo.QuitEvent) {
		svc.mu.Lock()
		svc.quitting = true
		sched := svc.sched
		svc.mu.Unlock()
		if sched != nil {
			sched.Stop()
		}
		svc.stopIPC()
	})
	mygo.App.OnQuitCanceled(func() {
		svc.mu.Lock()
		svc.quitting = false
		svc.mu.Unlock()
	})
	mygo.App.WhenReady(func() {
		if err := svc.initRuntime(); err != nil {
			log.Printf("init runtime failed: %v", err)
			mygo.Dialog.Error("随身记启动失败", err.Error())
			mygo.App.Quit()
		}
	})

	if err := mygo.App.Run(); err != nil {
		log.Fatal(err)
	}
}
