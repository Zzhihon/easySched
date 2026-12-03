package linkpreview

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"path"
	"strings"

	"golang.org/x/net/html"
	"golang.org/x/net/html/atom"
	"golang.org/x/net/html/charset"

	"schednautix/internal/model"
)

const maxHTMLBody = 1 << 20

// openGraph reads a page's OpenGraph and Twitter card tags, as chat apps do.
func (f *Fetcher) openGraph(ctx context.Context, rawURL string) (model.LinkPreview, error) {
	res, err := f.get(ctx, rawURL, map[string]string{"Accept": "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5"})
	if err != nil {
		return model.LinkPreview{}, err
	}
	defer res.Body.Close()
	if res.StatusCode == http.StatusNotFound || res.StatusCode == http.StatusGone {
		return model.LinkPreview{}, ErrNotFound
	}
	if res.StatusCode != http.StatusOK {
		return model.LinkPreview{}, fmt.Errorf("%s 返回 HTTP %d", res.Request.URL.Host, res.StatusCode)
	}

	final := res.Request.URL
	host := strings.TrimPrefix(final.Hostname(), "www.")
	contentType := res.Header.Get("Content-Type")
	if strings.HasPrefix(contentType, "image/") {
		return model.LinkPreview{SiteName: host, Title: path.Base(final.Path), ImageURL: final.String()}, nil
	}

	body, err := charset.NewReader(io.LimitReader(res.Body, maxHTMLBody), contentType)
	if err != nil {
		return model.LinkPreview{}, fmt.Errorf("页面编码无法识别：%w", err)
	}
	meta, title := parseHead(body)

	first := func(keys ...string) string {
		for _, k := range keys {
			if v := strings.TrimSpace(meta[k]); v != "" {
				return v
			}
		}
		return ""
	}
	p := model.LinkPreview{
		SiteName:    first("og:site_name", "application-name"),
		Title:       first("og:title", "twitter:title"),
		Description: first("og:description", "twitter:description", "description"),
		AuthorName:  first("author", "twitter:creator"),
		ImageURL:    first("og:image:secure_url", "og:image", "og:image:url", "twitter:image", "twitter:image:src"),
		PublishedAt: first("article:published_time"),
	}
	if p.Title == "" {
		p.Title = strings.TrimSpace(title)
	}
	if p.SiteName == "" {
		p.SiteName = host
	}
	if p.Title == "" {
		p.Title = host + final.Path
	}
	if p.ImageURL != "" {
		if ref, err := final.Parse(p.ImageURL); err == nil {
			p.ImageURL = ref.String()
		}
	}
	// "article:author" style values are profile links, not names.
	if _, err := url.ParseRequestURI(p.AuthorName); err == nil && strings.Contains(p.AuthorName, "://") {
		p.AuthorName = ""
	}
	return p, nil
}

// parseHead collects <meta> name/property → content pairs and the <title>.
// The first value of a name wins, as og:image may repeat.
func parseHead(r io.Reader) (meta map[string]string, title string) {
	meta = map[string]string{}
	z := html.NewTokenizer(r)
	for {
		switch z.Next() {
		case html.ErrorToken:
			return meta, title
		case html.StartTagToken, html.SelfClosingTagToken:
			tok := z.Token()
			switch tok.DataAtom {
			case atom.Meta:
				var name, content string
				for _, a := range tok.Attr {
					switch strings.ToLower(a.Key) {
					case "property", "name":
						if name == "" {
							name = strings.ToLower(strings.TrimSpace(a.Val))
						}
					case "content":
						content = a.Val
					}
				}
				if name != "" && content != "" {
					if _, seen := meta[name]; !seen {
						meta[name] = content
					}
				}
			case atom.Title:
				if title == "" && z.Next() == html.TextToken {
					title = z.Token().Data
				}
			case atom.Body:
				return meta, title
			}
		}
	}
}
