package store

import (
	"path/filepath"
	"testing"
	"time"

	"schednautix/internal/model"
)

func openTestStore(t *testing.T) *Store {
	t.Helper()
	clock := func() time.Time { return time.Date(2026, 12, 4, 9, 0, 0, 0, time.Local) }
	s, err := openWithClock(filepath.Join(t.TempDir(), "data.json"), clock)
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func TestCreateInspiration(t *testing.T) {
	s := openTestStore(t)

	insp, dup, err := s.CreateInspiration(model.CreateInspirationInput{Text: "桌面框架 https://twitter.com/jack/status/20?s=20 #工具"})
	if err != nil || dup {
		t.Fatalf("CreateInspiration: %v, duplicate=%v", err, dup)
	}
	if insp.Kind != model.InspirationX || insp.URL != "https://x.com/i/status/20" || insp.Note != "桌面框架 #工具" ||
		len(insp.Tags) != 1 || insp.Tags[0] != "工具" || insp.Preview.State != model.PreviewPending {
		t.Errorf("unexpected inspiration: %+v", insp)
	}

	// The same post shared another way merges into the first entry.
	again, dup, err := s.CreateInspiration(model.CreateInspirationInput{Text: "https://x.com/jack/status/20 值得细看", Tags: []string{"待读"}})
	if err != nil || !dup || again.ID != insp.ID {
		t.Fatalf("duplicate: %+v, duplicate=%v, %v", again, dup, err)
	}
	if again.Note != "桌面框架 #工具\n值得细看" || len(again.Tags) != 2 {
		t.Errorf("merged note = %q, tags = %v", again.Note, again.Tags)
	}

	idea, _, err := s.CreateInspiration(model.CreateInspirationInput{Text: "用 e-ink 屏做一个日程摆件"})
	if err != nil || idea.Kind != model.InspirationText || idea.URL != "" || idea.Preview.State != model.PreviewReady {
		t.Errorf("text idea: %+v, %v", idea, err)
	}
	if _, _, err := s.CreateInspiration(model.CreateInspirationInput{Text: "  "}); err == nil {
		t.Error("empty input was accepted")
	}

	snap := s.Snapshot()
	if len(snap.Inspirations) != 2 || snap.Inspirations[0].ID != idea.ID {
		t.Errorf("want 2 inspirations, newest first; got %+v", snap.Inspirations)
	}
	for _, tag := range []string{"工具", "待读"} {
		found := false
		for _, known := range snap.KnownTags {
			found = found || known == tag
		}
		if !found {
			t.Errorf("tag %q missing from known tags %v", tag, snap.KnownTags)
		}
	}

	// Inspirations survive a reload.
	reopened, err := Open(s.FilePath())
	if err != nil || len(reopened.Snapshot().Inspirations) != 2 {
		t.Errorf("reload: %v", err)
	}
}

func TestInspirationPreviewAndDelete(t *testing.T) {
	s := openTestStore(t)
	insp, _, _ := s.CreateInspiration(model.CreateInspirationInput{Text: "https://github.com/egoist/mygo"})

	ready := model.LinkPreview{State: model.PreviewReady, Title: "egoist/mygo", ImageFile: "a.png"}
	prev, err := s.SetInspirationPreview(insp.ID, ready)
	if err != nil || prev.State != model.PreviewPending {
		t.Fatalf("SetInspirationPreview: %+v, %v", prev, err)
	}
	if got, _ := s.Inspiration(insp.ID); got.Preview.Title != "egoist/mygo" {
		t.Errorf("preview not stored: %+v", got.Preview)
	}

	removed, found, err := s.DeleteInspiration(insp.ID)
	if err != nil || !found || removed.Preview.ImageFile != "a.png" {
		t.Errorf("DeleteInspiration: %+v, %v, %v", removed, found, err)
	}
	if _, err := s.SetInspirationPreview(insp.ID, ready); err == nil {
		t.Error("preview stored for a deleted inspiration")
	}
	if _, found, _ := s.DeleteInspiration(insp.ID); found {
		t.Error("deleted twice")
	}
}

func TestInspirationTaskMarksTried(t *testing.T) {
	s := openTestStore(t)
	insp, _, _ := s.CreateInspiration(model.CreateInspirationInput{Text: "https://github.com/egoist/mygo 周末玩一下 #工具"})
	_, _ = s.SetInspirationPreview(insp.ID, model.LinkPreview{State: model.PreviewReady, Title: "egoist/mygo"})
	blockID := s.Snapshot().Blocks[1].ID

	task, err := s.ConvertInspirationToTask(model.ConvertInspirationInput{InspirationID: insp.ID, BlockID: blockID})
	if err != nil {
		t.Fatal(err)
	}
	if task.Title != "试试：egoist/mygo" || task.BlockID != blockID || task.Date != "2026-12-04" || task.InspirationID != insp.ID ||
		task.Note != "https://github.com/egoist/mygo\n周末玩一下 #工具" || len(task.Tags) != 1 {
		t.Errorf("unexpected task: %+v", task)
	}

	if _, err := s.ToggleTask(task.ID); err != nil {
		t.Fatal(err)
	}
	got, _ := s.Inspiration(insp.ID)
	if !got.Tried || got.TriedAt == "" {
		t.Errorf("completing the task did not mark the inspiration tried: %+v", got)
	}

	// Reopening the task keeps the inspiration tried; un-marking is a choice made on the card.
	_, _ = s.ToggleTask(task.ID)
	if got, _ = s.Inspiration(insp.ID); !got.Tried {
		t.Error("reopening the task cleared the tried mark")
	}
	updated, err := s.UpdateInspiration(model.UpdateInspirationInput{ID: insp.ID, Note: got.Note, Tags: got.Tags, Tried: false, Pinned: true})
	if err != nil || updated.Tried || updated.TriedAt != "" || !updated.Pinned {
		t.Errorf("UpdateInspiration: %+v, %v", updated, err)
	}

	// Deleting the inspiration leaves the task, without its link.
	_, _, _ = s.DeleteInspiration(insp.ID)
	for _, tk := range s.Snapshot().Tasks {
		if tk.ID == task.ID && tk.InspirationID != "" {
			t.Error("task still points at the deleted inspiration")
		}
	}
}

func TestCreateImageInspiration(t *testing.T) {
	s := openTestStore(t)

	// Captionless architecture diagram with only a file and title.
	img, err := s.CreateImageInspiration("img_abc123.png", "k8s-scheduler", "", "", nil)
	if err != nil {
		t.Fatalf("CreateImageInspiration: %v", err)
	}
	if img.Kind != model.InspirationImage || img.Preview.State != model.PreviewReady ||
		img.Preview.ImageFile != "img_abc123.png" || img.Preview.Title != "k8s-scheduler" {
		t.Errorf("unexpected image inspiration: %+v", img)
	}
	if got := InspirationHeadline(img); got != "k8s-scheduler" {
		t.Errorf("headline = %q, want k8s-scheduler", got)
	}

	// Editing tags/pin on a captionless image must succeed (empty note is valid for images).
	updated, err := s.UpdateInspiration(model.UpdateInspirationInput{
		ID:     img.ID,
		Note:   "",
		Tags:   []string{"架构"},
		Pinned: true,
	})
	if err != nil || !updated.Pinned || len(updated.Tags) != 1 || updated.Tags[0] != "架构" {
		t.Fatalf("UpdateInspiration on captionless image: %+v, %v", updated, err)
	}

	// Diagram with note containing a source URL and inline tag extracts both.
	withSource, err := s.CreateImageInspiration(
		"img_def456.png",
		"",
		"微内核网关分层设计 https://example.com/arch #架构",
		"",
		[]string{"网关"},
	)
	if err != nil {
		t.Fatalf("CreateImageInspiration with source: %v", err)
	}
	if withSource.URL != "https://example.com/arch" || withSource.Note != "微内核网关分层设计 #架构" || len(withSource.Tags) != 2 {
		t.Errorf("unexpected diagram with source: %+v", withSource)
	}
	if got := InspirationHeadline(withSource); got != "微内核网关分层设计 #架构" {
		t.Errorf("headline = %q", got)
	}

	// Survives reload.
	reopened, err := Open(s.FilePath())
	if err != nil || len(reopened.Snapshot().Inspirations) != 2 {
		t.Fatalf("reload failed: %v", err)
	}
}

func TestDiagramSubImagesLifecycle(t *testing.T) {
	s := openTestStore(t)

	// Create a diagram with initial cover + 1 extra sub-diagram.
	diag, err := s.CreateImageInspiration(
		"img_cover.png",
		"整体分层架构",
		"网关控制面与执行面解耦 #架构",
		"https://example.com/gw",
		nil,
		model.DiagramImage{File: "img_seq.png", Caption: "请求时序图"},
	)
	if err != nil {
		t.Fatalf("CreateImageInspiration with extras: %v", err)
	}
	if len(diag.Images) != 2 || diag.Images[0].File != "img_cover.png" || diag.Images[1].File != "img_seq.png" {
		t.Fatalf("unexpected initial images: %+v", diag.Images)
	}

	// Append a third sub-diagram.
	diag, err = s.AddInspirationImages(diag.ID, []model.DiagramImage{
		{File: "img_storage.png", Caption: "存储与容灾"},
	})
	if err != nil || len(diag.Images) != 3 {
		t.Fatalf("AddInspirationImages: %+v, %v", diag.Images, err)
	}

	// Edit sub-diagram caption.
	thirdID := diag.Images[2].ID
	diag, err = s.UpdateInspirationImageCaption(diag.ID, thirdID, "存储主从与缓存一致性")
	if err != nil || diag.Images[2].Caption != "存储主从与缓存一致性" {
		t.Fatalf("UpdateInspirationImageCaption: %+v, %v", diag.Images, err)
	}

	// Promote third sub-diagram to cover; Preview.ImageFile & Title must sync.
	diag, err = s.SetInspirationCoverImage(diag.ID, thirdID)
	if err != nil {
		t.Fatalf("SetInspirationCoverImage: %v", err)
	}
	if diag.Images[0].ID != thirdID || diag.Preview.ImageFile != "img_storage.png" || diag.Preview.Title != "存储主从与缓存一致性" {
		t.Fatalf("cover not synced after promote: preview=%+v images=%+v", diag.Preview, diag.Images)
	}

	// Removing the cover promotes the next image and returns the removed file.
	diag, removedFile, err := s.RemoveInspirationImage(diag.ID, thirdID)
	if err != nil || removedFile != "img_storage.png" || len(diag.Images) != 2 || diag.Preview.ImageFile != "img_cover.png" {
		t.Fatalf("RemoveInspirationImage cover: file=%q preview=%+v images=%+v err=%v", removedFile, diag.Preview, diag.Images, err)
	}

	// Remove down to 1 image, then removing the last image must fail cleanly.
	diag, _, err = s.RemoveInspirationImage(diag.ID, diag.Images[1].ID)
	if err != nil || len(diag.Images) != 1 {
		t.Fatalf("RemoveInspirationImage second: %+v, %v", diag.Images, err)
	}
	if _, _, err := s.RemoveInspirationImage(diag.ID, diag.Images[0].ID); err == nil {
		t.Error("expected error when removing the last remaining diagram image")
	}

	// Legacy single-image entry (without Images slice) normalizes on reload.
	s.mu.Lock()
	s.data.Inspirations = append(s.data.Inspirations, model.Inspiration{
		ID:        "isp_legacy",
		Kind:      model.InspirationImage,
		Tags:      []string{},
		Preview:   model.LinkPreview{State: model.PreviewReady, Title: "legacy", ImageFile: "img_old.png"},
		CreatedAt: "2026-12-04T09:00:00+08:00",
		UpdatedAt: "2026-12-04T09:00:00+08:00",
	})
	if err := s.saveLocked(); err != nil {
		s.mu.Unlock()
		t.Fatal(err)
	}
	s.mu.Unlock()

	reopened, err := Open(s.FilePath())
	if err != nil {
		t.Fatalf("reopen: %v", err)
	}
	legacy, ok := reopened.Inspiration("isp_legacy")
	if !ok || len(legacy.Images) != 1 || legacy.Images[0].File != "img_old.png" || legacy.Images[0].Caption != "legacy" {
		t.Fatalf("legacy image did not normalize: %+v", legacy)
	}
}
