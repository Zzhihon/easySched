package model

// ColorKey identifies one of the curated pastel color block palettes.
type ColorKey string

const (
	ColorSky    ColorKey = "sky"
	ColorSage   ColorKey = "sage"
	ColorAmber  ColorKey = "amber"
	ColorRose   ColorKey = "rose"
	ColorViolet ColorKey = "violet"
	ColorTeal   ColorKey = "teal"
	ColorCoral  ColorKey = "coral"
	ColorStone  ColorKey = "stone"
	ColorPearl  ColorKey = "pearl"
	ColorOat    ColorKey = "oat"
)

// RepeatType defines the schedule cadence for a tag reminder rule.
type RepeatType string

const (
	RepeatDaily    RepeatType = "daily"
	RepeatWeekdays RepeatType = "weekdays"
	RepeatCustom   RepeatType = "custom"
	RepeatOnce     RepeatType = "once"
)

// ThemeMode selects the color appearance of the desktop app.
type ThemeMode string

const (
	ThemeSystem ThemeMode = "system"
	ThemeLight  ThemeMode = "light"
	ThemeDark   ThemeMode = "dark"
)

// BlockLayout controls how color blocks are arranged on the daily board.
type BlockLayout string

const (
	LayoutGrid    BlockLayout = "grid"
	LayoutMasonry BlockLayout = "masonry"
	LayoutList    BlockLayout = "list"
	LayoutBoard   BlockLayout = "board"
)

// RolloverMode determines whether unfinished tasks automatically roll forward to today.
type RolloverMode string

const (
	RolloverAuto   RolloverMode = "auto"
	RolloverManual RolloverMode = "manual"
)

// ProjectBlock represents a color-coded project or topic block grouping daily tasks.
type ProjectBlock struct {
	ID        string   `json:"id"`
	Name      string   `json:"name"`
	Color     ColorKey `json:"color"`
	Order     int      `json:"order"`
	Archived  bool     `json:"archived,omitempty"`
	CreatedAt string   `json:"createdAt"`
}

// Task represents a daily task inside a color-coded ProjectBlock.
type Task struct {
	ID              string   `json:"id"`
	BlockID         string   `json:"blockId"`
	Date            string   `json:"date"`                 // YYYY-MM-DD
	OriginDate      string   `json:"originDate,omitempty"` // original YYYY-MM-DD before auto/manual rollover
	NoRollover      bool     `json:"noRollover,omitempty"` // keep on its own day; never auto-rollover
	Deadline        bool     `json:"deadline,omitempty"`   // Date is a due date (DDL): flagged on the calendar, never rolled over in bulk
	Title           string   `json:"title"`
	Note            string   `json:"note,omitempty"`
	Done            bool     `json:"done"`
	Tags            []string `json:"tags"`
	ReminderTime    string   `json:"reminderTime,omitempty"`    // HH:MM on Date
	ReminderFiredAt string   `json:"reminderFiredAt,omitempty"` // YYYY-MM-DDTHH:MM
	InspirationID   string   `json:"inspirationId,omitempty"`   // the inspiration this task tries out
	Order           int      `json:"order"`
	CreatedAt       string   `json:"createdAt"`
	CompletedAt     string   `json:"completedAt,omitempty"`
}

// DayMark is a calendar annotation that is not a to-do: a birthday, a release
// day, a trip. It shows on the calendar and at the top of that day's task board.
type DayMark struct {
	ID        string   `json:"id"`
	Date      string   `json:"date"` // YYYY-MM-DD
	Title     string   `json:"title"`
	Color     ColorKey `json:"color"`
	Yearly    bool     `json:"yearly,omitempty"` // recurs on this month and day every year
	CreatedAt string   `json:"createdAt"`
}

// QuickNote represents a fleeting thought or memo in the always-available scratchpad ("随手记").
type QuickNote struct {
	ID        string   `json:"id"`
	Content   string   `json:"content"`
	Tags      []string `json:"tags"`
	Pinned    bool     `json:"pinned,omitempty"`
	CreatedAt string   `json:"createdAt"`
	UpdatedAt string   `json:"updatedAt"`
}

