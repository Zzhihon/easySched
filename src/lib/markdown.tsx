import { Fragment, type ReactNode } from "react";

/**
 * A small Markdown reader for essays: headings, lists, checklists, quotes, code,
 * rules and inline styles. It builds React elements, never HTML strings, and
 * keeps single line breaks, which is how people write notes.
 */

interface MarkdownProps {
  text: string;
  onOpenLink: (url: string) => void;
  /** Called with the source line of a checklist item when it is ticked. */
  onToggleCheck: (line: number) => void;
}

const FENCE = /^\s*```/;
const HEADING = /^(#{1,6})\s+(.*)$/;
const RULE = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;
const QUOTE = /^\s*>\s?(.*)$/;
const ITEM = /^(\s*)(?:[-*+]|(\d+)[.)])\s+(.*)$/;
const CHECK = /^\[([ xX])\]\s+(.*)$/;
const INLINE =
  /(`[^`]+`)|\*\*(.+?)\*\*|~~(.+?)~~|\*([^*\s](?:[^*]*[^*\s])?)\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>()（），。；！？、]+)/g;

function inline(text: string, onOpenLink: (url: string) => void): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    last = m.index + m[0].length;
    const [, code, bold, strike, italic, label, href, bare] = m;
    const key = m.index;
    const url = href ?? bare;
    if (code) out.push(<code key={key}>{code.slice(1, -1)}</code>);
    else if (bold) out.push(<strong key={key}>{inline(bold, onOpenLink)}</strong>);
    else if (strike) out.push(<del key={key}>{inline(strike, onOpenLink)}</del>);
    else if (italic) out.push(<em key={key}>{inline(italic, onOpenLink)}</em>);
    else if (url) {
      out.push(
        <a
          key={key}
          href={url}
          onClick={(e) => {
            e.preventDefault();
            onOpenLink(url);
          }}
        >
          {label ?? url}
        </a>,
      );
    }
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** Flips `- [ ]` and `- [x]` on one source line. */
export function toggleCheckLine(text: string, line: number): string {
  const lines = text.split("\n");
  lines[line] = (lines[line] ?? "").replace(/\[([ xX])\]/, (_, mark: string) =>
    mark === " " ? "[x]" : "[ ]",
  );
  return lines.join("\n");
}

export function Markdown({ text, onOpenLink, onToggleCheck }: MarkdownProps) {
  const lines = text.split("\n");
  const at = (n: number) => lines[n] ?? "";
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const start = i;
    const line = at(i);

    if (!line.trim()) {
      i++;
      continue;
    }

    if (FENCE.test(line)) {
      i++;
      while (i < lines.length && !FENCE.test(at(i))) i++;
      blocks.push(
        <pre key={start}>
          <code>{lines.slice(start + 1, i).join("\n")}</code>
        </pre>,
      );
      i++;
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading) {
      const level = Math.min(heading[1]!.length, 4) as 1 | 2 | 3 | 4;
      const Tag = `h${level}` as const;
      blocks.push(<Tag key={start}>{inline(heading[2]!, onOpenLink)}</Tag>);
      i++;
      continue;
    }

    if (RULE.test(line)) {
      blocks.push(<hr key={start} />);
      i++;
      continue;
    }

    if (QUOTE.test(line)) {
      const quoted: string[] = [];
      for (let q = QUOTE.exec(at(i)); q && i < lines.length; q = QUOTE.exec(at(i))) {
        quoted.push(q[1]!);
        i++;
      }
      blocks.push(
        <blockquote key={start}>{inline(quoted.join("\n"), onOpenLink)}</blockquote>,
      );
      continue;
    }

    if (ITEM.test(line)) {
      // Nesting is shown by indentation alone; numbers are kept as written.
      const items: ReactNode[] = [];
      for (let it = ITEM.exec(at(i)); it && i < lines.length; it = ITEM.exec(at(i))) {
        const [, indent, number, body] = it;
        const check = CHECK.exec(body!);
        const checked = check !== null && check[1] !== " ";
        const itemLine = i;
        items.push(
          <li
            key={i}
            data-checked={checked || undefined}
            style={{
              marginLeft: `${Math.floor(indent!.replace(/\t/g, "  ").length / 2) * 1.4}em`,
            }}
          >
            {check ? (
              <input
                type="checkbox"
                checked={checked}
                onChange={() => onToggleCheck(itemLine)}
                aria-label={check[2]}
              />
            ) : (
              <span className="essay-marker" aria-hidden>
                {number ? `${number}.` : "•"}
              </span>
            )}
            <span>{inline(check ? check[2]! : body!, onOpenLink)}</span>
          </li>,
        );
        i++;
      }
      blocks.push(<ul key={start}>{items}</ul>);
      continue;
    }

    while (
      i < lines.length &&
      at(i).trim() &&
      (i === start ||
        ![FENCE, HEADING, RULE, QUOTE, ITEM].some((re) => re.test(at(i))))
    ) {
      i++;
    }
    blocks.push(
      <p key={start}>
        {lines.slice(start, i).map((l, n) => (
          <Fragment key={n}>
            {n > 0 && <br />}
            {inline(l, onOpenLink)}
          </Fragment>
        ))}
      </p>,
    );
  }

  return <div className="essay-prose">{blocks}</div>;
}
