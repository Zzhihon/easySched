package linkpreview

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"strings"
)

const maxMediaBytes = 20 << 20

var mediaExtensions = map[string]string{
	"image/jpeg":    ".jpg",
	"image/jpg":     ".jpg",
	"image/png":     ".png",
	"image/gif":     ".gif",
	"image/webp":    ".webp",
	"image/avif":    ".avif",
	"image/svg+xml": ".svg",
}

var extToMIME = map[string]string{
	".jpg":  "image/jpeg",
	".jpeg": "image/jpeg",
	".png":  "image/png",
	".gif":  "image/gif",
	".webp": "image/webp",
	".avif": "image/avif",
	".svg":  "image/svg+xml",
}

// IsSupportedImageExt reports whether a file path has a supported image extension.
func IsSupportedImageExt(path string) bool {
	_, ok := extToMIME[strings.ToLower(filepath.Ext(path))]
	return ok
}

// MediaCache keeps preview images and local diagrams on disk, so cards render
// offline and stay complete after the original source is gone.
type MediaCache struct {
	Dir    string
	Client *http.Client
}

// Save downloads an image and returns its file name inside Dir. The name is
// derived from the URL, so saving the same image twice costs one download.
func (c *MediaCache) Save(ctx context.Context, rawURL string) (string, error) {
	if rawURL == "" {
		return "", errors.New("no image")
	}
	sum := sha256.Sum256([]byte(rawURL))
	base := hex.EncodeToString(sum[:12])
	if existing, _ := filepath.Glob(filepath.Join(c.Dir, base+".*")); len(existing) > 0 {
		return filepath.Base(existing[0]), nil
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, rawURL, nil)
	if err != nil {
		return "", err
	}
	req.Header.Set("User-Agent", browserUA)
	res, err := c.Client.Do(req)
	if err != nil {
		return "", err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return "", fmt.Errorf("image: HTTP %d", res.StatusCode)
	}
	mediaType, _, _ := mime.ParseMediaType(res.Header.Get("Content-Type"))
	ext, ok := mediaExtensions[strings.ToLower(mediaType)]
	if !ok {
		return "", fmt.Errorf("image: unsupported type %q", mediaType)
	}

	if err := os.MkdirAll(c.Dir, 0o755); err != nil {
		return "", err
	}
	tmp, err := os.CreateTemp(c.Dir, base+"-*.part")
	if err != nil {
		return "", err
	}
	defer os.Remove(tmp.Name())
	n, err := io.Copy(tmp, io.LimitReader(res.Body, maxMediaBytes+1))
	if closeErr := tmp.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		return "", err
	}
	if n > maxMediaBytes {
		return "", errors.New("image: too large")
	}
	name := base + ext
	if err := os.Rename(tmp.Name(), filepath.Join(c.Dir, name)); err != nil {
		return "", err
	}
	return name, nil
}

// SaveBytes writes raw image bytes to Dir, deduplicating by content hash.
func (c *MediaCache) SaveBytes(data []byte, mimeType string) (string, error) {
	if len(data) == 0 {
		return "", errors.New("图片内容为空")
	}
	if len(data) > maxMediaBytes {
		return "", errors.New("图片超过 20MB 限制")
	}
	ext, ok := resolveImageExtension(data, mimeType)
	if !ok {
		return "", errors.New("仅支持 PNG、JPG、WebP、GIF、AVIF 或 SVG 格式图片")
	}
	sum := sha256.Sum256(data)
	name := "img_" + hex.EncodeToString(sum[:12]) + ext
	target := filepath.Join(c.Dir, name)
	if _, err := os.Stat(target); err == nil {
		return name, nil
	}
	if err := os.MkdirAll(c.Dir, 0o755); err != nil {
		return "", err
	}
	tmp, err := os.CreateTemp(c.Dir, "img-*.part")
	if err != nil {
		return "", err
	}
	defer os.Remove(tmp.Name())
	if _, err := tmp.Write(data); err != nil {
		_ = tmp.Close()
		return "", err
	}
	if err := tmp.Close(); err != nil {
		return "", err
	}
	if err := os.Rename(tmp.Name(), target); err != nil {
		return "", err
	}
	return name, nil
}

// SaveFile reads a local image file and copies it into Dir.
func (c *MediaCache) SaveFile(path string) (string, error) {
	f, err := os.Open(path)
	if err != nil {
		return "", err
	}
	defer f.Close()
	data, err := io.ReadAll(io.LimitReader(f, maxMediaBytes+1))
	if err != nil {
		return "", err
	}
	if len(data) > maxMediaBytes {
		return "", errors.New("图片超过 20MB 限制")
	}
	hint := extToMIME[strings.ToLower(filepath.Ext(path))]
	return c.SaveBytes(data, hint)
}

// Path resolves a safe cached file name to its full path on disk.
func (c *MediaCache) Path(name string) (string, bool) {
	if name == "" || name != filepath.Base(name) {
		return "", false
	}
	full := filepath.Join(c.Dir, name)
	if _, err := os.Stat(full); err != nil {
		return "", false
	}
	return full, true
}

// Remove deletes cached files by name. Names that are empty or missing are skipped.
func (c *MediaCache) Remove(names ...string) {
	for _, name := range names {
		if name == "" || name != filepath.Base(name) {
			continue
		}
		_ = os.Remove(filepath.Join(c.Dir, name))
	}
}

func resolveImageExtension(data []byte, hint string) (string, bool) {
	if hint != "" {
		if mediaType, _, err := mime.ParseMediaType(hint); err == nil {
			if ext, ok := mediaExtensions[strings.ToLower(mediaType)]; ok {
				return ext, true
			}
		}
	}
	head := data
	if len(head) > 512 {
		head = head[:512]
	}
	trimmed := bytes.TrimSpace(head)
	if bytes.HasPrefix(trimmed, []byte("<svg")) ||
		(bytes.HasPrefix(trimmed, []byte("<?xml")) && bytes.Contains(bytes.ToLower(trimmed), []byte("<svg"))) {
		return ".svg", true
	}
	detected := strings.ToLower(http.DetectContentType(head))
	if ext, ok := mediaExtensions[detected]; ok {
		return ext, true
	}
	// ISO BMFF AVIF container check ("ftypavif" / "ftypavis")
	if len(head) >= 12 && string(head[4:8]) == "ftyp" {
		brand := string(head[8:12])
		if brand == "avif" || brand == "avis" {
			return ".avif", true
		}
	}
	return "", false
}
