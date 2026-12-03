package linkpreview

import (
	"testing"

	"schednautix/internal/model"
)

func TestExtractURL(t *testing.T) {
	for _, tc := range []struct{ text, url, rest string }{
		{"https://github.com/egoist/mygo", "https://github.com/egoist/mygo", ""},
		{"这个不错 https://x.com/jack/status/20?s=20 回头试试 #工具", "https://x.com/jack/status/20?s=20", "这个不错 回头试试 #工具"},
		{"看这个（https://example.com/a）。", "https://example.com/a", "看这个（ ）。"},
		{"see https://example.com/a.", "https://example.com/a", "see"},
		{"https://en.wikipedia.org/wiki/Go_(game) 围棋", "https://en.wikipedia.org/wiki/Go_(game)", "围棋"},
		{"只是一个想法", "", "只是一个想法"},
		{"第一行\nhttps://example.com/a  第二行\n第三行", "https://example.com/a", "第一行\n第二行\n第三行"},
	} {
		url, rest := ExtractURL(tc.text)
		if url != tc.url || rest != tc.rest {
			t.Errorf("ExtractURL(%q) = %q, %q; want %q, %q", tc.text, url, rest, tc.url, tc.rest)
		}
	}
}

func TestClassify(t *testing.T) {
	for _, tc := range []struct {
		raw  string
		want Target
	}{
		{"https://github.com/egoist/mygo", Target{Kind: model.InspirationGitHub, URL: "https://github.com/egoist/mygo", Owner: "egoist", Repo: "mygo", RepoCard: true}},
		{"http://www.github.com/egoist/mygo.git?tab=readme-ov-file", Target{Kind: model.InspirationGitHub, URL: "https://github.com/egoist/mygo", Owner: "egoist", Repo: "mygo", RepoCard: true}},
		{"https://github.com/egoist/mygo/tree/main/docs", Target{Kind: model.InspirationGitHub, URL: "https://github.com/egoist/mygo/tree/main/docs", Owner: "egoist", Repo: "mygo", RepoCard: true}},
		{"https://github.com/golang/go/issues/1#issuecomment-2", Target{Kind: model.InspirationGitHub, URL: "https://github.com/golang/go/issues/1#issuecomment-2", Owner: "golang", Repo: "go"}},
		{"https://github.com/topics/cli", Target{Kind: model.InspirationLink, URL: "https://github.com/topics/cli"}},
		{"https://github.com/egoist", Target{Kind: model.InspirationLink, URL: "https://github.com/egoist"}},
		{"https://twitter.com/jack/status/20?s=20&t=abc", Target{Kind: model.InspirationX, URL: "https://x.com/i/status/20", Handle: "jack", TweetID: "20"}},
		{"https://x.com/jack/status/20/photo/1", Target{Kind: model.InspirationX, URL: "https://x.com/i/status/20", Handle: "jack", TweetID: "20"}},
		{"https://x.com/i/web/status/20", Target{Kind: model.InspirationX, URL: "https://x.com/i/status/20", TweetID: "20"}},
		{"https://fxtwitter.com/jack/status/20", Target{Kind: model.InspirationX, URL: "https://x.com/i/status/20", Handle: "jack", TweetID: "20"}},
		{"https://x.com/jack", Target{Kind: model.InspirationX, URL: "https://x.com/jack", Handle: "jack"}},
		{"https://Example.com/post?utm_source=x&id=7&fbclid=1", Target{Kind: model.InspirationLink, URL: "https://example.com/post?id=7"}},
		{"https://example.com", Target{Kind: model.InspirationLink, URL: "https://example.com/"}},
	} {
		got, err := Classify(tc.raw)
		if err != nil || got != tc.want {
			t.Errorf("Classify(%q) = %+v, %v; want %+v", tc.raw, got, err, tc.want)
		}
	}
	for _, raw := range []string{"", "ftp://example.com/a", "javascript:alert(1)", "github.com/a/b", "https://"} {
		if _, err := Classify(raw); err == nil {
			t.Errorf("Classify(%q) accepted an invalid link", raw)
		}
	}
}
