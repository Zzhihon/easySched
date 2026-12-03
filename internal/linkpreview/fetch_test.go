package linkpreview

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
	"time"

	"schednautix/internal/model"
)

// The payloads below are trimmed copies of what the real endpoints answered;
// live_test.go (build tag "live") runs the same code against the network.
const (
	repoJSON = `{"full_name":"egoist/mygo","description":" Develop desktop apps in Go ","language":"Go",
		"topics":["a","b","c","d","e","f","g"],"stargazers_count":7463,"forks_count":492,"pushed_at":"2026-12-03T17:53:16Z",
		"owner":{"login":"egoist","avatar_url":"https://avatars.githubusercontent.com/u/8784712?v=4"}}`

	tweetJSON = `{"__typename":"Tweet","favorite_count":1220843,"created_at":"2022-10-26T18:45:58.000Z",
		"text":"Entering Twitter HQ &amp; let that sink in! https://t.co/link https://t.co/D68z4K2wq7",
		"entities":{"urls":[{"url":"https://t.co/link","expanded_url":"https://example.com/sink"}]},
		"user":{"name":"Elon Musk","screen_name":"elonmusk","profile_image_url_https":"https://pbs.twimg.com/profile_images/1/a_normal.jpg"},
		"mediaDetails":[{"media_url_https":"https://pbs.twimg.com/ext_tw_video_thumb/1/pu/img/x.jpg","type":"video","url":"https://t.co/D68z4K2wq7"}],
		"quoted_tweet":{"text":"original","user":{"screen_name":"jack"},"mediaDetails":[]},
		"conversation_count":57995}`

	oembedJSON = `{"url":"https:\/\/x.com\/jack\/status\/20","author_name":"jack","author_url":"https:\/\/x.com\/jack",
		"html":"<blockquote class=\"twitter-tweet\"><p lang=\"en\" dir=\"ltr\">just setting up<br>my twttr &amp; more<\/p>&mdash; jack (@jack)<\/blockquote>"}`

	pageHTML = `<!doctype html><html><head><title>Plain title</title>
		<meta property="og:title" content="Go 1.22 is released!">
		<meta name="description" content="plain description">
		<meta property="og:description" content="Go 1.22 enhances for loops">
		<meta property="og:image" content="/doc/gopher.jpg"><meta property="og:image" content="/second.jpg">
		</head><body><meta property="og:title" content="ignored: in body"></body></html>`
)

func newTestFetcher(t *testing.T, routes map[string]http.HandlerFunc) (*Fetcher, *httptest.Server) {
	t.Helper()
	mux := http.NewServeMux()
	for pattern, h := range routes {
		mux.HandleFunc(pattern, h)
	}
	srv := httptest.NewServer(mux)
	t.Cleanup(srv.Close)
	f := New(srv.Client())
	f.Now = func() time.Time { return time.Date(2026, 12, 4, 9, 0, 0, 0, time.UTC) }
	f.GitHubAPI, f.GitHubImage = srv.URL+"/api", srv.URL+"/ghimg"
	f.Syndication, f.FxTwitter, f.OEmbed = srv.URL+"/synd", srv.URL+"/fx", srv.URL+"/oembed"
	return f, srv
}

func body(s string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) { _, _ = w.Write([]byte(s)) }
}

func TestFetchGitHubRepo(t *testing.T) {
	f, srv := newTestFetcher(t, map[string]http.HandlerFunc{"/api/repos/egoist/mygo": body(repoJSON)})
	p, err := f.Fetch(context.Background(), Target{Kind: model.InspirationGitHub, Owner: "egoist", Repo: "mygo", RepoCard: true})
	if err != nil {
		t.Fatal(err)
	}
	if p.State != model.PreviewReady || p.SiteName != "GitHub" || p.Title != "egoist/mygo" ||
		p.Description != "Develop desktop apps in Go" || p.Stars != 7463 || p.Forks != 492 || p.Language != "Go" {
		t.Errorf("unexpected preview: %+v", p)
	}
	if len(p.Topics) != 6 {
		t.Errorf("topics = %v, want the first 6", p.Topics)
	}
	if p.ImageURL != srv.URL+"/ghimg/egoist/mygo" || p.AvatarURL != "https://avatars.githubusercontent.com/u/8784712?s=96&v=4" {
		t.Errorf("image = %q, avatar = %q", p.ImageURL, p.AvatarURL)
	}
	if p.FetchedAt != "2026-12-04T09:00:00Z" {
		t.Errorf("fetchedAt = %q", p.FetchedAt)
	}
}

func TestFetchGitHubRepoMissingAndRateLimited(t *testing.T) {
	f, srv := newTestFetcher(t, map[string]http.HandlerFunc{
		"/api/repos/a/gone":    func(w http.ResponseWriter, r *http.Request) { http.NotFound(w, r) },
		"/api/repos/a/limited": func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusForbidden) },
		"/page/a/limited":      body(pageHTML),
	})
	_, err := f.Fetch(context.Background(), Target{Kind: model.InspirationGitHub, Owner: "a", Repo: "gone", RepoCard: true})
	if !errors.Is(err, ErrNotFound) {
		t.Errorf("missing repo: err = %v, want ErrNotFound", err)
	}
	// Rate limited: the repository page's OpenGraph tags answer instead.
	p, err := f.Fetch(context.Background(), Target{Kind: model.InspirationGitHub, Owner: "a", Repo: "limited", RepoCard: true, URL: srv.URL + "/page/a/limited"})
	if err != nil || p.Title != "Go 1.22 is released!" || p.SiteName != "GitHub" {
		t.Errorf("rate limited repo: %+v, %v", p, err)
	}
}

