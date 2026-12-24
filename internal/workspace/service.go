package workspace

import (
	"encoding/json"
	"errors"
	"fmt"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"schednautix/internal/linkpreview"
	"schednautix/internal/model"
	"schednautix/internal/store"
)

// IPC / unified workspace RPC method names.
const (
	MethodSnapshot                = "snapshot"
	MethodCreateBlock             = "block.create"
	MethodUpdateBlock             = "block.update"
	MethodDeleteBlock             = "block.delete"
	MethodCreateTask              = "task.create"
	MethodUpdateTask              = "task.update"
	MethodToggleTask              = "task.toggle"
	MethodSetTaskDeadline         = "task.setDeadline"
	MethodDeleteTask              = "task.delete"
	MethodMoveTaskToToday         = "task.moveToToday"
	MethodRolloverOverdue         = "task.rolloverOverdue"
	MethodUpsertDayMark           = "daymark.upsert"
	MethodDeleteDayMark           = "daymark.delete"
	MethodCreateNote              = "note.create"
	MethodUpdateNote              = "note.update"
	MethodTogglePinNote           = "note.togglePin"
	MethodDeleteNote              = "note.delete"
	MethodConvertNoteToTask       = "note.toTask"
	MethodCreateInspiration       = "inspiration.create"
	MethodSaveDiagramFiles        = "inspiration.saveDiagramFiles"
	MethodAddSubImageFiles        = "inspiration.addSubImageFiles"
	MethodUpdateInspiration       = "inspiration.update"
	MethodUpdateInspirationImage  = "inspiration.updateImage"
	MethodSetInspirationCover     = "inspiration.setCoverImage"
	MethodRemoveInspirationImage  = "inspiration.removeImage"
	MethodDeleteInspiration       = "inspiration.delete"
	MethodConvertInspirationTask  = "inspiration.toTask"
	MethodCreatePrompt            = "prompt.create"
	MethodUpdatePrompt            = "prompt.update"
	MethodTogglePinPrompt         = "prompt.togglePin"
	MethodRecordPromptUse         = "prompt.recordUse"
	MethodDeletePrompt            = "prompt.delete"
	MethodConvertNoteToEssay      = "note.toEssay"
	MethodCreateEssay             = "essay.create"
	MethodUpdateEssay             = "essay.update"
	MethodTogglePinEssay          = "essay.togglePin"
	MethodDeleteEssay             = "essay.delete"
	MethodAddEssayMaterial        = "essay.addMaterial"
	MethodUpdateEssayMaterial     = "essay.updateMaterial"
	MethodSetEssayMaterialUsed    = "essay.setMaterialUsed"
	MethodUpsertTagReminder       = "reminder.upsert"
	MethodToggleTagReminder       = "reminder.toggle"
	MethodDeleteTagReminder       = "reminder.delete"
	MethodOpenMainWindow          = "window.open"
	MethodShowQuickPanel          = "window.quickPanel"
)

// IDParam passes a single entity identifier.
type IDParam struct {
	ID string `json:"id"`
}

// DeleteBlockParam deletes a block and optionally reassigns its tasks.
type DeleteBlockParam struct {
	BlockID       string `json:"blockId"`
	MoveToBlockID string `json:"moveToBlockId,omitempty"`
}

// SetTaskDeadlineParam updates a task's deadline flag.
type SetTaskDeadlineParam struct {
	ID       string `json:"id"`
	Deadline bool   `json:"deadline"`
}

// RolloverParam triggers bulk rollover into a target date (defaults to today).
type RolloverParam struct {
	ToDate string `json:"toDate,omitempty"`
}

// ToggleReminderParam enables or disables a reminder rule.
type ToggleReminderParam struct {
	ID      string `json:"id"`
	Enabled bool   `json:"enabled"`
}

// EssayMaterialUsedParam marks one material of an essay as used or not.
type EssayMaterialUsedParam struct {
	EssayID    string `json:"essayId"`
	MaterialID string `json:"materialId"`
	Used       bool   `json:"used"`
}

