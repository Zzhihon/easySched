package linkpreview

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"

	"schednautix/internal/model"
)

const (
	browserUA   = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15"
	maxJSONBody = 2 << 20
)

// ErrNotFound reports that the link's content is gone or private.
var ErrNotFound = errors.New("内容不存在、已删除或不公开")

// Fetcher reads link previews over HTTP. The zero value is not usable: use New.
type Fetcher struct {
	Client *http.Client
	Now    func() time.Time

	// Service endpoints, replaced by tests.
	GitHubAPI   string
	GitHubImage string
	Syndication string
	FxTwitter   string
	OEmbed      string
}

// New returns a Fetcher for the public GitHub and X endpoints.
func New(client *http.Client) *Fetcher {
	return &Fetcher{
		Client:      client,
		Now:         time.Now,
		GitHubAPI:   "https://api.github.com",
		GitHubImage: "https://opengraph.githubassets.com/1",
		Syndication: "https://cdn.syndication.twimg.com",
		FxTwitter:   "https://api.fxtwitter.com",
		OEmbed:      "https://publish.twitter.com/oembed",
	}
}

// Fetch reads the preview of a classified link. The returned preview is ready.
func (f *Fetcher) Fetch(ctx context.Context, t Target) (model.LinkPreview, error) {
	var (
		p   model.LinkPreview
		err error
	)
	switch {
	case t.Kind == model.InspirationGitHub && t.RepoCard:
		p, err = f.githubRepo(ctx, t)
	case t.Kind == model.InspirationX && t.TweetID != "":
		p, err = f.tweet(ctx, t)
	default:
		p, err = f.openGraph(ctx, t.URL)
	}
	if err != nil {
		return model.LinkPreview{}, err
	}
	switch t.Kind {
	case model.InspirationGitHub:
		p.SiteName = "GitHub"
	case model.InspirationX:
		p.SiteName = "X"
		if p.AuthorHandle == "" {
			p.AuthorHandle = t.Handle
		}
	}
	p.State = model.PreviewReady
	p.FetchedAt = f.Now().Format(time.RFC3339)
	return p, nil
}

// ---- GitHub ----

type githubRepo struct {
	FullName    string   `json:"full_name"`
	Description string   `json:"description"`
	Language    string   `json:"language"`
	Topics      []string `json:"topics"`
	Stars       int      `json:"stargazers_count"`
	Forks       int      `json:"forks_count"`
	PushedAt    string   `json:"pushed_at"`
	Owner       struct {
		Login     string `json:"login"`
		AvatarURL string `json:"avatar_url"`
	} `json:"owner"`
}

func (f *Fetcher) githubRepo(ctx context.Context, t Target) (model.LinkPreview, error) {
	var repo githubRepo
	status, err := f.getJSON(ctx, f.GitHubAPI+"/repos/"+url.PathEscape(t.Owner)+"/"+url.PathEscape(t.Repo), map[string]string{
		"Accept":               "application/vnd.github+json",
		"X-GitHub-Api-Version": "2022-11-28",
	}, &repo)
	switch {
	case status == http.StatusNotFound:
		return model.LinkPreview{}, ErrNotFound
	case err != nil || repo.FullName == "":
		// Unauthenticated calls are limited to 60 an hour per address: the page's
		// own OpenGraph tags still give the title, description and image.
		if p, ogErr := f.openGraph(ctx, t.URL); ogErr == nil {
			return p, nil
		}
		if err == nil {
			err = errors.New("GitHub 返回了无法识别的仓库信息")
		}
		return model.LinkPreview{}, err
	}

	p := model.LinkPreview{
		Title:        repo.FullName,
		Description:  strings.TrimSpace(repo.Description),
		AuthorName:   repo.Owner.Login,
		AuthorHandle: repo.Owner.Login,
		AvatarURL:    sizedGitHubAvatar(repo.Owner.AvatarURL),
		ImageURL:     f.GitHubImage + "/" + repo.FullName,
		Language:     repo.Language,
		Topics:       repo.Topics,
		Stars:        repo.Stars,
		Forks:        repo.Forks,
		PublishedAt:  repo.PushedAt,
	}
	if len(p.Topics) > 6 {
		p.Topics = p.Topics[:6]
	}
	return p, nil
}

func sizedGitHubAvatar(raw string) string {
	u, err := url.Parse(raw)
	if err != nil || raw == "" {
		return raw
	}
	q := u.Query()
	q.Set("s", "96")
	u.RawQuery = q.Encode()
	return u.String()
}

// ---- X ----

type syndicationMedia struct {
	MediaURL string `json:"media_url_https"`
	Type     string `json:"type"` // photo | video | animated_gif
	URL      string `json:"url"`  // the t.co link inside the text
}

