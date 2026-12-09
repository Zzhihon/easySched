package main

import (
	"bytes"
	"context"
	"encoding/base64"
	"errors"
	"image"
	_ "image/gif"
	_ "image/jpeg"
	"image/png"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"github.com/egoist/mygo"
	"github.com/egoist/mygo/netproxy"
	"github.com/egoist/mygo/transfer"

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
	if insp.Kind == model.InspirationImage || insp.URL == "" {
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
// still shows them (posts of one author share an avatar, or duplicate images).
func (s *inspirationService) releaseMedia(p model.LinkPreview) {
	s.releaseMediaFiles(p.ImageFile, p.AvatarFile)
}

// releaseMediaFiles deletes any cached files that are no longer referenced by
// any remaining inspiration (cover preview, avatar, or sub-diagrams).
func (s *inspirationService) releaseMediaFiles(candidates ...string) {
	files := make([]string, 0, len(candidates))
	for _, f := range candidates {
		if f != "" && !slices.Contains(files, f) {
			files = append(files, f)
		}
	}
	if len(files) == 0 {
		return
	}
	for _, insp := range s.store.Snapshot().Inspirations {
		files = slices.DeleteFunc(files, func(f string) bool {
			if f == insp.Preview.ImageFile || f == insp.Preview.AvatarFile {
				return true
			}
			for _, img := range insp.Images {
				if f == img.File {
					return true
				}
			}
			return false
		})
	}
	s.media.Remove(files...)
}

// resumePending fetches the previews that an earlier run left unfinished or
// failed on, such as links collected offline.
func (s *inspirationService) resumePending() {
	for _, insp := range s.store.Snapshot().Inspirations {
		if insp.Kind != model.InspirationImage && insp.URL != "" && insp.Preview.State != model.PreviewReady {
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

// CreateImageInspiration saves a pasted or dropped diagram/image (plus optional
// extra sub-diagrams) to local media storage and adds it to the inspiration collection.
func (a *AppService) CreateImageInspiration(in model.CreateImageInspirationInput) (model.Inspiration, error) {
	svc, err := a.requireInspirations()
	if err != nil {
		return model.Inspiration{}, err
	}
	raw, mimeType, err := decodeBase64Image(in.DataBase64, in.MimeType)
	if err != nil {
		return model.Inspiration{}, err
	}
	file, err := svc.media.SaveBytes(raw, mimeType)
	if err != nil {
		return model.Inspiration{}, err
	}
	savedFiles := []string{file}
	extras := make([]model.DiagramImage, 0, len(in.ExtraImages))
	for _, ex := range in.ExtraImages {
		exRaw, exMime, decErr := decodeBase64Image(ex.DataBase64, ex.MimeType)
		if decErr != nil {
			svc.releaseMediaFiles(savedFiles...)
			return model.Inspiration{}, decErr
		}
		exFile, saveErr := svc.media.SaveBytes(exRaw, exMime)
		if saveErr != nil {
			svc.releaseMediaFiles(savedFiles...)
			return model.Inspiration{}, saveErr
		}
		savedFiles = append(savedFiles, exFile)
		extras = append(extras, model.DiagramImage{
			File:    exFile,
			Caption: ex.Caption,
		})
	}
	insp, err := svc.store.CreateImageInspiration(file, in.Title, in.Note, in.URL, in.Tags, extras...)
	if err != nil {
		svc.releaseMediaFiles(savedFiles...)
		return model.Inspiration{}, err
	}
	return insp, nil
}

// AddInspirationImages appends one or more pasted/dropped sub-diagrams to an existing diagram card.
func (a *AppService) AddInspirationImages(in model.AddInspirationImagesInput) (model.Inspiration, error) {
	svc, err := a.requireInspirations()
	if err != nil {
		return model.Inspiration{}, err
	}
	if len(in.Images) == 0 {
		return model.Inspiration{}, errors.New("请至少选择一张子图")
	}
	savedFiles := make([]string, 0, len(in.Images))
	additions := make([]model.DiagramImage, 0, len(in.Images))
	for _, item := range in.Images {
		raw, mimeType, decErr := decodeBase64Image(item.DataBase64, item.MimeType)
		if decErr != nil {
			svc.releaseMediaFiles(savedFiles...)
			return model.Inspiration{}, decErr
		}
		file, saveErr := svc.media.SaveBytes(raw, mimeType)
		if saveErr != nil {
			svc.releaseMediaFiles(savedFiles...)
			return model.Inspiration{}, saveErr
		}
		savedFiles = append(savedFiles, file)
		additions = append(additions, model.DiagramImage{
			File:    file,
			Caption: item.Caption,
		})
	}
	updated, err := svc.store.AddInspirationImages(in.InspirationID, additions)
	if err != nil {
		svc.releaseMediaFiles(savedFiles...)
		return model.Inspiration{}, err
	}
	return updated, nil
}

// PickSubImages opens a native file chooser to append one or more sub-diagrams
// to an existing diagram inspiration.
func (a *AppService) PickSubImages(ctx context.Context, inspirationID string) (model.Inspiration, error) {
	svc, err := a.requireInspirations()
	if err != nil {
		return model.Inspiration{}, err
	}
	existing, ok := svc.store.Inspiration(inspirationID)
	if !ok {
		return model.Inspiration{}, errors.New("未找到对应图解")
	}
	paths, err := mygo.Dialog.Open(mygo.OpenDialogOptions{
		Parent:      mygo.CallerWindow(ctx),
		Title:       "选择要追加的子图",
		ButtonLabel: "添加子图",
		Multiple:    true,
		Filters: []mygo.FileFilter{{
			Name:       "图片文件",
			Extensions: []string{"png", "jpg", "jpeg", "webp", "gif", "svg", "avif"},
		}},
	})
	if err != nil || len(paths) == 0 {
		return existing, err
	}
	savedFiles := make([]string, 0, len(paths))
	additions := make([]model.DiagramImage, 0, len(paths))
	for _, p := range paths {
		file, saveErr := svc.media.SaveFile(p)
		if saveErr != nil {
			svc.releaseMediaFiles(savedFiles...)
			return existing, saveErr
		}
		base := filepath.Base(p)
		caption := strings.TrimSuffix(base, filepath.Ext(base))
		savedFiles = append(savedFiles, file)
		additions = append(additions, model.DiagramImage{
			File:    file,
			Caption: caption,
		})
	}
	updated, err := svc.store.AddInspirationImages(inspirationID, additions)
	if err != nil {
		svc.releaseMediaFiles(savedFiles...)
		return existing, err
	}
	return updated, nil
}

// UpdateInspirationImage edits the optional caption of one sub-diagram.
func (a *AppService) UpdateInspirationImage(in model.UpdateInspirationImageInput) (model.Inspiration, error) {
	svc, err := a.requireInspirations()
	if err != nil {
		return model.Inspiration{}, err
	}
	return svc.store.UpdateInspirationImageCaption(in.InspirationID, in.ImageID, in.Caption)
}

// SetInspirationCoverImage promotes one sub-diagram to be the cover image of its card.
func (a *AppService) SetInspirationCoverImage(inspirationID string, imageID string) (model.Inspiration, error) {
	svc, err := a.requireInspirations()
	if err != nil {
		return model.Inspiration{}, err
	}
	return svc.store.SetInspirationCoverImage(inspirationID, imageID)
}

// RemoveInspirationImage deletes one sub-diagram from a multi-image diagram card
// and releases its cached file if no other entry references it.
func (a *AppService) RemoveInspirationImage(inspirationID string, imageID string) (model.Inspiration, error) {
	svc, err := a.requireInspirations()
	if err != nil {
		return model.Inspiration{}, err
	}
	updated, removedFile, err := svc.store.RemoveInspirationImage(inspirationID, imageID)
	if err != nil {
		return model.Inspiration{}, err
	}
	svc.releaseMediaFiles(removedFile)
	return updated, nil
}

// PickImageInspirations opens a native file chooser to import one or more local
// architecture diagrams / images into the inspiration collection.
func (a *AppService) PickImageInspirations(ctx context.Context) ([]model.Inspiration, error) {
	svc, err := a.requireInspirations()
	if err != nil {
		return nil, err
	}
	paths, err := mygo.Dialog.Open(mygo.OpenDialogOptions{
		Parent:      mygo.CallerWindow(ctx),
		Title:       "选择架构图或图解图片",
		ButtonLabel: "收入图解",
		Multiple:    true,
		Filters: []mygo.FileFilter{{
			Name:       "图片文件",
			Extensions: []string{"png", "jpg", "jpeg", "webp", "gif", "svg", "avif"},
		}},
	})
	if err != nil || len(paths) == 0 {
		return []model.Inspiration{}, err
	}
	created := make([]model.Inspiration, 0, len(paths))
	for _, p := range paths {
		file, saveErr := svc.media.SaveFile(p)
		if saveErr != nil {
			return created, saveErr
		}
		base := filepath.Base(p)
		title := strings.TrimSuffix(base, filepath.Ext(base))
		insp, createErr := svc.store.CreateImageInspiration(file, title, "", "", nil)
		if createErr != nil {
			svc.releaseMedia(model.LinkPreview{ImageFile: file})
			return created, createErr
		}
		created = append(created, insp)
	}
	return created, nil
}

// ClipboardImage checks whether the system clipboard currently holds an image
// (either screenshot PNG data or a copied image file).
func (a *AppService) ClipboardImage() model.ClipboardImageInfo {
	if _, err := a.requireInspirations(); err != nil {
		return model.ClipboardImageInfo{}
	}
	formats := mygo.Clipboard.Formats()
	if slices.Contains(formats, transfer.FileList) || slices.Contains(formats, transfer.URIList) {
		if files, err := mygo.Clipboard.ReadFiles(); err == nil {
			for _, f := range files {
				if linkpreview.IsSupportedImageExt(f) {
					return model.ClipboardImageInfo{
						HasImage: true,
						FileName: filepath.Base(f),
					}
				}
			}
		}
	}
	if slices.Contains(formats, transfer.PNG) {
		return model.ClipboardImageInfo{HasImage: true}
	}
	return model.ClipboardImageInfo{}
}

// readClipboardImages saves any image(s) currently on the system clipboard into
// the local media cache (supporting both Finder-copied image files and raw PNG screenshots).
func (s *inspirationService) readClipboardImages() (images []model.DiagramImage, savedFiles []string, err error) {
	formats := mygo.Clipboard.Formats()
	if slices.Contains(formats, transfer.FileList) || slices.Contains(formats, transfer.URIList) {
		if files, fileErr := mygo.Clipboard.ReadFiles(); fileErr == nil {
			for _, f := range files {
				if !linkpreview.IsSupportedImageExt(f) {
					continue
				}
				saved, saveErr := s.media.SaveFile(f)
				if saveErr != nil {
					s.releaseMediaFiles(savedFiles...)
					return nil, nil, saveErr
				}
				base := filepath.Base(f)
				caption := strings.TrimSuffix(base, filepath.Ext(base))
				savedFiles = append(savedFiles, saved)
				images = append(images, model.DiagramImage{
					File:    saved,
					Caption: caption,
				})
			}
			if len(images) > 0 {
				return images, savedFiles, nil
			}
		}
	}
	if slices.Contains(formats, transfer.PNG) {
		data, readErr := mygo.Clipboard.ReadFormat(transfer.PNG)
		if readErr != nil {
			return nil, nil, readErr
		}
		saved, saveErr := s.media.SaveBytes(data, "image/png")
		if saveErr != nil {
			return nil, nil, saveErr
		}
		savedFiles = append(savedFiles, saved)
		images = append(images, model.DiagramImage{File: saved})
		return images, savedFiles, nil
	}
	return nil, nil, errors.New("剪贴板里当前没有图片")
}

// CreateImageInspirationFromClipboard reads the image(s) on the system clipboard
// and saves them as a diagram inspiration with an optional note and #tags.
func (a *AppService) CreateImageInspirationFromClipboard(in model.CreateClipboardImageInput) (model.Inspiration, error) {
	svc, err := a.requireInspirations()
	if err != nil {
		return model.Inspiration{}, err
	}
	images, savedFiles, err := svc.readClipboardImages()
	if err != nil {
		return model.Inspiration{}, err
	}
	first := images[0]
	insp, createErr := svc.store.CreateImageInspiration(first.File, first.Caption, in.Note, "", in.Tags, images[1:]...)
	if createErr != nil {
		svc.releaseMediaFiles(savedFiles...)
		return model.Inspiration{}, createErr
	}
	return insp, nil
}

// AddClipboardImageToInspiration reads image(s) from the system clipboard and
// appends them as sub-diagrams to an existing diagram inspiration.
func (a *AppService) AddClipboardImageToInspiration(inspirationID string) (model.Inspiration, error) {
	svc, err := a.requireInspirations()
	if err != nil {
		return model.Inspiration{}, err
	}
	images, savedFiles, err := svc.readClipboardImages()
	if err != nil {
		return model.Inspiration{}, err
	}
	updated, addErr := svc.store.AddInspirationImages(inspirationID, images)
	if addErr != nil {
		svc.releaseMediaFiles(savedFiles...)
		return model.Inspiration{}, addErr
	}
	return updated, nil
}

func resolveInspirationMediaFile(insp model.Inspiration, imageID string) string {
	if imageID != "" {
		for _, img := range insp.Images {
			if img.ID == imageID && img.File != "" {
				return img.File
			}
		}
	}
	if insp.Preview.ImageFile != "" {
		return insp.Preview.ImageFile
	}
	if len(insp.Images) > 0 {
		return insp.Images[0].File
	}
	return ""
}

// CopyInspirationImage puts an inspiration's cached diagram image (or a specific
// sub-diagram when imageID is set) onto the system clipboard.
func (a *AppService) CopyInspirationImage(id string, imageID string) error {
	svc, err := a.requireInspirations()
	if err != nil {
		return err
	}
	insp, ok := svc.store.Inspiration(id)
	if !ok {
		return errors.New("未找到对应灵感")
	}
	fullPath, ok := svc.media.Path(resolveInspirationMediaFile(insp, imageID))
	if !ok {
		return errors.New("本地图片文件不存在")
	}
	ext := strings.ToLower(filepath.Ext(fullPath))
	raw, err := os.ReadFile(fullPath)
	if err != nil {
		return err
	}
	var pngBytes []byte
	switch ext {
	case ".png":
		pngBytes = raw
	case ".jpg", ".jpeg", ".gif":
		if img, _, decErr := image.Decode(bytes.NewReader(raw)); decErr == nil {
			var buf bytes.Buffer
			if encErr := png.Encode(&buf, img); encErr == nil {
				pngBytes = buf.Bytes()
			}
		}
	}
	if len(pngBytes) > 0 {
		item := transfer.NewItem(transfer.Bytes(transfer.PNG, pngBytes))
		return mygo.Clipboard.Write(transfer.New(item))
	}
	return mygo.Clipboard.WriteFiles(fullPath)
}

// RevealInspirationMedia shows an inspiration's cached local image (or a specific
// sub-diagram when imageID is set) in Finder.
func (a *AppService) RevealInspirationMedia(id string, imageID string) error {
	svc, err := a.requireInspirations()
	if err != nil {
		return err
	}
	insp, ok := svc.store.Inspiration(id)
	if !ok {
		return errors.New("未找到对应灵感")
	}
	fullPath, ok := svc.media.Path(resolveInspirationMediaFile(insp, imageID))
	if !ok {
		return errors.New("本地图片文件不存在")
	}
	mygo.Shell.ShowItemInFolder(fullPath)
	return nil
}

// UpdateInspiration edits an inspiration's note, tags, pin and tried state.
func (a *AppService) UpdateInspiration(in model.UpdateInspirationInput) (model.Inspiration, error) {
	svc, err := a.requireInspirations()
	if err != nil {
		return model.Inspiration{}, err
	}
	return svc.store.UpdateInspiration(in)
}

// DeleteInspiration removes an inspiration and its cached images (cover + all sub-diagrams).
func (a *AppService) DeleteInspiration(id string) error {
	svc, err := a.requireInspirations()
	if err != nil {
		return err
	}
	removed, found, err := svc.store.DeleteInspiration(id)
	if err != nil || !found {
		return err
	}
	files := make([]string, 0, 2+len(removed.Images))
	files = append(files, removed.Preview.ImageFile, removed.Preview.AvatarFile)
	for _, img := range removed.Images {
		files = append(files, img.File)
	}
	svc.releaseMediaFiles(files...)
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

func decodeBase64Image(raw string, mimeHint string) ([]byte, string, error) {
	s := strings.TrimSpace(raw)
	if s == "" {
		return nil, "", errors.New("图片数据为空")
	}
	mimeType := strings.TrimSpace(mimeHint)
	if strings.HasPrefix(s, "data:") {
		if meta, payload, ok := strings.Cut(s[len("data:"):], ","); ok {
			if semi, _, _ := strings.Cut(meta, ";"); semi != "" && mimeType == "" {
				mimeType = semi
			}
			s = payload
		}
	}
	decoded, err := base64.StdEncoding.DecodeString(s)
	if err != nil {
		decoded, err = base64.RawStdEncoding.DecodeString(s)
		if err != nil {
			return nil, "", errors.New("图片数据解码失败")
		}
	}
	return decoded, mimeType, nil
}

func mediaDirFor(userDataDir string) string {
	return filepath.Join(userDataDir, "media")
}
