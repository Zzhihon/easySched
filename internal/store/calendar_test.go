package store

import (
	"testing"

	"schednautix/internal/model"
)

func TestDayMarks(t *testing.T) {
	s := openTestStore(t)

	mark, err := s.UpsertDayMark(model.UpsertDayMarkInput{Date: "2026-12-10", Title: " 发版日 ", Color: "nope"})
	if err != nil || mark.Title != "发版日" || mark.Color != model.ColorSky || mark.ID == "" {
		t.Fatalf("UpsertDayMark: %+v, %v", mark, err)
	}
	edited, err := s.UpsertDayMark(model.UpsertDayMarkInput{ID: mark.ID, Date: "2026-12-11", Title: "发版日（改期）", Color: model.ColorRose, Yearly: true})
	if err != nil || edited.Date != "2026-12-11" || !edited.Yearly || edited.Color != model.ColorRose || edited.CreatedAt != mark.CreatedAt {
		t.Errorf("edit: %+v, %v", edited, err)
	}
	for _, bad := range []model.UpsertDayMarkInput{
		{Date: "2026-12-10", Title: " "},
		{Date: "12/10", Title: "x"},
		{ID: "dmk_missing", Date: "2026-12-10", Title: "x"},
	} {
		if _, err := s.UpsertDayMark(bad); err == nil {
			t.Errorf("accepted %+v", bad)
		}
	}
	if got := s.Snapshot().DayMarks; len(got) != 1 {
		t.Fatalf("want 1 mark, got %+v", got)
	}
	reopened, err := Open(s.FilePath())
	if err != nil || len(reopened.Snapshot().DayMarks) != 1 {
		t.Errorf("reload: %v", err)
	}
	if err := s.DeleteDayMark(mark.ID); err != nil || len(s.Snapshot().DayMarks) != 0 {
		t.Errorf("DeleteDayMark: %v", err)
	}
}

func TestDeadlineStaysOnItsDate(t *testing.T) {
	s := openTestStore(t) // the clock reads 2026-12-04
	blockID := s.Snapshot().Blocks[0].ID

	ddl, err := s.CreateTask(model.CreateTaskInput{BlockID: blockID, Date: "2026-12-10", Title: "交论文 #学校", Deadline: true})
	if err != nil || !ddl.Deadline || ddl.Date != "2026-12-10" {
		t.Fatalf("CreateTask: %+v, %v", ddl, err)
	}
	plain, _ := s.CreateTask(model.CreateTaskInput{BlockID: blockID, Date: "2026-12-10", Title: "普通任务"})

	// Editing a task leaves its deadline mark alone.
	updated, err := s.UpdateTask(model.UpdateTaskInput{ID: ddl.ID, BlockID: blockID, Date: ddl.Date, Title: "交论文终稿", Tags: ddl.Tags})
	if err != nil || !updated.Deadline {
		t.Errorf("UpdateTask cleared the deadline: %+v, %v", updated, err)
	}

	// Once the date has passed, neither kind of bulk move takes the deadline along.
	if _, err := s.RolloverOverdueTasks("2026-12-12", true); err != nil {
		t.Fatal(err)
	}
	if _, err := s.RolloverOverdueTasks("2026-12-13", false); err != nil {
		t.Fatal(err)
	}
	if moved, _ := s.CarryOverTasks("2026-12-10", "2026-12-13"); moved != 0 {
		t.Errorf("carry over moved %d tasks, want 0", moved)
	}
	for _, task := range s.Snapshot().Tasks {
		switch task.ID {
		case ddl.ID:
			if task.Date != "2026-12-10" {
				t.Errorf("deadline moved to %s", task.Date)
			}
		case plain.ID:
			if task.Date != "2026-12-13" {
				t.Errorf("plain task on %s, want 2026-12-13", task.Date)
			}
		}
	}

	// Typing #ddl anywhere a task is created marks it as a deadline.
	tagged, err := s.CreateTask(model.CreateTaskInput{BlockID: blockID, Date: "2026-12-20", Title: "续签合同 #DDL"})
	if err != nil || !tagged.Deadline {
		t.Errorf("#ddl tag: %+v, %v", tagged, err)
	}

	cleared, err := s.SetTaskDeadline(ddl.ID, false)
	if err != nil || cleared.Deadline {
		t.Errorf("SetTaskDeadline: %+v, %v", cleared, err)
	}
	if _, err := s.SetTaskDeadline("tsk_missing", true); err == nil {
		t.Error("SetTaskDeadline accepted an unknown task")
	}
}
