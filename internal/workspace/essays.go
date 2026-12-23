package workspace

import (
	"fmt"
	"slices"
	"strings"
	"unicode"

	"schednautix/internal/model"
)

// EssayTitle is what an essay is called in lists: its title, else its first line of text.
func EssayTitle(e model.Essay) string {
	if t := strings.TrimSpace(e.Title); t != "" {
		return t
	}
	for line := range strings.Lines(e.Content) {
		if t := strings.TrimSpace(strings.TrimLeft(strings.TrimSpace(line), "#>- ")); t != "" {
			if r := []rune(t); len(r) > 30 {
				return string(r[:30]) + "…"
			}
			return t
		}
	}
	return "未命名随笔"
}

// EssayMarkdown is the essay as a standalone Markdown document.
func EssayMarkdown(e model.Essay) string {
	body := strings.TrimSpace(e.Content) + "\n"
	if t := strings.TrimSpace(e.Title); t != "" {
		return "# " + t + "\n\n" + body
	}
	return body
}

// CountWords counts each Chinese/Japanese/Korean character as one word and each
// run of other letters or digits as one word (same rule as countWords in src/lib/essays.ts).
func CountWords(text string) int {
	count, inWord := 0, false
	for _, r := range text {
		switch {
		case unicode.In(r, unicode.Han, unicode.Hiragana, unicode.Katakana, unicode.Hangul):
			count++
			inWord = false
		case unicode.IsLetter(r) || unicode.IsDigit(r):
			if !inWord {
				count++
			}
			inWord = true
		default:
			inWord = false
		}
	}
	return count
}

// SortedEssays lists pinned essays first, then the most recently edited.
func SortedEssays(essays []model.Essay) []model.Essay {
	out := slices.Clone(essays)
	slices.SortStableFunc(out, func(a, b model.Essay) int {
		if a.Pinned != b.Pinned {
			if a.Pinned {
				return -1
			}
			return 1
		}
		return strings.Compare(b.UpdatedAt, a.UpdatedAt)
	})
	return out
}

// FilterEssays keeps essays matching a tag and a keyword (in title, text or materials),
// in list order.
func FilterEssays(essays []model.Essay, tag, query string) []model.Essay {
	tag = strings.TrimLeft(strings.TrimSpace(tag), "#")
	query = strings.ToLower(strings.TrimSpace(query))
	out := []model.Essay{}
	for _, e := range SortedEssays(essays) {
		if tag != "" && !slices.ContainsFunc(e.Tags, func(t string) bool { return strings.EqualFold(t, tag) }) {
			continue
		}
		if query != "" {
			hay := e.Title + "\n" + e.Content + "\n" + strings.Join(e.Tags, " ")
			for _, m := range e.Materials {
				hay += "\n" + m.Content
			}
			if !strings.Contains(strings.ToLower(hay), query) {
				continue
			}
		}
		out = append(out, e)
	}
	return out
}

// FindEssay resolves an essay by ID, exact title, or a title fragment. A fragment
// must match one essay only, since callers go on to write to the result.
func FindEssay(essays []model.Essay, idOrTitle string) (model.Essay, error) {
	q := strings.TrimSpace(idOrTitle)
	if q == "" {
		return model.Essay{}, fmt.Errorf("请指定随笔 ID 或标题")
	}
	for _, e := range essays {
		if e.ID == q {
			return e, nil
		}
	}
	var exact, partial []model.Essay
	for _, e := range essays {
		title := EssayTitle(e)
		if strings.EqualFold(title, q) {
			exact = append(exact, e)
		} else if strings.Contains(strings.ToLower(title), strings.ToLower(q)) {
			partial = append(partial, e)
		}
	}
	matches := exact
	if len(matches) == 0 {
		matches = partial
	}
	switch len(matches) {
	case 0:
		return model.Essay{}, fmt.Errorf("未找到匹配的随笔: %q", q)
	case 1:
		return matches[0], nil
	}
	names := make([]string, len(matches))
	for i, e := range matches {
		names[i] = fmt.Sprintf("%s (%s)", EssayTitle(e), e.ID)
	}
	return model.Essay{}, fmt.Errorf("%q 匹配到多篇随笔，请改用 ID: %s", q, strings.Join(names, "、"))
}
