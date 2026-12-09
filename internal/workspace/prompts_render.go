package workspace

import (
	"regexp"
	"strings"
)

// PromptVar describes one {{name}} or {{name:default}} placeholder in a prompt body.
type PromptVar struct {
	Name         string `json:"name"`
	DefaultValue string `json:"defaultValue,omitempty"`
}

var promptVarPattern = regexp.MustCompile(`\{\{([^{}:]+?)(?::([^{}]*))?\}\}`)

// ExtractPromptVars returns unique {{var}} / {{var:default}} variables in appearance order.
func ExtractPromptVars(content string) []PromptVar {
	matches := promptVarPattern.FindAllStringSubmatch(content, -1)
	if len(matches) == 0 {
		return []PromptVar{}
	}
	seen := make(map[string]int, len(matches))
	out := make([]PromptVar, 0, len(matches))
	for _, m := range matches {
		name := strings.TrimSpace(m[1])
		if name == "" {
			continue
		}
		def := strings.TrimSpace(m[2])
		if idx, exists := seen[name]; exists {
			if out[idx].DefaultValue == "" && def != "" {
				out[idx].DefaultValue = def
			}
			continue
		}
		seen[name] = len(out)
		out = append(out, PromptVar{
			Name:         name,
			DefaultValue: def,
		})
	}
	return out
}

// RenderPrompt substitutes {{var}} placeholders with provided values (falling back to defaults
// declared on any occurrence of that variable, or leaving the placeholder intact if unset).
func RenderPrompt(content string, values map[string]string) string {
	defaults := make(map[string]string)
	for _, v := range ExtractPromptVars(content) {
		if v.DefaultValue != "" {
			defaults[v.Name] = v.DefaultValue
		}
	}
	return promptVarPattern.ReplaceAllStringFunc(content, func(full string) string {
		m := promptVarPattern.FindStringSubmatch(full)
		if len(m) < 2 {
			return full
		}
		name := strings.TrimSpace(m[1])
		if name == "" {
			return full
		}
		if values != nil {
			if v, ok := values[name]; ok && strings.TrimSpace(v) != "" {
				return v
			}
		}
		if len(m) >= 3 && strings.TrimSpace(m[2]) != "" {
			return strings.TrimSpace(m[2])
		}
		if def := defaults[name]; def != "" {
			return def
		}
		return full
	})
}
