package main

import (
	_ "embed"
	"errors"
	"log"
	"os"
	"path/filepath"

	"github.com/egoist/mygo"

	"schednautix/internal/cli"
	"schednautix/internal/ipc"
	"schednautix/internal/model"
	"schednautix/internal/workspace"
)

//go:embed skills/schednautix/SKILL.md
var embeddedSkillMD string

func resolveUserDataDir() (string, error) {
	if !mygo.App.IsPackaged() {
		if cfg, err := os.UserConfigDir(); err == nil && cfg != "" {
			return filepath.Join(cfg, "SchedNautix"), nil
		}
	}
	return mygo.App.Path(mygo.PathUserData)
}

func (a *AppService) startIPC(dataDir string) error {
	a.mu.RLock()
	st := a.store
	insp := a.inspirations
	a.mu.RUnlock()
	if st == nil || insp == nil {
		return errors.New("数据存储尚未就绪")
	}

	wsSvc := &workspace.Service{
		Store: st,
		Media: insp.media,
		Hooks: workspace.Hooks{
			OnPendingInspiration: func(id string) {
				go func() {
					if _, err := insp.refresh(id); err != nil {
						log.Printf("ipc inspiration %s: preview: %v", id, err)
					}
				}()
			},
			OnOpenMainWindow: func(target model.FocusTarget) {
				a.showMainWindow(target)
			},
			OnShowQuickPanel: func() {
				a.showQuickPanel()
			},
		},
	}

	srv, err := ipc.Start(ipc.SocketPath(dataDir), mygo.App.Version(), wsSvc.Dispatch)
	if err != nil {
		return err
	}
	a.mu.Lock()
	a.ipcServer = srv
	a.mu.Unlock()
	return nil
}

func (a *AppService) stopIPC() {
	a.mu.Lock()
	srv := a.ipcServer
	a.ipcServer = nil
	a.mu.Unlock()
	if srv != nil {
		_ = srv.Close()
	}
}

func (a *AppService) integrationStatus() model.IntegrationStatus {
	dir, _ := resolveUserDataDir()
	a.mu.RLock()
	active := a.ipcServer != nil
	a.mu.RUnlock()
	return cli.InspectIntegration(cli.ResolveExecutable(), dir, active)
}

// GetIntegrationStatus reports CLI symlink, Agent Skill, IPC socket and MCP configuration state.
func (a *AppService) GetIntegrationStatus() model.IntegrationStatus {
	return a.integrationStatus()
}

// InstallCLI creates or updates ~/.local/bin/schednautix (and optionally ~/.local/bin/easysched).
func (a *AppService) InstallCLI(withAlias bool) (model.IntegrationStatus, error) {
	if _, _, err := cli.InstallCLI(cli.ResolveExecutable(), withAlias); err != nil {
		return a.integrationStatus(), err
	}
	return a.integrationStatus(), nil
}

// InstallSkill writes the built-in SKILL.md to ~/.agents/skills/schednautix/SKILL.md.
func (a *AppService) InstallSkill() (model.IntegrationStatus, error) {
	if _, err := cli.InstallSkill(embeddedSkillMD, ""); err != nil {
		return a.integrationStatus(), err
	}
	return a.integrationStatus(), nil
}

// CopyMCPConfig copies the standard mcpServers JSON snippet to the system clipboard.
func (a *AppService) CopyMCPConfig() (string, error) {
	status := a.integrationStatus()
	mygo.Clipboard.WriteText(status.MCPConfigJSON)
	return status.MCPConfigJSON, nil
}
