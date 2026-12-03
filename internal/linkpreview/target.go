// Package linkpreview turns a collected link into a content card: it recognizes
// GitHub and X (Twitter) links, reads their public metadata, and falls back to
// the page's OpenGraph tags for any other site.
package linkpreview

import (
	"errors"
	"net/url"
	"regexp"
	"strings"

	"schednautix/internal/model"
)

// Target is a link recognized by Classify.
type Target struct {
	Kind model.InspirationKind
	URL  string // canonical form, used to detect duplicates

	// GitHub repository links.
	Owner, Repo string
	// RepoCard is true when the repository itself is the subject (its root, code
	// or files), false for pages with their own title such as issues and releases.
	RepoCard bool

	// X post links.
	Handle  string // empty for /i/status/<id> links
	TweetID string
}

var (
	urlExpr = regexp.MustCompile(`https?://[^\s<>"'，。；、！？（）【】《》]+`)
	// Punctuation that ends a sentence rather than a URL.
	urlTrailing = ".,;:!?)]}>\"'"

	tweetIDExpr = regexp.MustCompile(`^\d{1,25}$`)

	xHosts = map[string]bool{
		"x.com": true, "twitter.com": true,
		"mobile.x.com": true, "mobile.twitter.com": true, "m.twitter.com": true,
		// Embed-fixing mirrors that people share in chats.
		"fxtwitter.com": true, "vxtwitter.com": true, "fixupx.com": true, "fixvx.com": true,
	}

	// First path segments of github.com that are not an account.
	githubReserved = map[string]bool{
		"about": true, "apps": true, "collections": true, "contact": true, "customer-stories": true,
		"enterprise": true, "events": true, "explore": true, "features": true, "issues": true,
		"login": true, "marketplace": true, "new": true, "notifications": true, "orgs": true,
		"organizations": true, "pricing": true, "pulls": true, "search": true, "security": true,
		"settings": true, "signup": true, "site": true, "sponsors": true, "topics": true,
		"trending": true, "users": true,
	}

	// Repository sub-pages whose preview is the repository card.
	githubRepoViews = map[string]bool{"": true, "tree": true, "blob": true, "wiki": true}

	trackingParams = map[string]bool{
		"fbclid": true, "gclid": true, "igshid": true, "ref_src": true, "ref_url": true,
		"spm": true, "mc_cid": true, "mc_eid": true,
	}
)

// ExtractURL finds the first http(s) link in text and returns it with the
// remaining text (the note). rawURL is empty when text holds no link.
func ExtractURL(text string) (rawURL, rest string) {
	loc := urlExpr.FindStringIndex(text)
	if loc == nil {
		return "", strings.TrimSpace(text)
	}
	raw := text[loc[0]:loc[1]]
	link := strings.TrimRight(raw, urlTrailing)
	// Keep the closing parentheses that belong to the URL, as in Wikipedia links.
	for len(link) < len(raw) && raw[len(link)] == ')' && strings.Count(link, "(") > strings.Count(link, ")") {
		link = raw[:len(link)+1]
	}
	// Tidy the gap the link leaves, keeping the note's line breaks.
	lines := strings.Split(text[:loc[0]]+" "+text[loc[1]:], "\n")
	for i, line := range lines {
		lines[i] = strings.Join(strings.Fields(line), " ")
	}
	return link, strings.TrimSpace(strings.Join(lines, "\n"))
}

// Classify recognizes a link and returns its canonical form.
func Classify(raw string) (Target, error) {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || u.Host == "" || (u.Scheme != "http" && u.Scheme != "https") {
		return Target{}, errors.New("不是有效的 http(s) 链接")
	}
	u.Host = strings.ToLower(u.Host)
	u.User = nil
	host := strings.TrimPrefix(u.Hostname(), "www.")
	segs := pathSegments(u.Path)

	switch {
	case xHosts[host]:
		return classifyX(segs), nil
	case host == "github.com":
		if t, ok := classifyGitHub(u, segs); ok {
			return t, nil
		}
	}

	q := u.Query()
	for name := range q {
		if trackingParams[name] || strings.HasPrefix(name, "utm_") {
			q.Del(name)
		}
	}
	u.RawQuery = q.Encode()
	if u.Path == "" {
		u.Path = "/"
	}
	return Target{Kind: model.InspirationLink, URL: u.String()}, nil
}

func classifyX(segs []string) Target {
	// /<handle>/status/<id>[/photo/1], /i/status/<id>, /i/web/status/<id>
	for i := 1; i+1 < len(segs); i++ {
		if (segs[i] == "status" || segs[i] == "statuses") && tweetIDExpr.MatchString(segs[i+1]) {
			handle := segs[0]
			if handle == "i" {
				handle = ""
			}
			// The canonical address leaves the handle out: /i/status/<id> opens the
			// post whoever wrote it, so one post is one entry however it was shared.
			return Target{Kind: model.InspirationX, Handle: handle, TweetID: segs[i+1], URL: "https://x.com/i/status/" + segs[i+1]}
		}
	}
	t := Target{Kind: model.InspirationX, URL: "https://x.com/" + strings.Join(segs, "/")}
	if len(segs) == 1 {
		t.Handle = segs[0]
	}
	return t
}

func classifyGitHub(u *url.URL, segs []string) (Target, bool) {
	if len(segs) < 2 || githubReserved[strings.ToLower(segs[0])] {
		return Target{}, false
	}
	owner, repo := segs[0], strings.TrimSuffix(segs[1], ".git")
	if repo == "" {
		return Target{}, false
	}
	t := Target{Kind: model.InspirationGitHub, Owner: owner, Repo: repo}
	view := ""
	if len(segs) > 2 {
		view = segs[2]
	}
	t.RepoCard = githubRepoViews[view]
	if len(segs) == 2 {
		t.URL = "https://github.com/" + owner + "/" + repo
		return t, true
	}
	clean := url.URL{Scheme: "https", Host: "github.com", Path: "/" + owner + "/" + repo + "/" + strings.Join(segs[2:], "/"), Fragment: u.Fragment}
	t.URL = clean.String()
	return t, true
}

func pathSegments(p string) []string {
	var out []string
	for _, s := range strings.Split(p, "/") {
		if s != "" {
			out = append(out, s)
		}
	}
	return out
}
