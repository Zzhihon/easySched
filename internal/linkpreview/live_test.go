//go:build live

package linkpreview

import (
	"context"
	"encoding/json"
	"net/http"
	"os"
	"testing"
	"time"
)

// Run with: go test -tags live -run Live -v ./internal/linkpreview/ (needs network).
func TestLive(t *testing.T) {
	client := &http.Client{Timeout: 30 * time.Second}
	f := New(client)
	media := &MediaCache{Dir: t.TempDir(), Client: client}
	for _, raw := range []string{
		"https://github.com/egoist/mygo",
		"https://github.com/golang/go/issues/1",
		"https://twitter.com/elonmusk/status/1585341984679469056?s=20&t=abc",
		"https://x.com/jack/status/20/photo/1",
		"https://go.dev/blog/go1.22",
		"https://www.bilibili.com/",
	} {
		target, err := Classify(raw)
		if err != nil {
			t.Fatal(err)
		}
		p, err := f.Fetch(context.Background(), target)
		if err != nil {
			t.Errorf("%s: %v", raw, err)
			continue
		}
		if p.ImageURL != "" {
			p.ImageFile, err = media.Save(context.Background(), p.ImageURL)
			if err != nil {
				t.Logf("%s: image not cached: %v", raw, err)
			}
		}
		out, _ := json.MarshalIndent(p, "", "  ")
		t.Logf("%s -> %s (%s)\n%s", raw, target.URL, target.Kind, out)
	}
	entries, _ := os.ReadDir(media.Dir)
	for _, e := range entries {
		info, _ := e.Info()
		t.Logf("cached %s %d bytes", e.Name(), info.Size())
	}
}
