package store

import (
	"errors"
	"slices"
	"strings"
	"time"

	"schednautix/internal/linkpreview"
	"schednautix/internal/model"
)

// CreatePrompt saves a new reusable prompt in the Prompt Library.
func (s *Store) CreatePrompt(in model.CreatePromptInput) (model.Prompt, error) {
	content := strings.TrimSpace(in.Content)
	if content == "" {
		return model.Prompt{}, errors.New("Prompt 正文不能为空")
	}
	title := strings.TrimSpace(in.Title)
	if title == "" {
		title = truncateRunes(strings.TrimLeft(firstLine(content), "# "), 40)
		if title == "" {
			title = "未命名 Prompt"
		}
	}
	desc := strings.TrimSpace(in.Description)
	sourceURL := normalizeOptionalURL(in.SourceURL)
	// Do not extract #tags from prompt Content: markdown headings (# Role, ## Steps)
	// are common inside prompts and must stay untouched.
	tags := MergeTags(in.Tags, nil)

	s.mu.Lock()
	nowStr := s.now().Format(time.RFC3339)
	prompt := model.Prompt{
		ID:          newID("prm"),
		Title:       title,
		Content:     content,
		Description: desc,
		SourceURL:   sourceURL,
		Tags:        tags,
		CreatedAt:   nowStr,
		UpdatedAt:   nowStr,
	}
	s.data.Prompts = append([]model.Prompt{prompt}, s.data.Prompts...)
	snap, err := s.commitLocked()
	s.mu.Unlock()
	if err != nil {
		return model.Prompt{}, err
	}
	s.emit(snap)
	return clonePrompt(prompt), nil
}

// UpdatePrompt edits an existing prompt's metadata, content, tags and pin state.
func (s *Store) UpdatePrompt(in model.UpdatePromptInput) (model.Prompt, error) {
	content := strings.TrimSpace(in.Content)
	if content == "" {
		return model.Prompt{}, errors.New("Prompt 正文不能为空")
	}
	title := strings.TrimSpace(in.Title)
	if title == "" {
		title = truncateRunes(strings.TrimLeft(firstLine(content), "# "), 40)
		if title == "" {
			title = "未命名 Prompt"
		}
	}
	desc := strings.TrimSpace(in.Description)
	sourceURL := normalizeOptionalURL(in.SourceURL)
	tags := MergeTags(in.Tags, nil)

	s.mu.Lock()
	idx := s.promptIndexLocked(in.ID)
	if idx < 0 {
		s.mu.Unlock()
		return model.Prompt{}, errors.New("未找到对应 Prompt")
	}
	p := &s.data.Prompts[idx]
	p.Title = title
	p.Content = content
	p.Description = desc
	p.SourceURL = sourceURL
	p.Tags = tags
	p.Pinned = in.Pinned
	p.UpdatedAt = s.now().Format(time.RFC3339)
	updated := clonePrompt(*p)
	snap, err := s.commitLocked()
	s.mu.Unlock()
	if err != nil {
		return model.Prompt{}, err
	}
	s.emit(snap)
	return updated, nil
}

// DeletePrompt removes a prompt by ID.
func (s *Store) DeletePrompt(id string) error {
	s.mu.Lock()
	idx := s.promptIndexLocked(id)
	if idx < 0 {
		s.mu.Unlock()
		return nil
	}
	s.data.Prompts = slices.Delete(s.data.Prompts, idx, idx+1)
	snap, err := s.commitLocked()
	s.mu.Unlock()
	if err != nil {
		return err
	}
	s.emit(snap)
	return nil
}

// TogglePinPrompt pins or unpins a prompt.
func (s *Store) TogglePinPrompt(id string) (model.Prompt, error) {
	s.mu.Lock()
	idx := s.promptIndexLocked(id)
	if idx < 0 {
		s.mu.Unlock()
		return model.Prompt{}, errors.New("未找到对应 Prompt")
	}
	p := &s.data.Prompts[idx]
	p.Pinned = !p.Pinned
	p.UpdatedAt = s.now().Format(time.RFC3339)
	updated := clonePrompt(*p)
	snap, err := s.commitLocked()
	s.mu.Unlock()
	if err != nil {
		return model.Prompt{}, err
	}
	s.emit(snap)
	return updated, nil
}

// RecordPromptUse increments a prompt's usage counter and records the timestamp.
func (s *Store) RecordPromptUse(id string) (model.Prompt, error) {
	s.mu.Lock()
	idx := s.promptIndexLocked(id)
	if idx < 0 {
		s.mu.Unlock()
		return model.Prompt{}, errors.New("未找到对应 Prompt")
	}
	p := &s.data.Prompts[idx]
	p.UseCount++
	p.LastUsedAt = s.now().Format(time.RFC3339)
	updated := clonePrompt(*p)
	snap, err := s.commitLocked()
	s.mu.Unlock()
	if err != nil {
		return model.Prompt{}, err
	}
	s.emit(snap)
	return updated, nil
}

// Prompt returns one prompt by ID.
func (s *Store) Prompt(id string) (model.Prompt, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	idx := s.promptIndexLocked(id)
	if idx < 0 {
		return model.Prompt{}, false
	}
	return clonePrompt(s.data.Prompts[idx]), true
}

func (s *Store) promptIndexLocked(id string) int {
	return slices.IndexFunc(s.data.Prompts, func(p model.Prompt) bool { return p.ID == id })
}

func normalizeOptionalURL(raw string) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return ""
	}
	if target, err := linkpreview.Classify(trimmed); err == nil {
		return target.URL
	}
	return trimmed
}

func clonePrompt(p model.Prompt) model.Prompt {
	p.Tags = slices.Clone(p.Tags)
	if p.Tags == nil {
		p.Tags = []string{}
	}
	return p
}