// SaveDiagramFilesInput imports one or more local image files into a single diagram card.
type SaveDiagramFilesInput struct {
	Files    []string `json:"files"`
	Captions []string `json:"captions,omitempty"`
	Note     string   `json:"note,omitempty"`
	URL      string   `json:"url,omitempty"`
	Tags     []string `json:"tags,omitempty"`
}

// AddSubImageFilesInput appends local image file(s) as sub-diagrams of an existing diagram card.
type AddSubImageFilesInput struct {
	InspirationID string   `json:"inspirationId"`
	Files         []string `json:"files"`
	Captions      []string `json:"captions,omitempty"`
}

// ImageTargetParam addresses one figure inside a diagram inspiration.
type ImageTargetParam struct {
	InspirationID string `json:"inspirationId"`
	ImageID       string `json:"imageId"`
}

// Hooks wires optional live GUI side effects (background preview fetch, window summon).
type Hooks struct {
	OnPendingInspiration func(id string)
	OnOpenMainWindow     func(target model.FocusTarget)
	OnShowQuickPanel     func()
}

// Service executes workspace RPC calls against a live Store and MediaCache.
// Used both inside the running GUI app (behind ipc.Server) and offline by DirectCaller.
type Service struct {
	Store *store.Store
	Media *linkpreview.MediaCache
	Hooks Hooks
}