func TestFetchTweet(t *testing.T) {
	f, _ := newTestFetcher(t, map[string]http.HandlerFunc{"/synd/tweet-result": func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Query().Get("id") != "1585341984679469056" || r.URL.Query().Get("token") == "" {
			http.Error(w, "bad request", http.StatusBadRequest)
			return
		}
		_, _ = w.Write([]byte(tweetJSON))
	}})
	p, err := f.Fetch(context.Background(), Target{Kind: model.InspirationX, TweetID: "1585341984679469056", URL: "https://x.com/i/status/1585341984679469056"})
	if err != nil {
		t.Fatal(err)
	}
	wantText := "Entering Twitter HQ & let that sink in! https://example.com/sink\n\n引用 @jack：original"
	if p.Description != wantText {
		t.Errorf("description = %q, want %q", p.Description, wantText)
	}
	if p.AuthorName != "Elon Musk" || p.AuthorHandle != "elonmusk" || p.AvatarURL != "https://pbs.twimg.com/profile_images/1/a_bigger.jpg" {
		t.Errorf("author: %+v", p)
	}
	if !p.HasVideo || p.ImageURL != "https://pbs.twimg.com/ext_tw_video_thumb/1/pu/img/x.jpg" || p.Likes != 1220843 || p.Replies != 57995 || p.SiteName != "X" {
		t.Errorf("media and counts: %+v", p)
	}
}

func TestFetchTweetFallsBackToOEmbed(t *testing.T) {
	f, _ := newTestFetcher(t, map[string]http.HandlerFunc{
		"/synd/tweet-result": body(`{}`), // what the endpoint answers for a post it will not show
		"/fx/":               func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusBadGateway) },
		"/oembed":            body(oembedJSON),
	})
	p, err := f.Fetch(context.Background(), Target{Kind: model.InspirationX, Handle: "jack", TweetID: "20", URL: "https://x.com/i/status/20"})
	if err != nil {
		t.Fatal(err)
	}
	if p.Description != "just setting up\nmy twttr & more" || p.AuthorName != "jack" || p.AuthorHandle != "jack" {
		t.Errorf("unexpected preview: %+v", p)
	}
}

func TestFetchTweetGone(t *testing.T) {
	gone := func(w http.ResponseWriter, r *http.Request) { http.NotFound(w, r) }
	f, _ := newTestFetcher(t, map[string]http.HandlerFunc{"/synd/tweet-result": gone, "/fx/": gone, "/oembed": gone})
	_, err := f.Fetch(context.Background(), Target{Kind: model.InspirationX, TweetID: "1", URL: "https://x.com/i/status/1"})
	if !errors.Is(err, ErrNotFound) {
		t.Errorf("err = %v, want ErrNotFound", err)
	}
}

func TestFetchOpenGraph(t *testing.T) {
	f, srv := newTestFetcher(t, map[string]http.HandlerFunc{
		"/blog": body(pageHTML),
		"/bare": body(`<html><head><title> Only a title </title></head></html>`),
		"/gbk": func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "text/html; charset=gbk")
			_, _ = w.Write([]byte("<html><head><title>\xc1\xe9\xb8\xd0</title></head></html>"))
		},
		"/error": func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusInternalServerError) },
	})
	fetch := func(path string) (model.LinkPreview, error) {
		return f.Fetch(context.Background(), Target{Kind: model.InspirationLink, URL: srv.URL + path})
	}

	p, err := fetch("/blog")
	if err != nil {
		t.Fatal(err)
	}
	if p.Title != "Go 1.22 is released!" || p.Description != "Go 1.22 enhances for loops" || p.ImageURL != srv.URL+"/doc/gopher.jpg" || p.SiteName != "127.0.0.1" {
		t.Errorf("unexpected preview: %+v", p)
	}
	if p, err = fetch("/bare"); err != nil || p.Title != "Only a title" {
		t.Errorf("bare page: %+v, %v", p, err)
	}
	if p, err = fetch("/gbk"); err != nil || p.Title != "灵感" {
		t.Errorf("gbk page: %+v, %v", p, err)
	}
	if _, err = fetch("/error"); err == nil {
		t.Error("HTTP 500 gave a preview")
	}
}

func TestMediaCache(t *testing.T) {
	hits := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits++
		if r.URL.Path == "/page" {
			w.Header().Set("Content-Type", "text/html")
		} else {
			w.Header().Set("Content-Type", "image/png")
		}
		_, _ = w.Write([]byte("\x89PNG fake bytes"))
	}))
	defer srv.Close()
	c := &MediaCache{Dir: filepath.Join(t.TempDir(), "media"), Client: srv.Client()}

	name, err := c.Save(context.Background(), srv.URL+"/a.png")
	if err != nil || filepath.Ext(name) != ".png" {
		t.Fatalf("Save = %q, %v", name, err)
	}
	if again, _ := c.Save(context.Background(), srv.URL+"/a.png"); again != name || hits != 1 {
		t.Errorf("second Save = %q after %d requests, want the cached %q after 1", again, hits, name)
	}
	if _, err := c.Save(context.Background(), srv.URL+"/page"); err == nil {
		t.Error("Save accepted a non-image")
	}
	c.Remove(name, "", "../outside")
	if entries, _ := os.ReadDir(c.Dir); len(entries) != 0 {
		t.Errorf("%d files left after Remove", len(entries))
	}
}
