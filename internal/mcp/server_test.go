package mcp

import (
	"bytes"
	"encoding/json"
	"image"
	"image/color"
	"image/png"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"schednautix/internal/workspace"
)

func writeSamplePNG(t *testing.T, dir, name string, r uint8) string {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, 3, 3))
	img.Set(1, 1, color.RGBA{R: r, G: 120, B: 200, A: 255})
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		t.Fatal(err)
	}
	p := filepath.Join(dir, name)
	if err := os.WriteFile(p, buf.Bytes(), 0o600); err != nil {
		t.Fatal(err)
	}
	return p
}

func callMCP(t *testing.T, srv *Server, method string, params any) map[string]any {
	t.Helper()
	req := map[string]any{
		"jsonrpc": "2.0",
		"id":      1,
		"method":  method,
		"params":  params,
	}
	raw, _ := json.Marshal(req)
	resp := srv.HandleMessage(raw)
	if resp == nil {
		t.Fatalf("unexpected nil response for %s", method)
	}
	if resp.Error != nil {
		t.Fatalf("rpc error for %s: %+v", method, resp.Error)
	}
	b, _ := json.Marshal(resp.Result)
	var out map[string]any
	_ = json.Unmarshal(b, &out)
	return out
}

func callToolJSON(t *testing.T, srv *Server, name string, args map[string]any) map[string]any {
	t.Helper()
	res := callMCP(t, srv, "tools/call", map[string]any{
		"name":      name,
		"arguments": args,
	})
	if isErr, _ := res["isError"].(bool); isErr {
		t.Fatalf("tool %s returned error: %+v", name, res)
	}
	content := res["content"].([]any)
	text := content[0].(map[string]any)["text"].(string)
	var parsed map[string]any
	if err := json.Unmarshal([]byte(text), &parsed); err != nil {
		t.Fatalf("tool %s output not JSON object: %s", name, text)
	}
	return parsed
}

func TestMCPStdioAndToolsEndToEnd(t *testing.T) {
	dataDir := t.TempDir()
	client := workspace.NewClient(dataDir)
	srv := NewServer(client, "0.3.3-test")

	// 1. Handshake over real stdio transport.
	in := strings.Join([]string{
		`{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05"}}`,
		`{"jsonrpc":"2.0","method":"notifications/initialized"}`,
		`{"jsonrpc":"2.0","id":2,"method":"tools/list"}`,
		`{"jsonrpc":"2.0","id":3,"method":"resources/list"}`,
	}, "\n") + "\n"
	var out bytes.Buffer
	if err := srv.ServeStdio(strings.NewReader(in), &out); err != nil {
		t.Fatalf("ServeStdio: %v", err)
	}
	lines := strings.Split(strings.TrimSpace(out.String()), "\n")
	if len(lines) != 3 {
		t.Fatalf("expected 3 responses (notification emits none), got %d: %s", len(lines), out.String())
	}

	// 2. Create task by block name & idempotent toggle_task.
	task := callToolJSON(t, srv, "create_task", map[string]any{
		"title": "验证 MCP 链路 #架构",
		"block": "工作推进",
	})
	taskID := task["id"].(string)
	if taskID == "" {
		t.Fatalf("missing task id: %+v", task)
	}
	toggled := callToolJSON(t, srv, "toggle_task", map[string]any{"id": taskID, "done": true})
	if done, _ := toggled["done"].(bool); !done {
		t.Fatalf("expected done=true, got %+v", toggled)
	}
	// Calling again with done=true stays idempotent.
	toggled2 := callToolJSON(t, srv, "toggle_task", map[string]any{"id": taskID, "done": true})
	if done, _ := toggled2["done"].(bool); !done {
		t.Fatalf("expected idempotent done=true, got %+v", toggled2)
	}

	// 3. Save diagram + append sub-diagram and check resolved localPath.
	img1 := writeSamplePNG(t, dataDir, "arch1.png", 40)
	img2 := writeSamplePNG(t, dataDir, "arch2.png", 160)
	diag := callToolJSON(t, srv, "save_diagram", map[string]any{
		"files": []string{img1},
		"note":  "微服务网关总图 #架构",
	})
	diagID := diag["id"].(string)
	updatedDiag := callToolJSON(t, srv, "add_diagram_sub_images", map[string]any{
		"inspirationId": diagID,
		"files":         []string{img2},
		"captions":      []string{"熔断细节"},
	})
	figs := updatedDiag["figurePaths"].([]any)
	if len(figs) != 2 {
		t.Fatalf("expected 2 figures, got %+v", updatedDiag)
	}
	if lp, _ := figs[1].(map[string]any)["localPath"].(string); lp == "" {
		t.Fatalf("expected resolved localPath on sub-diagram: %+v", figs[1])
	}

	// 4. Save prompt + render with {{var}} & {{var:default}} + verify useCount.
	savedPrompt := callToolJSON(t, srv, "save_prompt", map[string]any{
		"title":   "架构评审模板",
		"content": "# Role\n评审 {{系统}} 的 {{重点:容错设计}}",
		"tags":    []string{"架构"},
	})
	if savedPrompt["id"] == "" {
		t.Fatalf("missing prompt id: %+v", savedPrompt)
	}
	rendered := callToolJSON(t, srv, "get_and_render_prompt", map[string]any{
		"idOrQuery": "架构评审",
		"variables": map[string]string{"系统": "支付核心"},
	})
	if got := rendered["rendered"].(string); !strings.Contains(got, "评审 支付核心 的 容错设计") {
		t.Fatalf("unexpected rendered prompt: %q", got)
	}
	if cnt := int(rendered["prompt"].(map[string]any)["useCount"].(float64)); cnt != 1 {
		t.Fatalf("expected useCount=1, got %d", cnt)
	}

	// 5. Read MCP resource schednautix://prompts.
	resRead := callMCP(t, srv, "resources/read", map[string]any{"uri": "schednautix://prompts"})
	contents := resRead["contents"].([]any)
	if len(contents) != 1 || !strings.Contains(contents[0].(map[string]any)["text"].(string), "架构评审模板") {
		t.Fatalf("unexpected resource output: %+v", resRead)
	}
}
