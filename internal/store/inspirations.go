package store

import (
	"errors"
	"slices"
	"strings"
	"time"

	"schednautix/internal/linkpreview"
	"schednautix/internal/model"
)

// CreateInspiration collects a link (or a plain idea) into the inspiration
// collection. A link that is already collected is not added twice: the new note
// and tags are merged into the existing entry and duplicate is true.
func (s *Store) CreateInspiration(in model.CreateInspirationInput) (insp model.Inspiration, duplicate bool, err error) {
	rawURL, note := linkpreview.ExtractURL(in.Text)
	if rawURL == "" && note == "" {
		return model.Inspiration{}, false, errors.New("请粘贴一个链接，或写下想记录的灵感")
	}

	insp = model.Inspiration{
		ID:   newID("isp"),
		Kind: model.InspirationText,
		Note: note,
		Tags: MergeTags(in.Tags, ExtractTagsFromText(note)),
		// A text-only entry has nothing to fetch.
		Preview: model.LinkPreview{State: model.PreviewReady},
	}
	if rawURL != "" {
		target, err := linkpreview.Classify(rawURL)
		if err != nil {
			return model.Inspiration{}, false, err
		}
		insp.URL = target.URL
		insp.Kind = target.Kind
		insp.Preview = model.LinkPreview{State: model.PreviewPending}
	}

	s.mu.Lock()
	nowStr := s.now().Format(time.RFC3339)
	if insp.URL != "" {
		if idx := s.inspirationIndexByURLLocked(insp.URL); idx >= 0 {
			existing := &s.data.Inspirations[idx]
			if note != "" && !strings.Contains(existing.Note, note) {
				existing.Note = strings.TrimSpace(existing.Note + "\n" + note)
			}
			existing.Tags = MergeTags(existing.Tags, insp.Tags)
			existing.UpdatedAt = nowStr
			merged := cloneInspiration(*existing)
			s.addKnownTagsLocked(merged.Tags)
			snap, err := s.commitLocked()
			s.mu.Unlock()
			if err != nil {
				return model.Inspiration{}, false, err
			}
			s.emit(snap)
			return merged, true, nil
		}
	}
	insp.CreatedAt, insp.UpdatedAt = nowStr, nowStr
	s.data.Inspirations = append([]model.Inspiration{insp}, s.data.Inspirations...)
	s.addKnownTagsLocked(insp.Tags)
	snap, err := s.commitLocked()
	s.mu.Unlock()
	if err != nil {
		return model.Inspiration{}, false, err
	}
	s.emit(snap)
	return cloneInspiration(insp), false, nil
}

// CreateImageInspiration stores a local diagram/image entry in the inspiration
// collection. An optional source URL inside note or sourceURL is kept for reference.
func (s *Store) CreateImageInspiration(
	imageFile string,
	title string,
	note string,
	sourceURL string,
	tags []string,
) (model.Inspiration, error) {
	if strings.TrimSpace(imageFile) == "" {
		return model.Inspiration{}, errors.New("图片文件不能为空")
	}
	cleanTitle := strings.TrimSpace(title)
	cleanNote := strings.TrimSpace(note)
	cleanURL := strings.TrimSpace(sourceURL)
	if cleanURL == "" && cleanNote != "" {
		if extracted, rest := linkpreview.ExtractURL(cleanNote); extracted != "" {
			if target, err := linkpreview.Classify(extracted); err == nil {
				cleanURL = target.URL
				cleanNote = rest
			}
		}
	} else if cleanURL != "" {
		if target, err := linkpreview.Classify(cleanURL); err == nil {
			cleanURL = target.URL
		} else {
			cleanURL = ""
		}
	}

	mergedTags := MergeTags(tags, ExtractTagsFromText(cleanNote))
	insp := model.Inspiration{
		ID:   newID("isp"),
		URL:  cleanURL,
		Kind: model.InspirationImage,
		Note: cleanNote,
		Tags: mergedTags,
		Preview: model.LinkPreview{
			State:     model.PreviewReady,
			SiteName:  "图解",
			Title:     cleanTitle,
			ImageFile: imageFile,
		},
	}

	s.mu.Lock()
	nowStr := s.now().Format(time.RFC3339)
	insp.CreatedAt, insp.UpdatedAt = nowStr, nowStr
	s.data.Inspirations = append([]model.Inspiration{insp}, s.data.Inspirations...)
	s.addKnownTagsLocked(insp.Tags)
	snap, err := s.commitLocked()
	s.mu.Unlock()
	if err != nil {
		return model.Inspiration{}, err
	}
	s.emit(snap)
	return cloneInspiration(insp), nil
}

