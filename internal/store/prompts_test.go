package store

import (
	"testing"

	"schednautix/internal/model"
)

func TestPromptLifecycle(t *testing.T) {
	s := openTestStore(t)

	if _, err := s.CreatePrompt(model.CreatePromptInput{Content: "   "}); err == nil {
		t.Fatal("empty content should be rejected")
	}

	// Markdown headings inside prompt content must NOT be harvested as tags.
	p, err := s.CreatePrompt(model.CreatePromptInput{
		Title:       "Go 代码深度评审",
		Content:     "# Role\nYou are a principal Go reviewer.\n\n## Code\n{{code}}",
		Description: "PR 合并前做并发与边界检查",
		SourceURL:   "https://example.com/prompts/go-review",
		Tags:        []string{"代码评审", "Go"},
	})
	if err != nil {
		t.Fatalf("CreatePrompt: %v", err)
	}
	if p.Title != "Go 代码深度评审" || len(p.Tags) != 2 || p.UseCount != 0 || p.SourceURL != "https://example.com/prompts/go-review" {
		t.Errorf("unexpected prompt: %+v", p)
	}

	// Missing title derives from first non-empty line, stripping leading markdown '#'.
	autoTitled, err := s.CreatePrompt(model.CreatePromptInput{
		Content: "# 系统架构评审助手\n请分析以下设计的瓶颈：{{design}}",
	})
	if err != nil {
		t.Fatalf("CreatePrompt auto-title: %v", err)
	}
	if autoTitled.Title != "系统架构评审助手" || len(autoTitled.Tags) != 0 {
		t.Errorf("unexpected auto-titled prompt: %+v", autoTitled)
	}

	// Pin + use counter.
	pinned, err := s.TogglePinPrompt(p.ID)
	if err != nil || !pinned.Pinned {
		t.Fatalf("TogglePinPrompt: %+v, %v", pinned, err)
	}
	used, err := s.RecordPromptUse(p.ID)
	if err != nil || used.UseCount != 1 || used.LastUsedAt == "" {
		t.Fatalf("RecordPromptUse: %+v, %v", used, err)
	}

	// Update preserves use count and edits fields cleanly.
	updated, err := s.UpdatePrompt(model.UpdatePromptInput{
		ID:          p.ID,
		Title:       "Go 并发评审（升级版）",
		Content:     p.Content + "\n\nFocus on {{focus:race conditions}}.",
		Description: "新版说明",
		SourceURL:   p.SourceURL,
		Tags:        []string{"Go", "并发"},
		Pinned:      true,
	})
	if err != nil || updated.Title != "Go 并发评审（升级版）" || updated.UseCount != 1 || len(updated.Tags) != 2 {
		t.Fatalf("UpdatePrompt: %+v, %v", updated, err)
	}

	// Reload from disk.
	reopened, err := Open(s.FilePath())
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	got, ok := reopened.Prompt(p.ID)
	if !ok || got.UseCount != 1 || !got.Pinned || got.Title != "Go 并发评审（升级版）" {
		t.Errorf("reloaded prompt mismatch: ok=%v, %+v", ok, got)
	}

	// Delete.
	if err := s.DeletePrompt(p.ID); err != nil {
		t.Fatalf("DeletePrompt: %v", err)
	}
	if _, ok := s.Prompt(p.ID); ok {
		t.Error("deleted prompt still present")
	}
	if len(s.Snapshot().Prompts) != 1 {
		t.Errorf("want 1 remaining prompt, got %d", len(s.Snapshot().Prompts))
	}
}