// Dispatch executes one named RPC method with JSON parameters.
func (s *Service) Dispatch(method string, raw json.RawMessage) (any, error) {
	switch method {
	case MethodSnapshot:
		return s.Store.Snapshot(), nil

	case MethodCreateBlock:
		var in model.CreateBlockInput
		if err := decodeParams(raw, &in); err != nil {
			return nil, err
		}
		return s.Store.CreateBlock(in)

	case MethodUpdateBlock:
		var in model.UpdateBlockInput
		if err := decodeParams(raw, &in); err != nil {
			return nil, err
		}
		return s.Store.UpdateBlock(in)

	case MethodDeleteBlock:
		var in DeleteBlockParam
		if err := decodeParams(raw, &in); err != nil {
			return nil, err
		}
		return map[string]bool{"deleted": true}, s.Store.DeleteBlock(in.BlockID, in.MoveToBlockID)

	case MethodCreateTask:
		var in model.CreateTaskInput
		if err := decodeParams(raw, &in); err != nil {
			return nil, err
		}
		return s.Store.CreateTask(in)

	case MethodUpdateTask:
		var in model.UpdateTaskInput
		if err := decodeParams(raw, &in); err != nil {
			return nil, err
		}
		return s.Store.UpdateTask(in)

	case MethodToggleTask:
		var in IDParam
		if err := decodeParams(raw, &in); err != nil {
			return nil, err
		}
		return s.Store.ToggleTask(in.ID)

	case MethodSetTaskDeadline:
		var in SetTaskDeadlineParam
		if err := decodeParams(raw, &in); err != nil {
			return nil, err
		}
		return s.Store.SetTaskDeadline(in.ID, in.Deadline)

	case MethodDeleteTask:
		var in IDParam
		if err := decodeParams(raw, &in); err != nil {
			return nil, err
		}
		return map[string]bool{"deleted": true}, s.Store.DeleteTask(in.ID)

	case MethodMoveTaskToToday:
		var in IDParam
		if err := decodeParams(raw, &in); err != nil {
			return nil, err
		}
		return s.Store.MoveTaskToToday(in.ID, time.Now().Format("2006-01-02"))

	case MethodRolloverOverdue:
		var in RolloverParam
		if len(raw) > 0 && string(raw) != "null" {
			if err := decodeParams(raw, &in); err != nil {
				return nil, err
			}
		}
		toDate := strings.TrimSpace(in.ToDate)
		if toDate == "" {
			toDate = time.Now().Format("2006-01-02")
		}
		moved, err := s.Store.RolloverOverdueTasks(toDate, false)
		return map[string]int{"moved": moved}, err

	case MethodUpsertDayMark:
		var in model.UpsertDayMarkInput
		if err := decodeParams(raw, &in); err != nil {
			return nil, err
		}
		return s.Store.UpsertDayMark(in)

	case MethodDeleteDayMark:
		var in IDParam
		if err := decodeParams(raw, &in); err != nil {
			return nil, err
		}
		return map[string]bool{"deleted": true}, s.Store.DeleteDayMark(in.ID)

	case MethodCreateNote:
		var in model.CreateNoteInput
		if err := decodeParams(raw, &in); err != nil {
			return nil, err
		}
		return s.Store.CreateNote(in)

	case MethodUpdateNote:
		var in model.UpdateNoteInput
		if err := decodeParams(raw, &in); err != nil {
			return nil, err
		}
		return s.Store.UpdateNote(in)

	case MethodTogglePinNote:
		var in IDParam
		if err := decodeParams(raw, &in); err != nil {
			return nil, err
		}
		return s.Store.TogglePinNote(in.ID)

	case MethodDeleteNote:
		var in IDParam
		if err := decodeParams(raw, &in); err != nil {
			return nil, err
		}
		return map[string]bool{"deleted": true}, s.Store.DeleteNote(in.ID)

	case MethodConvertNoteToTask:
		var in model.ConvertNoteInput
		if err := decodeParams(raw, &in); err != nil {
			return nil, err
		}
		return s.Store.ConvertNoteToTask(in)

	case MethodCreateInspiration:
		var in model.CreateInspirationInput
		if err := decodeParams(raw, &in); err != nil {
			return nil, err
		}
		insp, dup, err := s.Store.CreateInspiration(in)
		if err != nil {
			return nil, err
		}
		if insp.Preview.State == model.PreviewPending && s.Hooks.OnPendingInspiration != nil {
			s.Hooks.OnPendingInspiration(insp.ID)
		}
		return model.CreateInspirationResult{Inspiration: insp, Duplicate: dup}, nil

	case MethodSaveDiagramFiles:
		var in SaveDiagramFilesInput
		if err := decodeParams(raw, &in); err != nil {
			return nil, err
		}
		return s.saveDiagramFiles(in)

	case MethodAddSubImageFiles:
		var in AddSubImageFilesInput
		if err := decodeParams(raw, &in); err != nil {
			return nil, err
		}
		return s.addSubImageFiles(in)

	case MethodUpdateInspiration:
		var in model.UpdateInspirationInput
		if err := decodeParams(raw, &in); err != nil {
			return nil, err
		}
		return s.Store.UpdateInspiration(in)

	case MethodUpdateInspirationImage:
		var in model.UpdateInspirationImageInput
		if err := decodeParams(raw, &in); err != nil {
			return nil, err
		}
		return s.Store.UpdateInspirationImageCaption(in.InspirationID, in.ImageID, in.Caption)

	case MethodSetInspirationCover:
		var in ImageTargetParam
		if err := decodeParams(raw, &in); err != nil {
			return nil, err
		}
		return s.Store.SetInspirationCoverImage(in.InspirationID, in.ImageID)

	case MethodRemoveInspirationImage:
		var in ImageTargetParam
		if err := decodeParams(raw, &in); err != nil {
			return nil, err
		}
		updated, removedFile, err := s.Store.RemoveInspirationImage(in.InspirationID, in.ImageID)
		if err != nil {
			return nil, err
		}
		s.releaseMediaFiles(removedFile)
		return updated, nil

	case MethodDeleteInspiration:
		var in IDParam
		if err := decodeParams(raw, &in); err != nil {
			return nil, err
		}
		removed, found, err := s.Store.DeleteInspiration(in.ID)
		if err != nil {
			return nil, err
		}
		if !found {
			return nil, errors.New("未找到对应灵感或图解")
		}
		files := make([]string, 0, 2+len(removed.Images))
		files = append(files, removed.Preview.ImageFile, removed.Preview.AvatarFile)
		for _, img := range removed.Images {
			files = append(files, img.File)
		}
		s.releaseMediaFiles(files...)
		return map[string]bool{"deleted": true}, nil

	case MethodConvertInspirationTask:
		var in model.ConvertInspirationInput
		if err := decodeParams(raw, &in); err != nil {
			return nil, err
		}
		return s.Store.ConvertInspirationToTask(in)

	case MethodCreatePrompt:
		var in model.CreatePromptInput
		if err := decodeParams(raw, &in); err != nil {
			return nil, err
		}
		return s.Store.CreatePrompt(in)

	case MethodUpdatePrompt:
		var in model.UpdatePromptInput
		if err := decodeParams(raw, &in); err != nil {
			return nil, err
		}
		return s.Store.UpdatePrompt(in)

	case MethodTogglePinPrompt:
		var in IDParam
		if err := decodeParams(raw, &in); err != nil {
			return nil, err
		}
		return s.Store.TogglePinPrompt(in.ID)

	case MethodRecordPromptUse:
		var in IDParam
		if err := decodeParams(raw, &in); err != nil {
			return nil, err
		}
		return s.Store.RecordPromptUse(in.ID)

	case MethodDeletePrompt:
		var in IDParam
		if err := decodeParams(raw, &in); err != nil {
			return nil, err
		}
		return map[string]bool{"deleted": true}, s.Store.DeletePrompt(in.ID)

	case MethodConvertNoteToEssay:
		var in IDParam
		if err := decodeParams(raw, &in); err != nil {
			return nil, err
		}
		return s.Store.ConvertNoteToEssay(in.ID)

	case MethodCreateEssay:
		var in model.CreateEssayInput
		if err := decodeParams(raw, &in); err != nil {
			return nil, err
		}
		return s.Store.CreateEssay(in)

	case MethodUpdateEssay:
		var in model.UpdateEssayInput
		if err := decodeParams(raw, &in); err != nil {
			return nil, err
		}
		return s.Store.UpdateEssay(in)

	case MethodTogglePinEssay:
		var in IDParam
		if err := decodeParams(raw, &in); err != nil {
			return nil, err
		}
		return s.Store.TogglePinEssay(in.ID)

	case MethodDeleteEssay:
		var in IDParam
		if err := decodeParams(raw, &in); err != nil {
			return nil, err
		}
		return map[string]bool{"deleted": true}, s.Store.DeleteEssay(in.ID)

	case MethodAddEssayMaterial:
		var in model.AddEssayMaterialInput
		if err := decodeParams(raw, &in); err != nil {
			return nil, err
		}
		return s.Store.AddEssayMaterial(in)

	case MethodUpdateEssayMaterial:
		var in model.UpdateEssayMaterialInput
		if err := decodeParams(raw, &in); err != nil {
			return nil, err
		}
		return s.Store.UpdateEssayMaterial(in)

	case MethodSetEssayMaterialUsed:
		var in EssayMaterialUsedParam
		if err := decodeParams(raw, &in); err != nil {
			return nil, err
		}
		return s.Store.SetEssayMaterialUsed(in.EssayID, in.MaterialID, in.Used)

	case MethodUpsertTagReminder:
		var in model.UpsertTagReminderInput
		if err := decodeParams(raw, &in); err != nil {
			return nil, err
		}
		return s.Store.UpsertTagReminder(in)

	case MethodToggleTagReminder:
		var in ToggleReminderParam
		if err := decodeParams(raw, &in); err != nil {
			return nil, err
		}
		return s.Store.ToggleTagReminder(in.ID, in.Enabled)

	case MethodDeleteTagReminder:
		var in IDParam
		if err := decodeParams(raw, &in); err != nil {
			return nil, err
		}
		return map[string]bool{"deleted": true}, s.Store.DeleteTagReminder(in.ID)

	case MethodOpenMainWindow:
		if s.Hooks.OnOpenMainWindow == nil {
			return nil, errors.New("桌面窗口未运行")
		}
		var target model.FocusTarget
		if len(raw) > 0 && string(raw) != "null" {
			_ = decodeParams(raw, &target)
		}
		s.Hooks.OnOpenMainWindow(target)
		return map[string]bool{"ok": true}, nil

	case MethodShowQuickPanel:
		if s.Hooks.OnShowQuickPanel == nil {
			return nil, errors.New("桌面窗口未运行")
		}
		s.Hooks.OnShowQuickPanel()
		return map[string]bool{"ok": true}, nil

	default:
		return nil, fmt.Errorf("unknown rpc method: %s", method)
	}
}

