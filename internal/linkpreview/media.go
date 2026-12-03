package linkpreview

import (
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

const maxMediaBytes = 12 << 20

var mediaExtensions = map[string]string{
	"image/jpeg": ".jpg", "image/png": ".png", "image/gif": ".gif",
	"image/webp": ".webp", "image/avif": ".avif", "image/svg+xml": ".svg",
}

// MediaCache keeps preview images on disk, so cards render offline and stay
// complete after the original post is deleted.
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

// Remove deletes cached files by name. Names that are empty or missing are skipped.
func (c *MediaCache) Remove(names ...string) {
	for _, name := range names {
		if name == "" || name != filepath.Base(name) {
			continue
		}
		_ = os.Remove(filepath.Join(c.Dir, name))
	}
}
