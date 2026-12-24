package store

import (
	"errors"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"schednautix/internal/model"
)

// noteTitleMaxRunes is how long a note's first line may be to become an essay title.
const noteTitleMaxRunes = 40

var (
	errEssayNotFound    = errors.New("未找到对应随笔")
	errMaterialNotFound = errors.New("未找到对应素材")
)

// CreateEssay starts an essay. Everything may be empty: a blank page is where writing begins.
func (s *Store) CreateEssay(in model.CreateEssayInput) (model.Essay, error) {
	s.mu.Lock()
	essay := s.insertEssayLocked(in)
	snap, err := s.commitLocked()
	s.mu.Unlock()
	if err != nil {
		return model.Essay{}, err
	}
	s.emit(snap)
	return cloneEssay(essay), nil
}

func (s *Store) insertEssayLocked(in model.CreateEssayInput) model.Essay {
	nowStr := s.now().Format(time.RFC3339)
	essay := model.Essay{
		ID:      newID("esy"),
		Title:   strings.TrimSpace(in.Title),
		Content: in.Content,
		// As with prompts, #tags are not read from the text: it is Markdown.
		Tags:      MergeTags(in.Tags, nil),
		Revision:  1,
		Materials: []model.EssayMaterial{},
		CreatedAt: nowStr,
		UpdatedAt: nowStr,
	}
	s.data.Essays = append([]model.Essay{essay}, s.data.Essays...)
	return essay
}

// UpdateEssay saves an essay's title, text and tags. When BaseRevision is set and
// the essay has changed since, nothing is written and the result carries the
// current essay with Conflict set, so that no writer silently overwrites another.
func (s *Store) UpdateEssay(in model.UpdateEssayInput) (model.UpdateEssayResult, error) {
	tags := MergeTags(in.Tags, nil)

	s.mu.Lock()
	idx := s.essayIndexLocked(in.ID)
	if idx < 0 {
		s.mu.Unlock()
		return model.UpdateEssayResult{}, errEssayNotFound
	}
	e := &s.data.Essays[idx]
	if in.BaseRevision != 0 && in.BaseRevision != e.Revision {
		current := cloneEssay(*e)
		s.mu.Unlock()
		return model.UpdateEssayResult{Essay: current, Conflict: true}, nil
	}
	if e.Title == in.Title && e.Content == in.Content && slices.Equal(e.Tags, tags) {
		current := cloneEssay(*e)
		s.mu.Unlock()
		return model.UpdateEssayResult{Essay: current}, nil
	}
	// Text is kept exactly as typed: autosave runs mid-sentence, and trimming would
	// eat the space or line break just entered.
	e.Title = in.Title
	e.Content = in.Content
	e.Tags = tags
	e.Revision++
	e.UpdatedAt = s.now().Format(time.RFC3339)
	updated := cloneEssay(*e)
	snap, err := s.commitLocked()
	s.mu.Unlock()
	if err != nil {
		return model.UpdateEssayResult{}, err
	}
	s.emit(snap)
	return model.UpdateEssayResult{Essay: updated}, nil
}

// TogglePinEssay pins or unpins an essay.
func (s *Store) TogglePinEssay(id string) (model.Essay, error) {
	return s.changeEssay(id, func(e *model.Essay) error {
		e.Pinned = !e.Pinned
		return nil
	})
}

// DeleteEssay removes an essay together with its materials.
func (s *Store) DeleteEssay(id string) error {
	s.mu.Lock()
	idx := s.essayIndexLocked(id)
	if idx < 0 {
		s.mu.Unlock()
		return errEssayNotFound
	}
	s.data.Essays = slices.Delete(s.data.Essays, idx, idx+1)
	snap, err := s.commitLocked()
	s.mu.Unlock()
	if err != nil {
		return err
	}
	s.emit(snap)
	return nil
}

// AddEssayMaterial files a passing idea beside an essay without touching its text.
func (s *Store) AddEssayMaterial(in model.AddEssayMaterialInput) (model.Essay, error) {
	content := strings.TrimSpace(in.Content)
	if content == "" {
		return model.Essay{}, errors.New("素材内容不能为空")
	}
	return s.changeEssay(in.EssayID, func(e *model.Essay) error {
		nowStr := s.now().Format(time.RFC3339)
		e.Materials = append([]model.EssayMaterial{{
			ID:        newID("mat"),
			Content:   content,
			CreatedAt: nowStr,
		}}, e.Materials...)
		e.UpdatedAt = nowStr
		return nil
	})
}

