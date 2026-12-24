package mcp

import (
	"testing"

	"schednautix/internal/workspace"
)

func TestEssayTools(t *testing.T) {
	srv := NewServer(workspace.NewClient(t.TempDir()), "test")
	created := callToolJSON(t, srv, "save_essay", map[string]any{"title": "2026 年度总结", "content": "初稿"})
	id := created["id"].(string)
	withMat := callToolJSON(t, srv, "add_essay_material", map[string]any{"essay": "年度总结", "content": "搬家"})
	matID := withMat["materials"].([]any)[0].(map[string]any)["id"].(string)
	editedMat := callToolJSON(t, srv, "update_essay_material", map[string]any{
		"essay":      "年度总结",
		"materialId": matID,
		"content":    "搬家那天的雨",
	})
	if editedMat["materials"].([]any)[0].(map[string]any)["content"] != "搬家那天的雨" ||
		editedMat["revision"] != created["revision"] {
		t.Errorf("edited material: %+v", editedMat)
	}

	update := map[string]any{"id": id, "content": "二稿", "baseRevision": created["revision"], "usedMaterialIds": []string{matID}}
	saved := callToolJSON(t, srv, "save_essay", update)
	if saved["title"] != "2026 年度总结" || saved["content"] != "二稿" ||
		saved["materials"].([]any)[0].(map[string]any)["used"] != true {
		t.Errorf("saved: %+v", saved)
	}

	// Stale and missing revisions are refused.
	for _, args := range []map[string]any{update, {"id": id, "content": "三稿"}} {
		res := callMCP(t, srv, "tools/call", map[string]any{"name": "save_essay", "arguments": args})
		if res["isError"] != true {
			t.Errorf("accepted %+v", args)
		}
	}
	if got := callToolJSON(t, srv, "get_essay", map[string]any{"idOrTitle": id}); got["content"] != "二稿" {
		t.Errorf("text overwritten: %+v", got)
	}
}