func (s *Service) saveDiagramFiles(in SaveDiagramFilesInput) (model.Inspiration, error) {
	if s.Media == nil {
		return model.Inspiration{}, errors.New("媒体存储未就绪")
	}
	if len(in.Files) == 0 {
		return model.Inspiration{}, errors.New("请至少提供一张本地图片路径")
	}
	savedFiles := make([]string, 0, len(in.Files))
	figures := make([]model.DiagramImage, 0, len(in.Files))
	for i, path := range in.Files {
		file, err := s.Media.SaveFile(path)
		if err != nil {
			s.releaseMediaFiles(savedFiles...)
			return model.Inspiration{}, err
		}
		caption := ""
		if i < len(in.Captions) {
			caption = strings.TrimSpace(in.Captions[i])
		}
		if caption == "" {
			base := filepath.Base(path)
			caption = strings.TrimSuffix(base, filepath.Ext(base))
		}
		savedFiles = append(savedFiles, file)
		figures = append(figures, model.DiagramImage{
			File:    file,
			Caption: caption,
		})
	}
	first := figures[0]
	insp, err := s.Store.CreateImageInspiration(first.File, first.Caption, in.Note, in.URL, in.Tags, figures[1:]...)
	if err != nil {
		s.releaseMediaFiles(savedFiles...)
		return model.Inspiration{}, err
	}
	return insp, nil
}

