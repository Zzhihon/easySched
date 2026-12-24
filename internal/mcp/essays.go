package mcp

import (
	"encoding/json"
	"errors"
	"strings"

	"schednautix/internal/model"
	"schednautix/internal/workspace"
)

// essaySummary lists an essay without its text, which can be long.
type essaySummary struct {
	ID              string   `json:"id"`
	Title           string   `json:"title"`
	Tags            []string `json:"tags"`
	Pinned          bool     `json:"pinned"`
	Words           int      `json:"words"`
	UnusedMaterials int      `json:"unusedMaterials"`
	CreatedAt       string   `json:"createdAt"`
	UpdatedAt       string   `json:"updatedAt"`
}

func (s *Server) findEssay(idOrTitle string) (model.Essay, error) {
	snap, err := s.client.Snapshot()
	if err != nil {
		return model.Essay{}, err
	}
	return workspace.FindEssay(snap.Essays, idOrTitle)
}

func (s *Server) registerEssayTools() {
	s.addTool(toolSchema{
		Name:        "list_essays",
		Description: "List essays and long memos (随笔), pinned then most recently edited. Returns summaries; use get_essay for the text.",
		InputSchema: objSchema(map[string]any{
			"query": strProp("Optional keyword matching title, text, tags or materials."),
			"tag":   strProp("Optional tag filter."),
		}),
	}, func(raw json.RawMessage) (any, error) {
		var args struct {
			Query string `json:"query"`
			Tag   string `json:"tag"`
		}
		if err := decodeArgs(raw, &args); err != nil {
			return nil, err
		}
		snap, err := s.client.Snapshot()
		if err != nil {
			return nil, err
		}
		out := []essaySummary{}
		for _, e := range workspace.FilterEssays(snap.Essays, args.Tag, args.Query) {
			unused := 0
			for _, m := range e.Materials {
				if !m.Used {
					unused++
				}
			}
			out = append(out, essaySummary{
				ID: e.ID, Title: workspace.EssayTitle(e), Tags: e.Tags, Pinned: e.Pinned,
				Words: workspace.CountWords(e.Content), UnusedMaterials: unused,
				CreatedAt: e.CreatedAt, UpdatedAt: e.UpdatedAt,
			})
		}
		return out, nil
	})

	s.addTool(toolSchema{
		Name:        "get_essay",
		Description: "Read one essay in full: Markdown text, revision, and materials (loose ideas not yet, or already, worked into the text).",
		InputSchema: objSchema(map[string]any{
			"idOrTitle": strProp("Essay ID, exact title, or a title fragment matching only one essay."),
		}, "idOrTitle"),
	}, func(raw json.RawMessage) (any, error) {
		var args struct {
			IDOrTitle string `json:"idOrTitle"`
		}
		if err := decodeArgs(raw, &args); err != nil {
			return nil, err
		}
		return s.findEssay(args.IDOrTitle)
	})

	s.addTool(toolSchema{
		Name:        "save_essay",
		Description: "Create an essay, or update one when 'id' is given (omitted fields stay as they are). This is the user's own writing: replace existing text only when asked to; to contribute an idea use add_essay_material.",
		InputSchema: objSchema(map[string]any{
			"id":              strProp("Essay ID to update; omit to create."),
			"title":           strProp("Title."),
			"content":         strProp("Full Markdown text; replaces the existing text when updating."),
			"tags":            strArrayProp("Tags (without '#')."),
			"baseRevision":    intProp("Required when updating content: the revision returned by get_essay. The save is refused if the essay changed since."),
			"usedMaterialIds": strArrayProp("When updating: IDs of materials now worked into the text, to mark as used."),
		}),
	}, func(raw json.RawMessage) (any, error) {
		var args struct {
			ID              string    `json:"id"`
			Title           *string   `json:"title"`
			Content         *string   `json:"content"`
			Tags            *[]string `json:"tags"`
			BaseRevision    int       `json:"baseRevision"`
			UsedMaterialIDs []string  `json:"usedMaterialIds"`
		}
		if err := decodeArgs(raw, &args); err != nil {
			return nil, err
		}
		var e model.Essay
		if id := strings.TrimSpace(args.ID); id != "" {
			if args.Content != nil && args.BaseRevision == 0 {
				return nil, errors.New("更新正文需要 baseRevision，请先调用 get_essay 读取最新内容")
			}
			var err error
			if e, err = s.findEssay(id); err != nil {
				return nil, err
			}
		}
		if args.Title != nil {
			e.Title = *args.Title
		}
		if args.Content != nil {
			e.Content = *args.Content
		}
		if args.Tags != nil {
			e.Tags = *args.Tags
		}
		if e.ID == "" {
			if strings.TrimSpace(e.Title+e.Content) == "" {
				return nil, errors.New("标题和正文不能都为空")
			}
			return s.client.CreateEssay(model.CreateEssayInput{Title: e.Title, Content: e.Content, Tags: e.Tags})
		}
		base := args.BaseRevision
		if base == 0 {
			base = e.Revision
		}
		saved, err := s.client.UpdateEssay(model.UpdateEssayInput{
			ID: e.ID, Title: e.Title, Content: e.Content, Tags: e.Tags, BaseRevision: base,
		})
		if err != nil {
			return nil, err
		}
		for _, id := range args.UsedMaterialIDs {
			if saved, err = s.client.SetEssayMaterialUsed(workspace.EssayMaterialUsedParam{
				EssayID: saved.ID, MaterialID: id, Used: true,
			}); err != nil {
				return nil, err
			}
		}
		return saved, nil
	})

	s.addTool(toolSchema{
		Name:        "add_essay_material",
		Description: "File a passing idea or fragment beside an essay as a material, without touching the essay's text.",
		InputSchema: objSchema(map[string]any{
			"essay":   strProp("Essay ID, exact title, or a title fragment matching only one essay."),
			"content": strProp("The idea or fragment."),
		}, "essay", "content"),
	}, func(raw json.RawMessage) (any, error) {
		var args struct {
			Essay   string `json:"essay"`
			Content string `json:"content"`
		}
		if err := decodeArgs(raw, &args); err != nil {
			return nil, err
		}
		e, err := s.findEssay(args.Essay)
		if err != nil {
			return nil, err
		}
		return s.client.AddEssayMaterial(model.AddEssayMaterialInput{EssayID: e.ID, Content: args.Content})
	})

	s.addTool(toolSchema{
		Name:        "update_essay_material",
		Description: "Edit an existing material's text beside an essay, without touching the essay's text or revision.",
		InputSchema: objSchema(map[string]any{
			"essay":      strProp("Essay ID, exact title, or a title fragment matching only one essay."),
			"materialId": strProp("Material ID from get_essay."),
			"content":    strProp("Replacement text for the material."),
		}, "essay", "materialId", "content"),
	}, func(raw json.RawMessage) (any, error) {
		var args struct {
			Essay      string `json:"essay"`
			MaterialID string `json:"materialId"`
			Content    string `json:"content"`
		}
		if err := decodeArgs(raw, &args); err != nil {
			return nil, err
		}
		e, err := s.findEssay(args.Essay)
		if err != nil {
			return nil, err
		}
		return s.client.UpdateEssayMaterial(model.UpdateEssayMaterialInput{
			EssayID:    e.ID,
			MaterialID: args.MaterialID,
			Content:    args.Content,
		})
	})

	s.addTool(toolSchema{
		Name:        "delete_essay",
		Description: "Delete an essay and its materials by ID. This cannot be undone; only do so when the user explicitly asks.",
		InputSchema: objSchema(map[string]any{
			"id": strProp("Essay ID."),
		}, "id"),
	}, func(raw json.RawMessage) (any, error) {
		var args struct {
			ID string `json:"id"`
		}
		if err := decodeArgs(raw, &args); err != nil {
			return nil, err
		}
		if err := s.client.DeleteEssay(args.ID); err != nil {
			return nil, err
		}
		return map[string]any{"deleted": true, "id": args.ID}, nil
	})
}