// UpdateInspiration edits an inspiration's note, tags, pin and tried state.
func (s *Store) UpdateInspiration(in model.UpdateInspirationInput) (model.Inspiration, error) {
	note := strings.TrimSpace(in.Note)
	tags := MergeTags(in.Tags, ExtractTagsFromText(note))

	s.mu.Lock()
	idx := s.inspirationIndexLocked(in.ID)
	if idx < 0 {
		s.mu.Unlock()
		return model.Inspiration{}, errors.New("未找到对应灵感")
	}
	insp := &s.data.Inspirations[idx]
	if insp.URL == "" && insp.Kind != model.InspirationImage && note == "" {
		s.mu.Unlock()
		return model.Inspiration{}, errors.New("灵感内容不能为空")
	}
	insp.Note = note
	insp.Tags = tags
	insp.Pinned = in.Pinned
	s.setInspirationTriedLocked(insp, in.Tried)
	insp.UpdatedAt = s.now().Format(time.RFC3339)
	updated := cloneInspiration(*insp)
	s.addKnownTagsLocked(tags)
	snap, err := s.commitLocked()
	s.mu.Unlock()
	if err != nil {
		return model.Inspiration{}, err
	}
	s.emit(snap)
	return updated, nil
}

// DeleteInspiration removes an inspiration and returns it, so the caller can
// release its cached images. found is false when the ID is unknown.
func (s *Store) DeleteInspiration(id string) (removed model.Inspiration, found bool, err error) {
	s.mu.Lock()
	idx := s.inspirationIndexLocked(id)
	if idx < 0 {
		s.mu.Unlock()
		return model.Inspiration{}, false, nil
	}
	removed = s.data.Inspirations[idx]
	s.data.Inspirations = slices.Delete(s.data.Inspirations, idx, idx+1)
	for i := range s.data.Tasks {
		if s.data.Tasks[i].InspirationID == id {
			s.data.Tasks[i].InspirationID = ""
		}
	}
	snap, err := s.commitLocked()
	s.mu.Unlock()
	if err != nil {
		return model.Inspiration{}, false, err
	}
	s.emit(snap)
	return removed, true, nil
}

// Inspiration returns one inspiration by ID.
func (s *Store) Inspiration(id string) (model.Inspiration, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	idx := s.inspirationIndexLocked(id)
	if idx < 0 {
		return model.Inspiration{}, false
	}
	return cloneInspiration(s.data.Inspirations[idx]), true
}

// SetInspirationPreview stores the outcome of a preview fetch and returns the
// preview it replaced.
func (s *Store) SetInspirationPreview(id string, preview model.LinkPreview) (previous model.LinkPreview, err error) {
	s.mu.Lock()
	idx := s.inspirationIndexLocked(id)
	if idx < 0 {
		s.mu.Unlock()
		return model.LinkPreview{}, errors.New("未找到对应灵感")
	}
	previous = s.data.Inspirations[idx].Preview
	s.data.Inspirations[idx].Preview = preview
	snap, err := s.commitLocked()
	s.mu.Unlock()
	if err != nil {
		return model.LinkPreview{}, err
	}
	s.emit(snap)
	return previous, nil
}