// UpdateEssayMaterial edits one material's text without touching the essay's text or revision.
func (s *Store) UpdateEssayMaterial(in model.UpdateEssayMaterialInput) (model.Essay, error) {
	content := strings.TrimSpace(in.Content)
	if content == "" {
		return model.Essay{}, errors.New("素材内容不能为空")
	}
	return s.changeEssay(in.EssayID, func(e *model.Essay) error {
		idx := materialIndex(*e, in.MaterialID)
		if idx < 0 {
			return errMaterialNotFound
		}
		if e.Materials[idx].Content == content {
			return nil
		}
		e.Materials[idx].Content = content
		e.UpdatedAt = s.now().Format(time.RFC3339)
		return nil
	})
}

// SetEssayMaterialUsed records whether a material has been worked into the text.
func (s *Store) SetEssayMaterialUsed(essayID, materialID string, used bool) (model.Essay, error) {
	return s.changeEssay(essayID, func(e *model.Essay) error {
		idx := materialIndex(*e, materialID)
		if idx < 0 {
			return errMaterialNotFound
		}
		e.Materials[idx].Used = used
		return nil
	})
}

// DeleteEssayMaterial removes one material from an essay.
func (s *Store) DeleteEssayMaterial(essayID, materialID string) (model.Essay, error) {
	return s.changeEssay(essayID, func(e *model.Essay) error {
		idx := materialIndex(*e, materialID)
		if idx < 0 {
			return errMaterialNotFound
		}
		e.Materials = slices.Delete(e.Materials, idx, idx+1)
		return nil
	})
}

// ConvertNoteToEssay moves a quick note into a new essay. A short first line
// followed by more text becomes the title.
func (s *Store) ConvertNoteToEssay(noteID string) (model.Essay, error) {
	s.mu.Lock()
	idx := slices.IndexFunc(s.data.Notes, func(n model.QuickNote) bool { return n.ID == noteID })
	if idx < 0 {
		s.mu.Unlock()
		return model.Essay{}, errors.New("未找到对应随手记")
	}
	note := s.data.Notes[idx]
	in := model.CreateEssayInput{Content: note.Content, Tags: note.Tags}
	if first, rest, multiline := strings.Cut(note.Content, "\n"); multiline &&
		utf8.RuneCountInString(first) <= noteTitleMaxRunes {
		in.Title = strings.TrimSpace(strings.TrimLeft(first, "# "))
		in.Content = strings.TrimLeft(rest, "\r\n")
	}
	s.data.Notes = slices.Delete(s.data.Notes, idx, idx+1)
	essay := s.insertEssayLocked(in)
	snap, err := s.commitLocked()
	s.mu.Unlock()
	if err != nil {
		return model.Essay{}, err
	}
	s.emit(snap)
	return cloneEssay(essay), nil
}

// changeEssay applies a change that leaves the essay's own text alone, so it does
// not count as a new revision.
func (s *Store) changeEssay(id string, change func(*model.Essay) error) (model.Essay, error) {
	s.mu.Lock()
	idx := s.essayIndexLocked(id)
	if idx < 0 {
		s.mu.Unlock()
		return model.Essay{}, errEssayNotFound
	}
	if err := change(&s.data.Essays[idx]); err != nil {
		s.mu.Unlock()
		return model.Essay{}, err
	}
	updated := cloneEssay(s.data.Essays[idx])
	snap, err := s.commitLocked()
	s.mu.Unlock()
	if err != nil {
		return model.Essay{}, err
	}
	s.emit(snap)
	return updated, nil
}

func (s *Store) essayIndexLocked(id string) int {
	return slices.IndexFunc(s.data.Essays, func(e model.Essay) bool { return e.ID == id })
}

func materialIndex(e model.Essay, id string) int {
	return slices.IndexFunc(e.Materials, func(m model.EssayMaterial) bool { return m.ID == id })
}

func cloneEssay(e model.Essay) model.Essay {
	// Appending to a non-nil slice keeps empty lists as [] in JSON.
	e.Tags = append([]string{}, e.Tags...)
	e.Materials = append([]model.EssayMaterial{}, e.Materials...)
	return e
}