// TagReminder defines a scheduled notification rule attached to a tag.
type TagReminder struct {
	ID           string     `json:"id"`
	Tag          string     `json:"tag"`                    // normalized without leading '#'
	Time         string     `json:"time"`                   // HH:MM (24-hour)
	Repeat       RepeatType `json:"repeat"`                 // daily | weekdays | custom | once
	DaysOfWeek   []int      `json:"daysOfWeek,omitempty"`   // 0=Sun .. 6=Sat when repeat=="custom"
	OnceDate     string     `json:"onceDate,omitempty"`     // YYYY-MM-DD when repeat=="once"
	OnlyWhenOpen bool       `json:"onlyWhenOpen,omitempty"` // skip if no open tasks match tag
	Message      string     `json:"message,omitempty"`      // optional custom note
	Enabled      bool       `json:"enabled"`
	LastFiredKey string     `json:"lastFiredKey,omitempty"` // YYYY-MM-DDTHH:MM
	CreatedAt    string     `json:"createdAt"`
}

// InspirationKind tells which parser produced an inspiration's link preview.
type InspirationKind string

const (
	InspirationGitHub InspirationKind = "github"
	InspirationX      InspirationKind = "x"
	InspirationLink   InspirationKind = "link"  // any other web page (OpenGraph)
	InspirationImage  InspirationKind = "image" // local architecture diagram / visual note
	InspirationText   InspirationKind = "text"  // an idea without a link
)

// PreviewState is the lifecycle of a link preview fetch.
type PreviewState string

const (
	PreviewPending PreviewState = "pending"
	PreviewReady   PreviewState = "ready"
	PreviewFailed  PreviewState = "failed"
)

// LinkPreview is the parsed content card of a link. Its text is stored with the
// workspace, so a collected post stays readable after the original is deleted.
type LinkPreview struct {
	State        PreviewState `json:"state"`
	SiteName     string       `json:"siteName,omitempty"`
	Title        string       `json:"title,omitempty"`
	Description  string       `json:"description,omitempty"`
	AuthorName   string       `json:"authorName,omitempty"`
	AuthorHandle string       `json:"authorHandle,omitempty"` // without leading '@'
	AvatarURL    string       `json:"avatarUrl,omitempty"`    // remote
	AvatarFile   string       `json:"avatarFile,omitempty"`   // name inside the local media cache
	ImageURL     string       `json:"imageUrl,omitempty"`     // remote
	ImageFile    string       `json:"imageFile,omitempty"`    // name inside the local media cache
	HasVideo     bool         `json:"hasVideo,omitempty"`     // ImageURL is a video poster
	Language     string       `json:"language,omitempty"`     // GitHub primary language
	Topics       []string     `json:"topics,omitempty"`       // GitHub topics
	Stars        int          `json:"stars,omitempty"`
	Forks        int          `json:"forks,omitempty"`
	Likes        int          `json:"likes,omitempty"`
	Replies      int          `json:"replies,omitempty"`
	PublishedAt  string       `json:"publishedAt,omitempty"` // RFC3339
	FetchedAt    string       `json:"fetchedAt,omitempty"`   // RFC3339
	Error        string       `json:"error,omitempty"`
}

// DiagramImage is one figure inside a diagram inspiration (cover + sub-diagrams).
type DiagramImage struct {
	ID        string `json:"id"`
	File      string `json:"file,omitempty"`      // name inside the local media cache
	URL       string `json:"url,omitempty"`       // optional remote or preview URL
	Caption   string `json:"caption,omitempty"`   // optional short label for this sub-diagram
	CreatedAt string `json:"createdAt,omitempty"` // RFC3339
}

// Inspiration is one entry of the inspiration collection ("灵感集"): an interesting
// project or idea found online, kept as a link with a content card and a personal note.
type Inspiration struct {
	ID        string          `json:"id"`
	URL       string          `json:"url,omitempty"` // canonical; empty when Kind is "text"
	Kind      InspirationKind `json:"kind"`
	Note      string          `json:"note,omitempty"`
	Tags      []string        `json:"tags"`
	Pinned    bool            `json:"pinned,omitempty"`
	Tried     bool            `json:"tried,omitempty"`   // false: 想试试, true: 已试过
	TriedAt   string          `json:"triedAt,omitempty"` // RFC3339
	Preview   LinkPreview     `json:"preview"`
	Images    []DiagramImage  `json:"images,omitempty"` // ordered diagrams for Kind=="image" (Images[0] is cover)
	CreatedAt string          `json:"createdAt"`
	UpdatedAt string          `json:"updatedAt"`
}

