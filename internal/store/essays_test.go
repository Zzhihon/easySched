package store

import (
	"path/filepath"
	"testing"
	"time"

	"schednautix/internal/model"
)

func openEssayStore(t *testing.T) (*Store, string) {
	t.Helper()
	path := filepath.Join(t.TempDir(), "data.json")
	st, err := openWithClock(path, func() time.Time { return time.Date(2026, 12, 24, 9, 0, 0, 0, time.Local) })
	if err != nil {
		t.Fatal(err)
	}
	return st, path
}

func TestEssayIsKeptAcrossSittings(t *testing.T) {
	st, path := openEssayStore(t)
	e, err := st.CreateEssay(model.CreateEssayInput{})
	if err != nil {
		t.Fatal(err)
	}
	// Autosave runs mid-sentence: trailing whitespace must survive.
	text := "## 一月\n#不是标签\n今年最大的变化是 "
	res, err := st.UpdateEssay(model.UpdateEssayInput{ID: e.ID, Title: "2026 年度总结", Content: text, Tags: []string{"#总结"}, BaseRevision: e.Revision})
	if err != nil || res.Conflict {
		t.Fatalf("update: %+v %v", res, err)
	}
	if _, err := st.AddEssayMaterial(model.AddEssayMaterialInput{EssayID: e.ID, Content: " 搬家那天的雨 "}); err != nil {
		t.Fatal(err)
	}

	reopened, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	got := reopened.Snapshot().Essays[0]
	if got.Title != "2026 年度总结" || got.Content != text || len(got.Tags) != 1 || got.Tags[0] != "总结" {
		t.Errorf("text changed: %+v", got)
	}
	if len(got.Materials) != 1 || got.Materials[0].Content != "搬家那天的雨" || got.Materials[0].Used {
		t.Errorf("materials: %+v", got.Materials)
	}
}

func TestEssayConflictDoesNotOverwrite(t *testing.T) {
	st, _ := openEssayStore(t)
	e, _ := st.CreateEssay(model.CreateEssayInput{Title: "总结", Content: "原文"})
	if _, err := st.UpdateEssay(model.UpdateEssayInput{ID: e.ID, Title: "总结", Content: "AI 改过", BaseRevision: e.Revision}); err != nil {
		t.Fatal(err)
	}
	res, err := st.UpdateEssay(model.UpdateEssayInput{ID: e.ID, Title: "总结", Content: "本地草稿", BaseRevision: e.Revision})
	if err != nil || !res.Conflict || res.Essay.Content != "AI 改过" {
		t.Fatalf("expected conflict carrying the current text, got %+v %v", res, err)
	}
	if got := st.Snapshot().Essays[0].Content; got != "AI 改过" {
		t.Errorf("conflicting save overwrote text: %q", got)
	}
}

func TestEssayMaterialsLeaveRevisionAlone(t *testing.T) {
	st, _ := openEssayStore(t)
	e, _ := st.CreateEssay(model.CreateEssayInput{Title: "总结"})
	withMat, err := st.AddEssayMaterial(model.AddEssayMaterialInput{EssayID: e.ID, Content: "灵感"})
	if err != nil {
		t.Fatal(err)
	}
	matID := withMat.Materials[0].ID
	edited, err := st.UpdateEssayMaterial(model.UpdateEssayMaterialInput{
		EssayID:    e.ID,
		MaterialID: matID,
		Content:    " 补充后的灵感 ",
	})
	if err != nil || edited.Materials[0].Content != "补充后的灵感" {
		t.Fatalf("update material: %+v %v", edited, err)
	}
	if edited.Revision != e.Revision {
		t.Errorf("revision moved on material edit from %d to %d", e.Revision, edited.Revision)
	}
	if _, err := st.UpdateEssayMaterial(model.UpdateEssayMaterialInput{
		EssayID:    e.ID,
		MaterialID: matID,
		Content:    "   ",
	}); err == nil {
		t.Error("empty material update accepted")
	}
	if _, err := st.UpdateEssayMaterial(model.UpdateEssayMaterialInput{
		EssayID:    e.ID,
		MaterialID: "mat_missing",
		Content:    "x",
	}); err == nil {
		t.Error("missing material update accepted")
	}
	used, err := st.SetEssayMaterialUsed(e.ID, matID, true)
	if err != nil || !used.Materials[0].Used {
		t.Fatalf("mark used: %+v %v", used, err)
	}
	// Otherwise capturing an idea mid-writing would turn the next autosave into a conflict.
	if used.Revision != e.Revision {
		t.Errorf("revision moved from %d to %d", e.Revision, used.Revision)
	}
	left, err := st.DeleteEssayMaterial(e.ID, matID)
	if err != nil || len(left.Materials) != 0 {
		t.Fatalf("delete material: %+v %v", left, err)
	}
	if _, err := st.AddEssayMaterial(model.AddEssayMaterialInput{EssayID: e.ID, Content: "  "}); err == nil {
		t.Error("empty material accepted")
	}
}

func TestConvertNoteToEssay(t *testing.T) {
	st, _ := openEssayStore(t)
	for _, tc := range []struct{ note, title, content string }{
		{"2026 总结\n\n先列几件大事", "2026 总结", "先列几件大事"},
		{"只有一句话", "", "只有一句话"},
	} {
		n, err := st.CreateNote(model.CreateNoteInput{Content: tc.note, Tags: []string{"年终"}})
		if err != nil {
			t.Fatal(err)
		}
		e, err := st.ConvertNoteToEssay(n.ID)
		if err != nil {
			t.Fatal(err)
		}
		if e.Title != tc.title || e.Content != tc.content || len(e.Tags) != 1 {
			t.Errorf("%q became %+v", tc.note, e)
		}
		for _, left := range st.Snapshot().Notes {
			if left.ID == n.ID {
				t.Error("note was not moved")
			}
		}
	}
}