func (s *Service) addSubImageFiles(in AddSubImageFilesInput) (model.Inspiration, error) {
	if s.Media == nil {
		return model.Inspiration{}, errors.New("媒体存储未就绪")
	}
	if len(in.Files) == 0 {
		return model.Inspiration{}, errors.New("请至少提供一张本地子图路径")
	}
	savedFiles := make([]string, 0, len(in.Files))
	additions := make([]model.DiagramImage, 0, len(in.Files))
	for i, path := range in.Files {
		file, err := s.Media.SaveFile(path)
		if err != nil {
			s.releaseMediaFiles(savedFiles...)
			return model.Inspiration{}, err
		}
		caption := ""
		if i < len(in.Captions) {
			caption = strings.TrimSpace(in.Captions[i])
		}
		if caption == "" {
			base := filepath.Base(path)
			caption = strings.TrimSuffix(base, filepath.Ext(base))
		}
		savedFiles = append(savedFiles, file)
		additions = append(additions, model.DiagramImage{
			File:    file,
			Caption: caption,
		})
	}
	updated, err := s.Store.AddInspirationImages(in.InspirationID, additions)
	if err != nil {
		s.releaseMediaFiles(savedFiles...)
		return model.Inspiration{}, err
	}
	return updated, nil
}

func (s *Service) releaseMediaFiles(candidates ...string) {
	if s.Media == nil {
		return
	}
	files := make([]string, 0, len(candidates))
	for _, f := range candidates {
		if f != "" && !slices.Contains(files, f) {
			files = append(files, f)
		}
	}
	if len(files) == 0 {
		return
	}
	for _, insp := range s.Store.Snapshot().Inspirations {
		files = slices.DeleteFunc(files, func(f string) bool {
			if f == insp.Preview.ImageFile || f == insp.Preview.AvatarFile {
				return true
			}
			for _, img := range insp.Images {
				if f == img.File {
					return true
				}
			}
			return false
		})
	}
	s.Media.Remove(files...)
}

func decodeParams(raw json.RawMessage, dst any) error {
	if len(raw) == 0 || string(raw) == "null" {
		return errors.New("缺少必填参数")
	}
	if err := json.Unmarshal(raw, dst); err != nil {
		return fmt.Errorf("参数格式错误: %w", err)
	}
	return nil
}
