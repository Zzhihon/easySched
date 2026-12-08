package linkpreview

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestMediaCacheSaveBytesAndFile(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "media")
	cache := &MediaCache{Dir: dir}

	// Minimal valid 1x1 PNG header + body.
	pngBytes := []byte{
		0x89, 'P', 'N', 'G', 0x0d, 0x0a, 0x1a, 0x0a,
		0x00, 0x00, 0x00, 0x0d, 'I', 'H', 'D', 'R',
		0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
		0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
		0xde, 0x00, 0x00, 0x00, 0x0c, 'I', 'D', 'A',
		'T', 0x08, 0xd7, 0x63, 0xf8, 0xcf, 0xc0, 0x00,
		0x00, 0x03, 0x01, 0x01, 0x00, 0x18, 0xdd, 0x8d,
		0xb4, 0x00, 0x00, 0x00, 0x00, 'I', 'E', 'N',
		'D', 0xae, 0x42, 0x60, 0x82,
	}

	name1, err := cache.SaveBytes(pngBytes, "")
	if err != nil {
		t.Fatalf("SaveBytes PNG: %v", err)
	}
	if !strings.HasPrefix(name1, "img_") || !strings.HasSuffix(name1, ".png") {
		t.Errorf("unexpected filename %q", name1)
	}

	// Saving identical bytes deduplicates to the same filename.
	name2, err := cache.SaveBytes(pngBytes, "image/png")
	if err != nil || name2 != name1 {
		t.Fatalf("dedup failed: %q vs %q, err=%v", name2, name1, err)
	}

	// Path validation rejects path traversal.
	if _, ok := cache.Path("../etc/passwd"); ok {
		t.Error("Path accepted traversal")
	}
	full, ok := cache.Path(name1)
	if !ok || filepath.Base(full) != name1 {
		t.Errorf("Path(%q) = %q, ok=%v", name1, full, ok)
	}

	// SVG diagram detection without explicit MIME hint.
	svgName, err := cache.SaveBytes([]byte(`<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>`), "")
	if err != nil || !strings.HasSuffix(svgName, ".svg") {
		t.Fatalf("SaveBytes SVG: %q, %v", svgName, err)
	}

	// Non-image payload is rejected.
	if _, err := cache.SaveBytes([]byte("hello plain text"), ""); err == nil {
		t.Error("plain text should not be accepted as an image")
	}

	// SaveFile imports an image from disk.
	srcPath := filepath.Join(t.TempDir(), "diagram.png")
	if err := os.WriteFile(srcPath, pngBytes, 0o600); err != nil {
		t.Fatal(err)
	}
	fromFile, err := cache.SaveFile(srcPath)
	if err != nil || fromFile != name1 {
		t.Fatalf("SaveFile: %q, err=%v", fromFile, err)
	}

	cache.Remove(name1, svgName)
	if _, ok := cache.Path(name1); ok {
		t.Error("file still present after Remove")
	}
}
