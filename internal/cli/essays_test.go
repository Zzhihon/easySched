package cli

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"schednautix/internal/model"
)

func TestEssayCommands(t *testing.T) {
	dir := t.TempDir()
	run := func(args ...string) string {
		t.Helper()
		out, errOut, code := runCLI(t, dir, append([]string{"essay"}, args...)...)
		if code != 0 {
			t.Fatalf("essay %v: %s", args, errOut)
		}
		return out
	}
	var e model.Essay
	if err := json.Unmarshal([]byte(run("add", "--title", "2026 年度总结", "开头", "--tag", "总结", "--json")), &e); err != nil {
		t.Fatal(err)
	}
	var withMat model.Essay
	if err := json.Unmarshal([]byte(run("add-material", "年度总结", "搬家那天的雨", "--json")), &withMat); err != nil {
		t.Fatal(err)
	}
	run("update-material", "年度总结", withMat.Materials[0].ID, "搬家那天下了一整天的雨")

	file := filepath.Join(dir, "draft.md")
	if err := os.WriteFile(file, []byte("## 一月\n重写后的正文"), 0o600); err != nil {
		t.Fatal(err)
	}
	run("update", e.ID, "--file", file)
	got := run("get", "年度总结")
	for _, want := range []string{"# 2026 年度总结", "重写后的正文", "[ ] 搬家那天下了一整天的雨"} {
		if !strings.Contains(got, want) {
			t.Errorf("missing %q in:\n%s", want, got)
		}
	}

	// A fragment matching two essays must not pick one of them to write to.
	run("add", "--title", "2025 年度总结")
	if _, errOut, code := runCLI(t, dir, "essay", "add-material", "年度总结", "x"); code == 0 || !strings.Contains(errOut, "多篇") {
		t.Errorf("ambiguous title accepted: %s", errOut)
	}
	run("delete", e.ID)
	if out := run("list"); strings.Contains(out, "2026") {
		t.Errorf("still listed: %s", out)
	}
}
