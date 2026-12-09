package workspace

import (
	"bytes"
	"image"
	"image/color"
	"image/png"
	"os"
	"path/filepath"
	"testing"

	"schednautix/internal/ipc"
	"schednautix/internal/linkpreview"
	"schednautix/internal/model"
	"schednautix/internal/store"
)

func writeTinyPNG(t *testing.T, dir, name string, c color.RGBA) string {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, 4, 4))
	for y := 0; y < 4; y++ {
		for x := 0; x < 4; x++ {
			img.Set(x, y, c)
		}
	}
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

func TestPromptVarExtractAndRender(t *testing.T) {
	tpl := "Role: {{角色:架构师}}, Target: {{系统}}, Again: {{角色}}, Empty: {{空}}"
	vars := ExtractPromptVars(tpl)
	if len(vars) != 3 || vars[0].Name != "角色" || vars[0].DefaultValue != "架构师" || vars[1].Name != "系统" {
		t.Fatalf("unexpected vars: %+v", vars)
	}
	rendered := RenderPrompt(tpl, map[string]string{"系统": "API网关"})
	want := "Role: 架构师, Target: API网关, Again: 架构师, Empty: {{空}}"
	if rendered != want {
		t.Fatalf("rendered = %q, want %q", rendered, want)
	}
}

func TestClientLiveIPCAndOfflineFallback(t *testing.T) {
	dataDir, err := os.MkdirTemp("/tmp", "snws-")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.RemoveAll(dataDir) })

	// 1. Offline direct mode (no IPC running).
	client := NewClient(dataDir)
	if _, live := client.PingLive(); live {
		t.Fatal("expected offline before IPC server starts")
	}
	snap, err := client.Snapshot()
	if err != nil || len(snap.Blocks) == 0 {
		t.Fatalf("offline Snapshot: %+v, err=%v", snap.Blocks, err)
	}

	// Save a multi-figure diagram offline from local files.
	p1 := writeTinyPNG(t, dataDir, "overview.png", color.RGBA{R: 10, G: 80, B: 180, A: 255})
	p2 := writeTinyPNG(t, dataDir, "sequence.png", color.RGBA{R: 180, G: 60, B: 40, A: 255})
	diag, err := client.SaveDiagramFiles(SaveDiagramFilesInput{
		Files:    []string{p1, p2},
		Captions: []string{"总体架构", "时序图"},
		Note:     "网关分层 #架构",
	})
	if err != nil || len(diag.Images) != 2 || client.MediaAbsPath(diag.Images[0].File) == "" {
		t.Fatalf("SaveDiagramFiles offline: %+v, err=%v", diag, err)
	}

	// 2. Start live IPC backed by a Store and verify writes go through live GUI store.
	st, err := store.Open(client.DataPath())
	if err != nil {
		t.Fatal(err)
	}
	pendingCalled := ""
	svc := &Service{
		Store: st,
		Media: &linkpreview.MediaCache{Dir: client.MediaDir()},
		Hooks: Hooks{
			OnPendingInspiration: func(id string) { pendingCalled = id },
		},
	}
	srv, err := ipc.Start(client.SocketPath(), "0.3.3", svc.Dispatch)
	if err != nil {
		t.Fatalf("ipc.Start: %v", err)
	}
	defer srv.Close()

	if _, live := client.PingLive(); !live {
		t.Fatal("expected live IPC connection")
	}
	res, err := client.CreateInspiration(model.CreateInspirationInput{Text: "https://github.com/egoist/mygo 好框架"})
	if err != nil || pendingCalled != res.Inspiration.ID {
		t.Fatalf("live CreateInspiration: res=%+v pendingCalled=%q err=%v", res, pendingCalled, err)
	}
	if _, ok := st.Inspiration(res.Inspiration.ID); !ok {
		t.Fatal("live GUI store did not receive IPC mutation")
	}
}
