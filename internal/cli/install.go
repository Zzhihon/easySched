package cli

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"schednautix/internal/ipc"
	"schednautix/internal/model"
)

const (
	CLIName   = "schednautix"
	AliasName = "easysched"
)

// DefaultBinDir returns ~/.local/bin (user-writable on macOS/Linux without sudo).
func DefaultBinDir() string {
	home, err := os.UserHomeDir()
	if err != nil || home == "" {
		return "/usr/local/bin"
	}
	return filepath.Join(home, ".local", "bin")
}

// DefaultSkillPath returns ~/.agents/skills/schednautix/SKILL.md.
func DefaultSkillPath() string {
	home, err := os.UserHomeDir()
	if err != nil || home == "" {
		return ""
	}
	return filepath.Join(home, ".agents", "skills", CLIName, "SKILL.md")
}

// MCPConfigJSON returns a ready-to-paste standard mcpServers JSON snippet.
func MCPConfigJSON(command string) string {
	cmd := strings.TrimSpace(command)
	if cmd == "" {
		cmd = CLIName
	}
	payload := map[string]any{
		"mcpServers": map[string]any{
			CLIName: map[string]any{
				"command": cmd,
				"args":    []string{"mcp"},
			},
		},
	}
	b, _ := json.MarshalIndent(payload, "", "  ")
	return string(b)
}

// ResolveExecutable resolves symlinks on the current binary so CLI symlinks point
// directly to the real app executable.
func ResolveExecutable() string {
	exe, err := os.Executable()
	if err != nil {
		return ""
	}
	if real, err := filepath.EvalSymlinks(exe); err == nil && real != "" {
		return real
	}
	return exe
}

// InspectIntegration reports current CLI symlink, Skill installation, IPC socket and MCP JSON state.
func InspectIntegration(execPath, dataDir string, ipcActive bool) model.IntegrationStatus {
	if execPath == "" {
		execPath = ResolveExecutable()
	}
	binDir := DefaultBinDir()
	cliPath := filepath.Join(binDir, CLIName)
	aliasPath := filepath.Join(binDir, AliasName)
	skillPath := DefaultSkillPath()

	cliInstalled, cliPointsHere := checkSymlinkTarget(cliPath, execPath)
	aliasInstalled, aliasPointsHere := checkSymlinkTarget(aliasPath, execPath)
	skillInstalled := fileExists(skillPath)

	mcpCmd := CLIName
	if !cliInstalled && execPath != "" {
		mcpCmd = execPath
	}

	return model.IntegrationStatus{
		ExecutablePath:  execPath,
		CLIPath:         cliPath,
		CLIInstalled:    cliInstalled,
		CLIPointsHere:   cliPointsHere,
		AliasPath:       aliasPath,
		AliasInstalled:  aliasInstalled,
		AliasPointsHere: aliasPointsHere,
		SkillPath:       skillPath,
		SkillInstalled:  skillInstalled,
		IPCSocketPath:   ipc.SocketPath(dataDir),
		IPCActive:       ipcActive,
		MCPConfigJSON:   MCPConfigJSON(mcpCmd),
	}
}

// InstallCLI creates or updates ~/.local/bin/schednautix (and optionally ~/.local/bin/easysched)
// pointing to execPath.
func InstallCLI(execPath string, withAlias bool) (cliPath string, aliasPath string, err error) {
	if strings.TrimSpace(execPath) == "" {
		execPath = ResolveExecutable()
	}
	if execPath == "" {
		return "", "", fmt.Errorf("无法定位当前 SchedNautix 可执行文件路径")
	}
	if real, rerr := filepath.EvalSymlinks(execPath); rerr == nil && real != "" {
		execPath = real
	}
	binDir := DefaultBinDir()
	if err := os.MkdirAll(binDir, 0o755); err != nil {
		return "", "", fmt.Errorf("创建目录 %s 失败: %w", binDir, err)
	}
	cliPath = filepath.Join(binDir, CLIName)
	if err := replaceSymlink(cliPath, execPath); err != nil {
		return "", "", err
	}
	if withAlias {
		aliasPath = filepath.Join(binDir, AliasName)
		if err := replaceSymlink(aliasPath, execPath); err != nil {
			return cliPath, "", err
		}
	}
	return cliPath, aliasPath, nil
}

// InstallSkill writes the embedded SKILL.md to targetPath (defaulting to ~/.agents/skills/schednautix/SKILL.md).
func InstallSkill(skillMD string, targetPath string) (string, error) {
	if strings.TrimSpace(skillMD) == "" {
		return "", fmt.Errorf("内置 Skill 文档为空")
	}
	dest := strings.TrimSpace(targetPath)
	if dest == "" {
		dest = DefaultSkillPath()
	}
	if dest == "" {
		return "", fmt.Errorf("无法解析 Skill 安装目录")
	}
	if err := os.MkdirAll(filepath.Dir(dest), 0o755); err != nil {
		return "", fmt.Errorf("创建 Skill 目录失败: %w", err)
	}
	tmp := dest + ".tmp"
	if err := os.WriteFile(tmp, []byte(skillMD), 0o644); err != nil {
		return "", fmt.Errorf("写入 Skill 文件失败: %w", err)
	}
	if err := os.Rename(tmp, dest); err != nil {
		_ = os.Remove(tmp)
		return "", fmt.Errorf("保存 Skill 文件失败: %w", err)
	}
	return dest, nil
}

func replaceSymlink(linkPath, target string) error {
	if info, err := os.Lstat(linkPath); err == nil {
		if info.Mode()&os.ModeSymlink == 0 && info.IsDir() {
			return fmt.Errorf("%s 是一个目录，无法覆盖为 CLI 软链", linkPath)
		}
		if err := os.Remove(linkPath); err != nil {
			return fmt.Errorf("移除旧文件 %s 失败: %w", linkPath, err)
		}
	}
	if err := os.Symlink(target, linkPath); err != nil {
		return fmt.Errorf("创建软链 %s -> %s 失败: %w", linkPath, target, err)
	}
	return nil
}

func checkSymlinkTarget(linkPath, execPath string) (exists bool, pointsHere bool) {
	if _, err := os.Lstat(linkPath); err != nil {
		return false, false
	}
	resolvedLink, err := filepath.EvalSymlinks(linkPath)
	if err != nil {
		return true, false
	}
	resolvedExe := execPath
	if r, err := filepath.EvalSymlinks(execPath); err == nil {
		resolvedExe = r
	}
	return true, resolvedLink == resolvedExe
}

func fileExists(path string) bool {
	if path == "" {
		return false
	}
	info, err := os.Stat(path)
	return err == nil && !info.IsDir()
}