// Prompt is a reusable AI prompt maintained in the personal Prompt Library.
type Prompt struct {
	ID          string   `json:"id"`
	Title       string   `json:"title"`
	Content     string   `json:"content"`
	Description string   `json:"description,omitempty"`
	SourceURL   string   `json:"sourceUrl,omitempty"`
	Tags        []string `json:"tags"`
	Pinned      bool     `json:"pinned,omitempty"`
	UseCount    int      `json:"useCount,omitempty"`
	LastUsedAt  string   `json:"lastUsedAt,omitempty"` // RFC3339
	CreatedAt   string   `json:"createdAt"`
	UpdatedAt   string   `json:"updatedAt"`
}

// EssayMaterial is a passing idea kept beside an essay until it is worked into the text.
type EssayMaterial struct {
	ID        string `json:"id"`
	Content   string `json:"content"`
	Used      bool   `json:"used,omitempty"`
	CreatedAt string `json:"createdAt"`
}

// Essay is a longer memo or piece of writing ("随笔") worked on over many sittings.
type Essay struct {
	ID        string          `json:"id"`
	Title     string          `json:"title"`
	Content   string          `json:"content"` // Markdown
	Tags      []string        `json:"tags"`
	Pinned    bool            `json:"pinned,omitempty"`
	Revision  int             `json:"revision"`  // grows with every change to title, content or tags
	Materials []EssayMaterial `json:"materials"` // newest first
	CreatedAt string          `json:"createdAt"`
	UpdatedAt string          `json:"updatedAt"`
}

// AppSettings stores lightweight personal preferences.
type AppSettings struct {
	QuickShortcut string       `json:"quickShortcut"`
	ThemeMode     ThemeMode    `json:"themeMode"`
	BlockLayout   BlockLayout  `json:"blockLayout,omitempty"`
	RolloverMode  RolloverMode `json:"rolloverMode,omitempty"`
}

// WorkspaceSnapshot is the complete state persisted to disk and synced to windows.
type WorkspaceSnapshot struct {
	Version      int            `json:"version"`
	Blocks       []ProjectBlock `json:"blocks"`
	Tasks        []Task         `json:"tasks"`
	Notes        []QuickNote    `json:"notes"`
	DayMarks     []DayMark      `json:"dayMarks"`
	TagReminders []TagReminder  `json:"tagReminders"`
	Inspirations []Inspiration  `json:"inspirations"`
	Prompts      []Prompt       `json:"prompts"`
	Essays       []Essay        `json:"essays"`
	Settings     AppSettings    `json:"settings"`
	KnownTags    []string       `json:"knownTags"`
}

// ReminderNotification is broadcast to pages when a reminder fires.
type ReminderNotification struct {
	ID          string `json:"id"`
	Kind        string `json:"kind"` // "tag" | "task" | "test"
	Title       string `json:"title"`
	Body        string `json:"body"`
	Tag         string `json:"tag,omitempty"`
	TaskID      string `json:"taskId,omitempty"`
	TaskDate    string `json:"taskDate,omitempty"`
	FiredAt     string `json:"firedAt"`
	OSNotified  bool   `json:"osNotified"`
	OSNotifyErr string `json:"osNotifyErr,omitempty"`
}

// CreateBlockInput holds parameters for creating a color block project.
type CreateBlockInput struct {
	Name  string   `json:"name"`
	Color ColorKey `json:"color"`
}

// UpdateBlockInput holds parameters for updating a color block project.
type UpdateBlockInput struct {
	ID    string   `json:"id"`
	Name  string   `json:"name"`
	Color ColorKey `json:"color"`
}

// CreateTaskInput holds parameters for adding a daily task.
type CreateTaskInput struct {
	BlockID      string   `json:"blockId"`
	Date         string   `json:"date"` // YYYY-MM-DD
	Title        string   `json:"title"`
	Note         string   `json:"note,omitempty"`
	Tags         []string `json:"tags,omitempty"`
	ReminderTime string   `json:"reminderTime,omitempty"` // HH:MM
	NoRollover   bool     `json:"noRollover,omitempty"`
	Deadline     bool     `json:"deadline,omitempty"` // Date is a due date (DDL)
}

// UpsertDayMarkInput creates a calendar annotation, or edits one when ID is set.
type UpsertDayMarkInput struct {
	ID     string   `json:"id,omitempty"`
	Date   string   `json:"date"` // YYYY-MM-DD
	Title  string   `json:"title"`
	Color  ColorKey `json:"color"`
	Yearly bool     `json:"yearly,omitempty"`
}

