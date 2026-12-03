package store

import (
	"errors"
	"slices"
	"strings"
	"time"

	"schednautix/internal/model"
)

// UpsertDayMark adds a calendar annotation, or edits the one named by in.ID.
func (s *Store) UpsertDayMark(in model.UpsertDayMarkInput) (model.DayMark, error) {
	title := strings.TrimSpace(in.Title)
	if title == "" {
		return model.DayMark{}, errors.New("标注内容不能为空")
	}
	date := strings.TrimSpace(in.Date)
	if !datePattern.MatchString(date) {
		return model.DayMark{}, errors.New("日期格式需为 YYYY-MM-DD")
	}
	color := normalizeColor(in.Color)

	s.mu.Lock()
	var saved model.DayMark
	if in.ID != "" {
		idx := slices.IndexFunc(s.data.DayMarks, func(m model.DayMark) bool { return m.ID == in.ID })
		if idx < 0 {
			s.mu.Unlock()
			return model.DayMark{}, errors.New("未找到对应标注")
		}
		m := &s.data.DayMarks[idx]
		m.Date, m.Title, m.Color, m.Yearly = date, title, color, in.Yearly
		saved = *m
	} else {
		saved = model.DayMark{
			ID:        newID("dmk"),
			Date:      date,
			Title:     title,
			Color:     color,
			Yearly:    in.Yearly,
			CreatedAt: s.now().Format(time.RFC3339),
		}
		s.data.DayMarks = append(s.data.DayMarks, saved)
	}
	snap, err := s.commitLocked()
	s.mu.Unlock()
	if err != nil {
		return model.DayMark{}, err
	}
	s.emit(snap)
	return saved, nil
}

// DeleteDayMark removes a calendar annotation by ID.
func (s *Store) DeleteDayMark(id string) error {
	s.mu.Lock()
	idx := slices.IndexFunc(s.data.DayMarks, func(m model.DayMark) bool { return m.ID == id })
	if idx < 0 {
		s.mu.Unlock()
		return nil
	}
	s.data.DayMarks = slices.Delete(s.data.DayMarks, idx, idx+1)
	snap, err := s.commitLocked()
	s.mu.Unlock()
	if err != nil {
		return err
	}
	s.emit(snap)
	return nil
}

// SetTaskDeadline marks a task's date as its due date (DDL), or clears the mark.
func (s *Store) SetTaskDeadline(taskID string, deadline bool) (model.Task, error) {
	s.mu.Lock()
	idx := slices.IndexFunc(s.data.Tasks, func(t model.Task) bool { return t.ID == taskID })
	if idx < 0 {
		s.mu.Unlock()
		return model.Task{}, errors.New("未找到对应任务")
	}
	s.data.Tasks[idx].Deadline = deadline
	updated := cloneTask(s.data.Tasks[idx])
	snap, err := s.commitLocked()
	s.mu.Unlock()
	if err != nil {
		return model.Task{}, err
	}
	s.emit(snap)
	return updated, nil
}
