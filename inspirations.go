package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"github.com/egoist/mygo"
	"github.com/egoist/mygo/netproxy"

	"schednautix/internal/linkpreview"
	"schednautix/internal/model"
	"schednautix/internal/store"
)

const (
	// mediaScheme serves cached preview images to pages: media://localhost/<file>.
	mediaScheme         = "media"
	previewFetchTimeout = 30 * time.Second
)

// inspirationService fetches link previews and keeps their images on disk.
type inspirationService struct {
	store   *store.Store
	fetcher *linkpreview.Fetcher
	media   *linkpreview.MediaCache
}

// registerMediaScheme must run before any window is created.
func registerMediaScheme(mediaDir string) error {
	if err := os.MkdirAll(mediaDir, 0o755); err != nil {
		return err
	}
	return mygo.Protocol.Handle(mediaScheme, http.FileServerFS(os.DirFS(mediaDir)))
}

func newInspirationService(st *store.Store, mediaDir string) *inspirationService {
	// The system's proxy settings apply, as they do to the pages of the app.
	client := &http.Client{Transport: netproxy.Transport(), Timeout: previewFetchTimeout}
	return &inspirationService{
		store:   st,
		fetcher: linkpreview.New(client),
		media:   &linkpreview.MediaCache{Dir: mediaDir, Client: client},
	}
}

// refresh fetches an inspiration's preview and stores it. A failed fetch keeps a
// preview that was already complete, so refreshing offline loses nothing.
func (s *inspirationService) refresh(id string) (model.Inspiration, error) {
	insp, ok := s.store.Inspiration(id)
	if !ok {
		return model.Inspiration{}, errors.New("未找到对应灵感")
	}
	if insp.URL == "" {
		return insp, nil
	}
	ctx, cancel := context.WithTimeout(context.Background(), previewFetchTimeout)
	defer cancel()

	target, err := linkpreview.Classify(insp.URL)
	var preview model.LinkPreview
	if err == nil {
		preview, err = s.fetcher.Fetch(ctx, target)
	}
	if err != nil {
		if insp.Preview.State != model.PreviewReady {
			failed := model.LinkPreview{State: model.PreviewFailed, Error: err.Error()}
			if _, setErr := s.store.SetInspirationPreview(id, failed); setErr != nil {
				log.Printf("inspiration %s: store failed preview: %v", id, setErr)
			}
		}
		return model.Inspiration{}, err
	}

	// A missing image only costs the card its picture: the remote URL stays as a fallback.
	if preview.ImageURL != "" {
		preview.ImageFile, _ = s.media.Save(ctx, preview.ImageURL)
	}
	if preview.AvatarURL != "" {
		preview.AvatarFile, _ = s.media.Save(ctx, preview.AvatarURL)
	}
	previous, err := s.store.SetInspirationPreview(id, preview)
	if err != nil {
		// Deleted while fetching.
		s.releaseMedia(preview)
		return model.Inspiration{}, err
	}
	s.releaseMedia(previous)
	insp.Preview = preview
	return insp, nil
}

// releaseMedia deletes a preview's cached images unless another inspiration
// still shows them (posts of one author share an avatar).
func (s *inspirationService) releaseMedia(p model.LinkPreview) {
	files := []string{p.ImageFile, p.AvatarFile}
	for _, insp := range s.store.Snapshot().Inspirations {
		files = slices.DeleteFunc(files, func(f string) bool {
			return f == insp.Preview.ImageFile || f == insp.Preview.AvatarFile
		})
	}
	s.media.Remove(files...)
}

// resumePending fetches the previews that an earlier run left unfinished or
// failed on, such as links collected offline.
func (s *inspirationService) resumePending() {
	for _, insp := range s.store.Snapshot().Inspirations {
		if insp.URL != "" && insp.Preview.State != model.PreviewReady {
			if _, err := s.refresh(insp.ID); err != nil {
				log.Printf("inspiration %s: preview: %v", insp.ID, err)
			}
		}
	}
}

func (a *AppService) requireInspirations() (*inspirationService, error) {
	a.mu.RLock()
	svc := a.inspirations
	a.mu.RUnlock()
	if svc == nil {
		return nil, errors.New("数据存储尚未就绪")
	}
	return svc, nil
}

// CreateInspiration collects a link (with an optional note and #tags) or a plain
// idea into the inspiration collection, then fetches its content card in the background.
func (a *AppService) CreateInspiration(in model.CreateInspirationInput) (model.CreateInspirationResult, error) {
	svc, err := a.requireInspirations()
	if err != nil {
		return model.CreateInspirationResult{}, err
	}
	insp, duplicate, err := svc.store.CreateInspiration(in)
	if err != nil {
		return model.CreateInspirationResult{}, err
	}
	if insp.Preview.State == model.PreviewPending {
		go func() {
			if _, err := svc.refresh(insp.ID); err != nil {
				log.Printf("inspiration %s: preview: %v", insp.ID, err)
			}
		}()
	}
	return model.CreateInspirationResult{Inspiration: insp, Duplicate: duplicate}, nil
}

// UpdateInspiration edits an inspiration's note, tags, pin and tried state.
func (a *AppService) UpdateInspiration(in model.UpdateInspirationInput) (model.Inspiration, error) {
	svc, err := a.requireInspirations()
	if err != nil {
		return model.Inspiration{}, err
	}
	return svc.store.UpdateInspiration(in)
}

// DeleteInspiration removes an inspiration and its cached images.
func (a *AppService) DeleteInspiration(id string) error {
	svc, err := a.requireInspirations()
	if err != nil {
		return err
	}
	removed, found, err := svc.store.DeleteInspiration(id)
	if err != nil || !found {
		return err
	}
	svc.releaseMedia(removed.Preview)
	return nil
}

// RefreshInspiration fetches an inspiration's content card again (latest stars, or a retry).
func (a *AppService) RefreshInspiration(id string) (model.Inspiration, error) {
	svc, err := a.requireInspirations()
	if err != nil {
		return model.Inspiration{}, err
	}
	return svc.refresh(id)
}

// ConvertInspirationToTask adds a task to try an inspiration out; completing the
// task marks the inspiration as tried.
func (a *AppService) ConvertInspirationToTask(in model.ConvertInspirationInput) (model.Task, error) {
	svc, err := a.requireInspirations()
	if err != nil {
		return model.Task{}, err
	}
	return svc.store.ConvertInspirationToTask(in)
}

// OpenExternalLink opens a collected http(s) link in the default browser.
func (a *AppService) OpenExternalLink(rawURL string) error {
	if _, err := linkpreview.Classify(rawURL); err != nil {
		return err
	}
	return mygo.Shell.OpenExternal(rawURL)
}

// ClipboardLink returns the link on the clipboard when the clipboard holds
// nothing but one http(s) link that is not collected yet, and "" otherwise.
// The quick panel offers to collect it.
func (a *AppService) ClipboardLink() string {
	svc, err := a.requireInspirations()
	if err != nil {
		return ""
	}
	text := strings.TrimSpace(mygo.Clipboard.ReadText())
	if len(text) > 2048 {
		return ""
	}
	link, rest := linkpreview.ExtractURL(text)
	if link == "" || rest != "" {
		return ""
	}
	target, err := linkpreview.Classify(link)
	if err != nil {
		return ""
	}
	for _, insp := range svc.store.Snapshot().Inspirations {
		if insp.URL == target.URL {
			return ""
		}
	}
	return target.URL
}

func mediaDirFor(userDataDir string) string {
	return filepath.Join(userDataDir, "media")
}