// UpdateTaskInput holds parameters for editing an existing task.
type UpdateTaskInput struct {
	ID           string   `json:"id"`
	BlockID      string   `json:"blockId"`
	Date         string   `json:"date"`
	Title        string   `json:"title"`
	Note         string   `json:"note,omitempty"`
	Done         bool     `json:"done"`
	Tags         []string `json:"tags"`
	ReminderTime string   `json:"reminderTime,omitempty"`
	NoRollover   bool     `json:"noRollover,omitempty"`
}

// CreateNoteInput holds parameters for adding a quick note.
type CreateNoteInput struct {
	Content string   `json:"content"`
	Tags    []string `json:"tags,omitempty"`
}

// UpdateNoteInput holds parameters for editing a quick note.
type UpdateNoteInput struct {
	ID      string   `json:"id"`
	Content string   `json:"content"`
	Tags    []string `json:"tags"`
	Pinned  bool     `json:"pinned"`
}

// ConvertNoteInput turns a quick note into a daily task inside a color block.
type ConvertNoteInput struct {
	NoteID       string `json:"noteId"`
	BlockID      string `json:"blockId"`
	Date         string `json:"date"` // YYYY-MM-DD
	ReminderTime string `json:"reminderTime,omitempty"`
	DeleteNote   bool   `json:"deleteNote"`
}

// CreateInspirationInput collects an inspiration from free text: the first http(s)
// link becomes the entry's URL and the rest its note (inline #tags are extracted).
type CreateInspirationInput struct {
	Text string   `json:"text"`
	Tags []string `json:"tags,omitempty"`
}

// CreateInspirationResult reports whether the link was new or already collected.
type CreateInspirationResult struct {
	Inspiration Inspiration `json:"inspiration"`
	Duplicate   bool        `json:"duplicate"`
}

// ConvertInspirationInput plans a task to try an inspiration out.
type ConvertInspirationInput struct {
	InspirationID string `json:"inspirationId"`
	BlockID       string `json:"blockId"`
	Date          string `json:"date"` // YYYY-MM-DD
}

// UpdateInspirationInput edits the personal part of an inspiration.
type UpdateInspirationInput struct {
	ID     string   `json:"id"`
	Note   string   `json:"note"`
	Tags   []string `json:"tags"`
	Pinned bool     `json:"pinned"`
	Tried  bool     `json:"tried"`
}

// ImagePayload carries one pasted or dropped image encoded as base64 (or a data: URL).
type ImagePayload struct {
	DataBase64 string `json:"dataBase64"`
	MimeType   string `json:"mimeType,omitempty"`
	Caption    string `json:"caption,omitempty"`
}

// CreateImageInspirationInput stores a pasted or dropped diagram/image in the
// inspiration collection. DataBase64 accepts raw base64 or a data: URL.
// ExtraImages optionally attaches additional sub-diagrams to the same entry.
type CreateImageInspirationInput struct {
	DataBase64  string         `json:"dataBase64"`
	MimeType    string         `json:"mimeType,omitempty"`
	Title       string         `json:"title,omitempty"`
	Note        string         `json:"note,omitempty"`
	URL         string         `json:"url,omitempty"`
	Tags        []string       `json:"tags,omitempty"`
	ExtraImages []ImagePayload `json:"extraImages,omitempty"`
}

// AddInspirationImagesInput appends one or more sub-diagrams to an existing diagram inspiration.
type AddInspirationImagesInput struct {
	InspirationID string         `json:"inspirationId"`
	Images        []ImagePayload `json:"images"`
}

// UpdateInspirationImageInput edits a single sub-diagram's optional caption.
type UpdateInspirationImageInput struct {
	InspirationID string `json:"inspirationId"`
	ImageID       string `json:"imageId"`
	Caption       string `json:"caption"`
}

// ClipboardImageInfo reports whether the system clipboard currently holds an image.
type ClipboardImageInfo struct {
	HasImage bool   `json:"hasImage"`
	FileName string `json:"fileName,omitempty"`
}

// CreateClipboardImageInput collects the image currently on the clipboard with an optional note.
type CreateClipboardImageInput struct {
	Note string   `json:"note,omitempty"`
	Tags []string `json:"tags,omitempty"`
}

// CreatePromptInput adds a prompt to the Prompt Library.
type CreatePromptInput struct {
	Title       string   `json:"title"`
	Content     string   `json:"content"`
	Description string   `json:"description,omitempty"`
	SourceURL   string   `json:"sourceUrl,omitempty"`
	Tags        []string `json:"tags,omitempty"`
}

