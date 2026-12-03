//go:build live

package main

import (
	"os"
	"path/filepath"
	"testing"

	"schednautix/internal/model"
	"schednautix/internal/store"
)

// TestLiveInspirationService collects real links the way the app does, through
// the system's proxy settings (a GUI app has no HTTP_PROXY of its own):
//
//	env -u HTTP_PROXY -u HTTPS_PROXY -u ALL_PROXY -u http_proxy -u https_proxy -u all_proxy \
//	  go test -tags live -run LiveInspirationService -v .
func TestLiveInspirationService(t *testing.T) {
	dir := t.TempDir()
	st, err := store.Open(filepath.Join(dir, "data.json"))
	if err != nil {
		t.Fatal(err)
	}
	svc := newInspirationService(st, mediaDirFor(dir))

	var ids []string
	for _, text := range []string{
		"https://github.com/egoist/mygo 桌面框架 #工具",
		"https://twitter.com/elonmusk/status/1585341984679469056?s=20",
	} {
		insp, _, err := st.CreateInspiration(model.CreateInspirationInput{Text: text})
		if err != nil {
			t.Fatal(err)
		}
		ids = append(ids, insp.ID)
	}
	// What the app does at startup for previews an earlier run left pending.
	svc.resumePending()

	for _, id := range ids {
		insp, _ := st.Inspiration(id)
		p := insp.Preview
		t.Logf("%s: state=%s title=%q author=%q image=%q avatar=%q err=%q", insp.URL, p.State, p.Title, p.AuthorName, p.ImageFile, p.AvatarFile, p.Error)
		if p.State != model.PreviewReady {
			t.Errorf("%s: preview %s: %s", insp.URL, p.State, p.Error)
		}
		for _, f := range []string{p.ImageFile, p.AvatarFile} {
			if f == "" {
				continue
			}
			if info, err := os.Stat(filepath.Join(mediaDirFor(dir), f)); err != nil || info.Size() == 0 {
				t.Errorf("cached file %s: %v", f, err)
			}
		}
	}

	// Deleting an inspiration releases its cached images.
	first, _ := st.Inspiration(ids[0])
	removed, _, _ := st.DeleteInspiration(ids[0])
	svc.releaseMedia(removed.Preview)
	for _, f := range []string{first.Preview.ImageFile, first.Preview.AvatarFile} {
		if f == "" {
			continue
		}
		if _, err := os.Stat(filepath.Join(mediaDirFor(dir), f)); !os.IsNotExist(err) {
			t.Errorf("cached file %s survived the delete", f)
		}
	}
}
