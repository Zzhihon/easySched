package mcp

import (
	"encoding/json"
	"fmt"
	"time"

	"schednautix/internal/workspace"
)

type resourceDescriptor struct {
	URI         string `json:"uri"`
	Name        string `json:"name"`
	Description string `json:"description"`
	MimeType    string `json:"mimeType"`
}

func (s *Server) listResources() []resourceDescriptor {
	return []resourceDescriptor{
		{
			URI:         "schednautix://today",
			Name:        "Today's Schedule & Upcoming DDLs",
			Description: "Today's tasks grouped by color block, today's day marks, and upcoming deadlines/events.",
			MimeType:    "application/json",
		},
		{
			URI:         "schednautix://notes",
			Name:        "Quick Notes (随手记)",
			Description: "All scratchpad notes with tags and pin state.",
			MimeType:    "application/json",
		},
		{
			URI:         "schednautix://inspirations",
			Name:        "Inspirations & Architecture Diagrams (灵感集与图解)",
			Description: "Collected GitHub repos, X posts, web links, ideas, and local multi-figure architecture diagrams with resolved local file paths.",
			MimeType:    "application/json",
		},
		{
			URI:         "schednautix://prompts",
			Name:        "Prompt Library",
			Description: "Saved reusable prompts with detected {{variable}} definitions and usage counters.",
			MimeType:    "application/json",
		},
		{
			URI:         "schednautix://essays",
			Name:        "Essays & Memos (随笔)",
			Description: "Long-form writing and memos in Markdown, with the materials (loose ideas) filed beside each one.",
			MimeType:    "application/json",
		},
		{
			URI:         "schednautix://workspace",
			Name:        "Full Workspace Snapshot",
			Description: "Complete SchedNautix workspace JSON (blocks, tasks, dayMarks, notes, inspirations, prompts, essays, reminders).",
			MimeType:    "application/json",
		},
	}
}

func (s *Server) readResource(uri string) (string, error) {
	snap, err := s.client.Snapshot()
	if err != nil {
		return "", err
	}
	var payload any
	switch uri {
	case "schednautix://today":
		payload = workspace.BuildTodayOverview(snap, time.Now())
	case "schednautix://notes":
		payload = snap.Notes
	case "schednautix://inspirations":
		payload = s.enrichInspirations(snap.Inspirations)
	case "schednautix://prompts":
		payload = s.enrichPrompts(snap.Prompts)
	case "schednautix://essays":
		payload = workspace.SortedEssays(snap.Essays)
	case "schednautix://workspace":
		payload = snap
	default:
		return "", fmt.Errorf("unknown resource uri: %s", uri)
	}
	b, err := json.MarshalIndent(payload, "", "  ")
	if err != nil {
		return "", err
	}
	return string(b), nil
}