// UpdatePromptInput edits an existing prompt in the Prompt Library.
type UpdatePromptInput struct {
	ID          string   `json:"id"`
	Title       string   `json:"title"`
	Content     string   `json:"content"`
	Description string   `json:"description,omitempty"`
	SourceURL   string   `json:"sourceUrl,omitempty"`
	Tags        []string `json:"tags"`
	Pinned      bool     `json:"pinned"`
}

// CreateEssayInput starts an essay; every field may be empty.
type CreateEssayInput struct {
	Title   string   `json:"title,omitempty"`
	Content string   `json:"content,omitempty"`
	Tags    []string `json:"tags,omitempty"`
}

// UpdateEssayInput saves an essay's text. BaseRevision is the revision the edit
// started from; 0 skips the conflict check.
type UpdateEssayInput struct {
	ID           string   `json:"id"`
	Title        string   `json:"title"`
	Content      string   `json:"content"`
	Tags         []string `json:"tags"`
	BaseRevision int      `json:"baseRevision,omitempty"`
}

// UpdateEssayResult carries the saved essay or, when Conflict is set, the newer
// one that was left in place.
type UpdateEssayResult struct {
	Essay    Essay `json:"essay"`
	Conflict bool  `json:"conflict"`
}

// AddEssayMaterialInput files a passing idea beside an essay.
type AddEssayMaterialInput struct {
	EssayID string `json:"essayId"`
	Content string `json:"content"`
}

// UpdateEssayMaterialInput edits an existing material beside an essay.
type UpdateEssayMaterialInput struct {
	EssayID    string `json:"essayId"`
	MaterialID string `json:"materialId"`
	Content    string `json:"content"`
}

// UpsertTagReminderInput creates or updates a tag reminder rule.
type UpsertTagReminderInput struct {
	ID           string     `json:"id,omitempty"`
	Tag          string     `json:"tag"`
	Time         string     `json:"time"` // HH:MM
	Repeat       RepeatType `json:"repeat"`
	DaysOfWeek   []int      `json:"daysOfWeek,omitempty"`
	OnceDate     string     `json:"onceDate,omitempty"`
	OnlyWhenOpen bool       `json:"onlyWhenOpen"`
	Message      string     `json:"message,omitempty"`
	Enabled      bool       `json:"enabled"`
}

// FocusTarget asks the main window to jump to a date or highlight a tag/task.
type FocusTarget struct {
	Date   string `json:"date,omitempty"`
	Tag    string `json:"tag,omitempty"`
	TaskID string `json:"taskId,omitempty"`
}

// UpdateStatus reports the app version and self-update state shown in settings.
type UpdateStatus struct {
	CurrentVersion string `json:"currentVersion"`
	// CanUpdate is false for development builds and installs the app cannot write to.
	CanUpdate        bool   `json:"canUpdate"`
	AutomaticChecks  bool   `json:"automaticChecks"`
	AvailableVersion string `json:"availableVersion,omitempty"`
	LastCheck        string `json:"lastCheck,omitempty"` // RFC3339, empty before the first check
}

// SystemStatus reports runtime capabilities shown in settings.
type SystemStatus struct {
	DataPath               string `json:"dataPath"`
	NotificationsSupported bool   `json:"notificationsSupported"`
	QuickShortcut          string `json:"quickShortcut"`
	ShortcutActive         bool   `json:"shortcutActive"`
	ShortcutError          string `json:"shortcutError,omitempty"`
}

// IntegrationStatus reports local CLI symlink, Agent Skill, IPC socket and MCP config state.
type IntegrationStatus struct {
	ExecutablePath  string `json:"executablePath"`
	CLIPath         string `json:"cliPath"`
	CLIInstalled    bool   `json:"cliInstalled"`
	CLIPointsHere   bool   `json:"cliPointsHere"`
	AliasPath       string `json:"aliasPath"`
	AliasInstalled  bool   `json:"aliasInstalled"`
	AliasPointsHere bool   `json:"aliasPointsHere"`
	SkillPath       string `json:"skillPath"`
	SkillInstalled  bool   `json:"skillInstalled"`
	IPCSocketPath   string `json:"ipcSocketPath"`
	IPCActive       bool   `json:"ipcActive"`
	MCPConfigJSON   string `json:"mcpConfigJson"`
}
