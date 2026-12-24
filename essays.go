package main

import (
	"context"
	"errors"
	"os"
	"strings"

	"github.com/egoist/mygo"

	"schednautix/internal/model"
	"schednautix/internal/workspace"
)

// CreateEssay starts a new essay ("随笔"), blank or with initial text.
func (a *AppService) CreateEssay(in model.CreateEssayInput) (model.Essay, error) {
	st, err := a.requireStore()
	if err != nil {
		return model.Essay{}, err
	}
	return st.CreateEssay(in)
}

// UpdateEssay autosaves an essay; the result reports a conflict instead of overwriting newer text.
func (a *AppService) UpdateEssay(in model.UpdateEssayInput) (model.UpdateEssayResult, error) {
	st, err := a.requireStore()
	if err != nil {
		return model.UpdateEssayResult{}, err
	}
	return st.UpdateEssay(in)
}

// TogglePinEssay pins or unpins an essay.
func (a *AppService) TogglePinEssay(id string) (model.Essay, error) {
	st, err := a.requireStore()
	if err != nil {
		return model.Essay{}, err
	}
	return st.TogglePinEssay(id)
}

// DeleteEssay removes an essay and its materials.
func (a *AppService) DeleteEssay(id string) error {
	st, err := a.requireStore()
	if err != nil {
		return err
	}
	return st.DeleteEssay(id)
}

// AddEssayMaterial files a passing idea beside an essay.
func (a *AppService) AddEssayMaterial(in model.AddEssayMaterialInput) (model.Essay, error) {
	st, err := a.requireStore()
	if err != nil {
		return model.Essay{}, err
	}
	return st.AddEssayMaterial(in)
}

// UpdateEssayMaterial edits the content of an existing essay material.
func (a *AppService) UpdateEssayMaterial(in model.UpdateEssayMaterialInput) (model.Essay, error) {
	st, err := a.requireStore()
	if err != nil {
		return model.Essay{}, err
	}
	return st.UpdateEssayMaterial(in)
}

// SetEssayMaterialUsed marks a material as worked into the text, or not yet.
func (a *AppService) SetEssayMaterialUsed(essayID string, materialID string, used bool) (model.Essay, error) {
	st, err := a.requireStore()
	if err != nil {
		return model.Essay{}, err
	}
	return st.SetEssayMaterialUsed(essayID, materialID, used)
}

// DeleteEssayMaterial removes one material from an essay.
func (a *AppService) DeleteEssayMaterial(essayID string, materialID string) (model.Essay, error) {
	st, err := a.requireStore()
	if err != nil {
		return model.Essay{}, err
	}
	return st.DeleteEssayMaterial(essayID, materialID)
}

// ConvertNoteToEssay moves a quick note into a new essay.
func (a *AppService) ConvertNoteToEssay(noteID string) (model.Essay, error) {
	st, err := a.requireStore()
	if err != nil {
		return model.Essay{}, err
	}
	return st.ConvertNoteToEssay(noteID)
}

// ExportEssay asks where to save an essay as a Markdown file; the path is empty when cancelled.
func (a *AppService) ExportEssay(ctx context.Context, id string) (string, error) {
	st, err := a.requireStore()
	if err != nil {
		return "", err
	}
	var essay *model.Essay
	snap := st.Snapshot()
	for i := range snap.Essays {
		if snap.Essays[i].ID == id {
			essay = &snap.Essays[i]
			break
		}
	}
	if essay == nil {
		return "", errors.New("未找到对应随笔")
	}
	fileName := strings.NewReplacer("/", "-", "\\", "-", ":", "-").Replace(workspace.EssayTitle(*essay))
	path, err := mygo.Dialog.Save(mygo.SaveDialogOptions{
		Parent:      mygo.CallerWindow(ctx),
		Title:       "导出随笔",
		DefaultPath: fileName + ".md",
		Filters:     []mygo.FileFilter{{Name: "Markdown", Extensions: []string{"md"}}},
	})
	if err != nil || path == "" {
		return "", err
	}
	return path, os.WriteFile(path, []byte(workspace.EssayMarkdown(*essay)), 0o600)
}
