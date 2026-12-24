package cli

import (
	"errors"
	"fmt"
	"os"
	"strings"

	"schednautix/internal/model"
	"schednautix/internal/workspace"
)

func (r *runner) findEssay(idOrTitle string) (model.Essay, error) {
	snap, err := r.client.Snapshot()
	if err != nil {
		return model.Essay{}, err
	}
	return workspace.FindEssay(snap.Essays, idOrTitle)
}

// essayText takes the text from --file, else from the positional arguments.
func essayText(file string, args []string) (string, error) {
	if file == "" {
		return strings.Join(args, " "), nil
	}
	raw, err := os.ReadFile(file)
	return string(raw), err
}

func (r *runner) cmdEssay(args []string) error {
	if len(args) == 0 {
		args = []string{"list"}
	}
	sub, rest := args[0], args[1:]
	switch sub {
	case "list", "ls":
		fs := newFlagSet("essay list")
		tag := fs.String("tag", "", "标签筛选")
		query := fs.String("query", "", "关键词")
		if err := parseFlags(fs, rest, nil); err != nil {
			return err
		}
		snap, err := r.client.Snapshot()
		if err != nil {
			return err
		}
		list := workspace.FilterEssays(snap.Essays, *tag, *query)
		r.out(list, func() {
			for _, e := range list {
				fmt.Fprintf(r.env.Stdout, "%s  [%d 字, %d 条素材]  (%s)\n",
					workspace.EssayTitle(e), workspace.CountWords(e.Content), len(e.Materials), e.ID)
			}
		})
		return nil

	case "get", "show":
		if len(rest) < 1 {
			return errors.New("用法: schednautix essay get <id|标题>")
		}
		e, err := r.findEssay(strings.Join(rest, " "))
		if err != nil {
			return err
		}
		r.out(e, func() {
			fmt.Fprint(r.env.Stdout, workspace.EssayMarkdown(e))
			for i, m := range e.Materials {
				if i == 0 {
					fmt.Fprintln(r.env.Stdout, "\n── 素材 ──")
				}
				mark := " "
				if m.Used {
					mark = "x"
				}
				fmt.Fprintf(r.env.Stdout, "[%s] %s  (%s)\n", mark, m.Content, m.ID)
			}
		})
		return nil

	case "add", "create":
		fs := newFlagSet("essay add")
		title := fs.String("title", "", "标题")
		file := fs.String("file", "", "从本地文件读取正文")
		var tags multiString
		fs.Var(&tags, "tag", "标签（可重复）")
		if err := parseFlags(fs, rest, nil); err != nil {
			return err
		}
		content, err := essayText(*file, fs.Args())
		if err != nil {
			return err
		}
		if strings.TrimSpace(*title+content) == "" {
			return errors.New("用法: schednautix essay add --title <标题> [正文] 或 --file <文件路径>")
		}
		e, err := r.client.CreateEssay(model.CreateEssayInput{Title: *title, Content: content, Tags: tags})
		if err != nil {
			return err
		}
		r.out(e, func() { fmt.Fprintf(r.env.Stdout, "已新建随笔: %s (%s)\n", workspace.EssayTitle(e), e.ID) })
		return nil

	case "update":
		fs := newFlagSet("essay update")
		title := fs.String("title", "", "新标题")
		file := fs.String("file", "", "用本地文件内容替换正文")
		var tags multiString
		fs.Var(&tags, "tag", "替换标签（可重复）")
		if err := parseFlags(fs, rest, nil); err != nil {
			return err
		}
		if fs.NArg() < 1 || (*title == "" && *file == "" && len(tags) == 0) {
			return errors.New("用法: schednautix essay update <id> [--title 标题] [--file 正文文件] [--tag 标签]")
		}
		e, err := r.findEssay(strings.Join(fs.Args(), " "))
		if err != nil {
			return err
		}
		in := model.UpdateEssayInput{ID: e.ID, Title: e.Title, Content: e.Content, Tags: e.Tags, BaseRevision: e.Revision}
		if *title != "" {
			in.Title = *title
		}
		if *file != "" {
			if in.Content, err = essayText(*file, nil); err != nil {
				return err
			}
		}
		if len(tags) > 0 {
			in.Tags = tags
		}
		if e, err = r.client.UpdateEssay(in); err != nil {
			return err
		}
		r.out(e, func() { fmt.Fprintf(r.env.Stdout, "已更新随笔: %s (%s)\n", workspace.EssayTitle(e), e.ID) })
		return nil

	case "add-material":
		if len(rest) < 2 {
			return errors.New("用法: schednautix essay add-material <id|标题> <素材内容>")
		}
		e, err := r.findEssay(rest[0])
		if err != nil {
			return err
		}
		e, err = r.client.AddEssayMaterial(model.AddEssayMaterialInput{EssayID: e.ID, Content: strings.Join(rest[1:], " ")})
		if err != nil {
			return err
		}
		r.out(e, func() { fmt.Fprintf(r.env.Stdout, "已存为「%s」的素材\n", workspace.EssayTitle(e)) })
		return nil

	case "update-material":
		if len(rest) < 3 {
			return errors.New("用法: schednautix essay update-material <id|标题> <materialId> <新内容>")
		}
		e, err := r.findEssay(rest[0])
		if err != nil {
			return err
		}
		e, err = r.client.UpdateEssayMaterial(model.UpdateEssayMaterialInput{
			EssayID:    e.ID,
			MaterialID: rest[1],
			Content:    strings.Join(rest[2:], " "),
		})
		if err != nil {
			return err
		}
		r.out(e, func() { fmt.Fprintf(r.env.Stdout, "已更新「%s」的素材 (%s)\n", workspace.EssayTitle(e), rest[1]) })
		return nil

	case "pin":
		if len(rest) < 1 {
			return errors.New("用法: schednautix essay pin <id>")
		}
		e, err := r.client.TogglePinEssay(rest[0])
		if err != nil {
			return err
		}
		r.out(e, func() { fmt.Fprintf(r.env.Stdout, "随笔置顶状态: %v (%s)\n", e.Pinned, e.ID) })
		return nil

	case "delete", "rm":
		// By ID only: a title is too loose a handle for something irreversible.
		if len(rest) < 1 {
			return errors.New("用法: schednautix essay delete <id>")
		}
		if err := r.client.DeleteEssay(rest[0]); err != nil {
			return err
		}
		r.out(map[string]any{"deleted": true, "id": rest[0]}, func() {
			fmt.Fprintf(r.env.Stdout, "已删除随笔 %s\n", rest[0])
		})
		return nil

	default:
		return fmt.Errorf("未知 essay 子命令 %q（支持: list, get, add, update, add-material, update-material, pin, delete）", sub)
	}
}
