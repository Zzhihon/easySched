package main

import (
	"errors"

	"github.com/egoist/mygo"

	"schednautix/internal/model"
)

// CreatePrompt adds a new reusable prompt to the Prompt Library.
func (a *AppService) CreatePrompt(in model.CreatePromptInput) (model.Prompt, error) {
	st, err := a.requireStore()
	if err != nil {
		return model.Prompt{}, err
	}
	return st.CreatePrompt(in)
}

// UpdatePrompt edits an existing prompt.
func (a *AppService) UpdatePrompt(in model.UpdatePromptInput) (model.Prompt, error) {
	st, err := a.requireStore()
	if err != nil {
		return model.Prompt{}, err
	}
	return st.UpdatePrompt(in)
}

// DeletePrompt removes a prompt by ID.
func (a *AppService) DeletePrompt(id string) error {
	st, err := a.requireStore()
	if err != nil {
		return err
	}
	return st.DeletePrompt(id)
}

// TogglePinPrompt pins or unpins a prompt.
func (a *AppService) TogglePinPrompt(id string) (model.Prompt, error) {
	st, err := a.requireStore()
	if err != nil {
		return model.Prompt{}, err
	}
	return st.TogglePinPrompt(id)
}

// CopyPrompt copies renderedText (or the raw prompt content when empty) to the
// system clipboard and increments the prompt's usage counter.
func (a *AppService) CopyPrompt(id string, renderedText string) (model.Prompt, error) {
	st, err := a.requireStore()
	if err != nil {
		return model.Prompt{}, err
	}
	p, ok := st.Prompt(id)
	if !ok {
		return model.Prompt{}, errors.New("未找到对应 Prompt")
	}
	text := renderedText
	if text == "" {
		text = p.Content
	}
	mygo.Clipboard.WriteText(text)
	return st.RecordPromptUse(id)
}