type syndicationTweet struct {
	Typename  string `json:"__typename"`
	Text      string `json:"text"`
	CreatedAt string `json:"created_at"`
	Likes     int    `json:"favorite_count"`
	Replies   int    `json:"conversation_count"`
	User      struct {
		Name       string `json:"name"`
		ScreenName string `json:"screen_name"`
		Avatar     string `json:"profile_image_url_https"`
	} `json:"user"`
	Entities struct {
		URLs []struct {
			URL      string `json:"url"`
			Expanded string `json:"expanded_url"`
		} `json:"urls"`
	} `json:"entities"`
	MediaDetails []syndicationMedia `json:"mediaDetails"`
	Card         struct {
		BindingValues map[string]struct {
			ImageValue struct {
				URL string `json:"url"`
			} `json:"image_value"`
		} `json:"binding_values"`
	} `json:"card"`
	QuotedTweet *syndicationTweet `json:"quoted_tweet"`
}

// tweet reads a post from X's embed endpoint, the one its own embedded posts
// use. FxTwitter and then oEmbed (text only) answer when it does not.
func (f *Fetcher) tweet(ctx context.Context, t Target) (model.LinkPreview, error) {
	p, err := f.tweetFromSyndication(ctx, t)
	if err == nil {
		return p, nil
	}
	if p, fxErr := f.tweetFromFxTwitter(ctx, t); fxErr == nil {
		return p, nil
	}
	if p, oErr := f.tweetFromOEmbed(ctx, t); oErr == nil {
		return p, nil
	}
	return model.LinkPreview{}, err
}

func (f *Fetcher) tweetFromSyndication(ctx context.Context, t Target) (model.LinkPreview, error) {
	var tw syndicationTweet
	// The endpoint wants a token but accepts any non-empty one.
	status, err := f.getJSON(ctx, f.Syndication+"/tweet-result?id="+t.TweetID+"&token=a&lang=zh-cn", nil, &tw)
	if status == http.StatusNotFound {
		return model.LinkPreview{}, ErrNotFound
	}
	if err != nil {
		return model.LinkPreview{}, err
	}
	// A hidden post answers {} or a tombstone.
	if tw.User.ScreenName == "" || (tw.Typename != "" && tw.Typename != "Tweet") {
		return model.LinkPreview{}, ErrNotFound
	}

	p := model.LinkPreview{
		AuthorName:   tw.User.Name,
		AuthorHandle: tw.User.ScreenName,
		AvatarURL:    largerTwitterAvatar(tw.User.Avatar),
		Description:  tw.displayText(),
		Likes:        tw.Likes,
		Replies:      tw.Replies,
		PublishedAt:  tw.CreatedAt,
	}
	p.ImageURL, p.HasVideo = tw.image()
	if q := tw.QuotedTweet; q != nil && q.User.ScreenName != "" {
		p.Description = strings.TrimSpace(p.Description + "\n\n引用 @" + q.User.ScreenName + "：" + q.displayText())
		if p.ImageURL == "" {
			p.ImageURL, p.HasVideo = q.image()
		}
	}
	return p, nil
}

// displayText is the post's text as a reader sees it: media links removed and
// shortened links expanded.
func (tw *syndicationTweet) displayText() string {
	text := tw.Text
	for _, m := range tw.MediaDetails {
		if m.URL != "" {
			text = strings.ReplaceAll(text, m.URL, "")
		}
	}
	for _, u := range tw.Entities.URLs {
		if u.URL != "" && u.Expanded != "" {
			text = strings.ReplaceAll(text, u.URL, u.Expanded)
		}
	}
	return strings.TrimSpace(html.UnescapeString(text))
}

func (tw *syndicationTweet) image() (imageURL string, video bool) {
	if len(tw.MediaDetails) > 0 && tw.MediaDetails[0].MediaURL != "" {
		m := tw.MediaDetails[0]
		return smallTwitterMedia(m.MediaURL), m.Type == "video" || m.Type == "animated_gif"
	}
	for _, key := range []string{"photo_image_full_size_large", "summary_photo_image_large", "thumbnail_image_large", "player_image_large"} {
		if v, ok := tw.Card.BindingValues[key]; ok && v.ImageValue.URL != "" {
			return v.ImageValue.URL, false
		}
	}
	return "", false
}

// smallTwitterMedia asks for the 680px rendition of a photo, enough for a card.
func smallTwitterMedia(raw string) string {
	u, err := url.Parse(raw)
	if err != nil || u.Host != "pbs.twimg.com" || !strings.HasPrefix(u.Path, "/media/") || u.RawQuery != "" {
		return raw
	}
	return raw + "?name=small"
}

