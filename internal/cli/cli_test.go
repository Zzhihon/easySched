package cli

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
)

func runCLI(t *testing.T, dataDir string, args ...string) (string, string, int) {
	t.Helper()
	var stdout, stderr bytes.Buffer
	code := Run(args, Env{
		Version:    "0.3.3-test",
		DataDir:    dataDir,
		Executable: "/Applications/SchedNautix.app/Contents/MacOS/SchedNautix",
		SkillMD:    "---\nname: schednautix\n---\n# Test Skill\n",
		Stdout:     &stdout,
		Stderr:     &stderr,
	})
	return stdout.String(), stderr.String(), code
}

func TestShouldHandleIgnoresFinderPSN(t *testing.T) {
	if ShouldHandle(nil) {
		t.Error("empty args should launch GUI")
	}
	if ShouldHandle([]string{"-psn_0_12345"}) {
		t.Error("macOS Finder -psn_ arg should launch GUI")
	}
	if !ShouldHandle([]string{"today"}) || !ShouldHandle([]string{"mcp"}) {
		t.Error("CLI commands should be handled")
	}
}

func TestCLIEndToEndWorkflows(t *testing.T) {
	dir := t.TempDir()

	// Task add with flags AFTER positional argument + --json.
	out, errOut, code := runCLI(t, dir, "task", "add", "写完 MCP 测试", "--block", "工作推进", "--tag", "CLI", "--json")
	if code != 0 {
		t.Fatalf("task add failed (%d): %s", code, errOut)
	}
	var task map[string]any
	if err := json.Unmarshal([]byte(out), &task); err != nil || task["id"] == "" {
		t.Fatalf("invalid task json: %s", out)
	}
	taskID := task["id"].(string)

	// Mark task done.
	out, errOut, code = runCLI(t, dir, "task", "done", taskID, "--json")
	if code != 0 {
		t.Fatalf("task done failed: %s", errOut)
	}
	if !strings.Contains(out, `"done": true`) {
		t.Fatalf("expected done: true, got %s", out)
	}

	// Save diagram with sub-image via CLI.
	img := image.NewRGBA(image.Rect(0, 0, 2, 2))
	img.Set(0, 0, color.RGBA{R: 50, G: 100, B: 150, A: 255})
	var buf bytes.Buffer
	_ = png.Encode(&buf, img)
	imgPath := filepath.Join(dir, "sample.png")
	_ = os.WriteFile(imgPath, buf.Bytes(), 0o600)

	out, errOut, code = runCLI(t, dir, "diagram", "add-image", imgPath, "--note", "CLI 图解测试", "--json")
	if code != 0 {
		t.Fatalf("diagram add-image failed: %s", errOut)
	}
	var diag map[string]any
	_ = json.Unmarshal([]byte(out), &diag)
	diagID := diag["id"].(string)

	out, errOut, code = runCLI(t, dir, "diagram", "add-sub-images", diagID, imgPath, "--caption", "子图二", "--json")
	if code != 0 || !strings.Contains(out, "子图二") {
		t.Fatalf("add-sub-images failed (%d): out=%s err=%s", code, out, errOut)
	}

	// Prompt add + render.
	_, errOut, code = runCLI(t, dir, "prompt", "add", "--title", "日报总结", "请汇总 {{项目}} 进展（重点：{{方向:稳定性}}）", "--json")
	if code != 0 {
		t.Fatalf("prompt add failed: %s", errOut)
	}
	out, errOut, code = runCLI(t, dir, "prompt", "render", "日报总结", "--var", "项目=SchedNautix")
	if code != 0 || !strings.Contains(out, "请汇总 SchedNautix 进展（重点：稳定性）") {
		t.Fatalf("prompt render failed (%d): out=%s err=%s", code, out, errOut)
	}

	// Skill install to custom path & mcp-config output.
	skillDest := filepath.Join(dir, "skills", "SKILL.md")
	_, errOut, code = runCLI(t, dir, "skill", "install", "--path", skillDest, "--json")
	if code != 0 {
		t.Fatalf("skill install failed: %s", errOut)
	}
	rawSkill, err := os.ReadFile(skillDest)
	if err != nil || !strings.Contains(string(rawSkill), "name: schednautix") {
		t.Fatalf("installed skill mismatch: %q, %v", string(rawSkill), err)
	}

	out, _, code = runCLI(t, dir, "mcp-config", "--command", "schednautix")
	if code != 0 || !strings.Contains(out, `"command": "schednautix"`) || !strings.Contains(out, `"mcp"`) {
		t.Fatalf("mcp-config mismatch: %s", out)
	}
}