// ConvertInspirationToTask plans to try an inspiration: it adds a task that links
// back to it. Completing that task marks the inspiration as tried.
func (s *Store) ConvertInspirationToTask(in model.ConvertInspirationInput) (model.Task, error) {
	dateStr := strings.TrimSpace(in.Date)
	if dateStr == "" {
		dateStr = s.now().Format("2006-01-02")
	}
	if !datePattern.MatchString(dateStr) {
		return model.Task{}, errors.New("日期格式需为 YYYY-MM-DD")
	}

	s.mu.Lock()
	idx := s.inspirationIndexLocked(in.InspirationID)
	if idx < 0 {
		s.mu.Unlock()
		return model.Task{}, errors.New("未找到对应灵感")
	}
	insp := s.data.Inspirations[idx]
	blockID := in.BlockID
	if !s.hasBlockLocked(blockID) {
		if len(s.data.Blocks) == 0 {
			s.mu.Unlock()
			return model.Task{}, errors.New("请先创建一个色块分区")
		}
		blockID = s.data.Blocks[0].ID
	}

	noteParts := []string{}
	if insp.URL != "" {
		noteParts = append(noteParts, insp.URL)
	}
	if insp.Note != "" && insp.Note != InspirationHeadline(insp) {
		noteParts = append(noteParts, insp.Note)
	}
	task := model.Task{
		ID:            newID("tsk"),
		BlockID:       blockID,
		Date:          dateStr,
		NoRollover:    dateStr < s.now().Format("2006-01-02"),
		Title:         "试试：" + InspirationHeadline(insp),
		Note:          strings.Join(noteParts, "\n"),
		Tags:          slices.Clone(insp.Tags),
		InspirationID: insp.ID,
		Order:         s.nextTaskOrderLocked(blockID, dateStr),
		CreatedAt:     s.now().Format(time.RFC3339),
	}
	if task.Tags == nil {
		task.Tags = []string{}
	}
	s.data.Tasks = append(s.data.Tasks, task)
	snap, err := s.commitLocked()
	s.mu.Unlock()
	if err != nil {
		return model.Task{}, err
	}
	s.emit(snap)
	return task, nil
}

// InspirationHeadline is the one-line name of an inspiration: its preview title,
// else the post's author and opening words, else the note or the link.
func InspirationHeadline(insp model.Inspiration) string {
	p := insp.Preview
	if insp.Kind == model.InspirationImage {
		switch {
		case insp.Note != "":
			return truncateRunes(firstLine(insp.Note), 60)
		case p.Title != "":
			return truncateRunes(p.Title, 60)
		default:
			return "架构图解"
		}
	}
	switch {
	case p.Title != "":
		return truncateRunes(p.Title, 60)
	case p.Description != "" && p.AuthorHandle != "":
		return "@" + p.AuthorHandle + "：" + truncateRunes(firstLine(p.Description), 40)
	case p.Description != "":
		return truncateRunes(firstLine(p.Description), 60)
	case insp.Note != "":
		return truncateRunes(firstLine(insp.Note), 60)
	default:
		return insp.URL
	}
}

func firstLine(s string) string {
	line, _, _ := strings.Cut(strings.TrimSpace(s), "\n")
	return strings.TrimSpace(line)
}

func truncateRunes(s string, n int) string {
	r := []rune(s)
	if len(r) <= n {
		return s
	}
	return string(r[:n]) + "…"
}

func (s *Store) inspirationIndexLocked(id string) int {
	return slices.IndexFunc(s.data.Inspirations, func(i model.Inspiration) bool { return i.ID == id })
}

func (s *Store) inspirationIndexByURLLocked(url string) int {
	return slices.IndexFunc(s.data.Inspirations, func(i model.Inspiration) bool { return i.URL == url })
}

func (s *Store) setInspirationTriedLocked(insp *model.Inspiration, tried bool) {
	if insp.Tried == tried {
		return
	}
	insp.Tried = tried
	insp.TriedAt = ""
	if tried {
		insp.TriedAt = s.now().Format(time.RFC3339)
	}
}

// markInspirationTriedLocked records that the task planned from an inspiration
// was completed.
func (s *Store) markInspirationTriedLocked(inspirationID string) {
	if inspirationID == "" {
		return
	}
	if idx := s.inspirationIndexLocked(inspirationID); idx >= 0 {
		s.setInspirationTriedLocked(&s.data.Inspirations[idx], true)
	}
}

func (s *Store) nextTaskOrderLocked(blockID, date string) int {
	maxOrder := -1
	for _, t := range s.data.Tasks {
		if t.BlockID == blockID && t.Date == date && t.Order > maxOrder {
			maxOrder = t.Order
		}
	}
	return maxOrder + 1
}

func cloneInspiration(i model.Inspiration) model.Inspiration {
	i.Tags = slices.Clone(i.Tags)
	if i.Tags == nil {
		i.Tags = []string{}
	}
	i.Preview.Topics = slices.Clone(i.Preview.Topics)
	return i
}