func largerTwitterAvatar(raw string) string {
	return strings.Replace(raw, "_normal.", "_bigger.", 1)
}

type fxTweet struct {
	Text      string `json:"text"`
	Likes     int    `json:"likes"`
	Replies   int    `json:"replies"`
	CreatedAt int64  `json:"created_timestamp"`
	Author    struct {
		Name       string `json:"name"`
		ScreenName string `json:"screen_name"`
		Avatar     string `json:"avatar_url"`
	} `json:"author"`
	Media struct {
		Photos []struct {
			URL string `json:"url"`
		} `json:"photos"`
		Videos []struct {
			Thumbnail string `json:"thumbnail_url"`
		} `json:"videos"`
	} `json:"media"`
}

func (f *Fetcher) tweetFromFxTwitter(ctx context.Context, t Target) (model.LinkPreview, error) {
	handle := t.Handle
	if handle == "" {
		handle = "i"
	}
	var res struct {
		Code  int      `json:"code"`
		Tweet *fxTweet `json:"tweet"`
	}
	if _, err := f.getJSON(ctx, f.FxTwitter+"/"+url.PathEscape(handle)+"/status/"+t.TweetID, nil, &res); err != nil {
		return model.LinkPreview{}, err
	}
	if res.Tweet == nil || res.Tweet.Author.ScreenName == "" {
		return model.LinkPreview{}, ErrNotFound
	}
	tw := res.Tweet
	p := model.LinkPreview{
		AuthorName:   tw.Author.Name,
		AuthorHandle: tw.Author.ScreenName,
		AvatarURL:    tw.Author.Avatar,
		Description:  strings.TrimSpace(tw.Text),
		Likes:        tw.Likes,
		Replies:      tw.Replies,
	}
	if tw.CreatedAt > 0 {
		p.PublishedAt = time.Unix(tw.CreatedAt, 0).UTC().Format(time.RFC3339)
	}
	switch {
	case len(tw.Media.Photos) > 0:
		p.ImageURL = smallTwitterMedia(tw.Media.Photos[0].URL)
	case len(tw.Media.Videos) > 0:
		p.ImageURL, p.HasVideo = tw.Media.Videos[0].Thumbnail, true
	}
	return p, nil
}

var (
	oembedParagraph = regexp.MustCompile(`(?s)<p[^>]*>(.*?)</p>`)
	htmlTag         = regexp.MustCompile(`<[^>]+>`)
	htmlBreak       = regexp.MustCompile(`(?i)<br\s*/?>`)
)

func (f *Fetcher) tweetFromOEmbed(ctx context.Context, t Target) (model.LinkPreview, error) {
	var res struct {
		AuthorName string `json:"author_name"`
		AuthorURL  string `json:"author_url"`
		HTML       string `json:"html"`
	}
	endpoint := f.OEmbed + "?omit_script=1&dnt=1&url=" + url.QueryEscape(t.URL)
	if _, err := f.getJSON(ctx, endpoint, nil, &res); err != nil {
		return model.LinkPreview{}, err
	}
	m := oembedParagraph.FindStringSubmatch(res.HTML)
	if m == nil {
		return model.LinkPreview{}, ErrNotFound
	}
	text := htmlTag.ReplaceAllString(htmlBreak.ReplaceAllString(m[1], "\n"), "")
	p := model.LinkPreview{
		AuthorName:  res.AuthorName,
		Description: strings.TrimSpace(html.UnescapeString(text)),
	}
	if u, err := url.Parse(res.AuthorURL); err == nil {
		p.AuthorHandle = strings.Trim(u.Path, "/")
	}
	return p, nil
}

// ---- HTTP ----

func (f *Fetcher) get(ctx context.Context, rawURL string, headers map[string]string) (*http.Response, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, rawURL, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", browserUA)
	req.Header.Set("Accept-Language", "zh-CN,zh;q=0.9,en;q=0.8")
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	res, err := f.Client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("网络请求失败：%w", err)
	}
	return res, nil
}

// getJSON decodes a 200 response into out. status is 0 when no response came.
func (f *Fetcher) getJSON(ctx context.Context, rawURL string, headers map[string]string, out any) (status int, err error) {
	res, err := f.get(ctx, rawURL, headers)
	if err != nil {
		return 0, err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return res.StatusCode, fmt.Errorf("%s 返回 HTTP %d", res.Request.URL.Host, res.StatusCode)
	}
	if err := json.NewDecoder(io.LimitReader(res.Body, maxJSONBody)).Decode(out); err != nil {
		return res.StatusCode, fmt.Errorf("%s 的响应无法解析：%w", res.Request.URL.Host, err)
	}
	return res.StatusCode, nil
}
