import type { ReactNode } from 'react';

/** Tiny, safe Markdown renderer: paragraphs, lists, headings, **bold**, `code`, ``` blocks and links. No raw HTML. */
function inline(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)\s]+\)|https?:\/\/[^\s)]+)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0];
    const k = `${key}-${i++}`;
    if (t.startsWith('**')) out.push(<strong key={k}>{t.slice(2, -2)}</strong>);
    else if (t.startsWith('`')) out.push(<code key={k}>{t.slice(1, -1)}</code>);
    else if (t.startsWith('[')) {
      const [, label, href] = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(t)!;
      out.push(
        <a key={k} href={href} target="_blank" rel="noreferrer">
          {label}
        </a>,
      );
    } else
      out.push(
        <a key={k} href={t} target="_blank" rel="noreferrer">
          {t.replace(/^https?:\/\//, '')}
        </a>,
      );
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function Markdown({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  const parts = text.split(/```[a-z]*\n?/);
  parts.forEach((part, pi) => {
    if (pi % 2 === 1) {
      blocks.push(<pre key={`pre-${pi}`}>{part.replace(/\n$/, '')}</pre>);
      return;
    }
    let list: string[] = [];
    const flush = (k: string) => {
      if (list.length) {
        blocks.push(
          <ul key={k}>
            {list.map((li, i) => (
              <li key={i}>{inline(li, `${k}-${i}`)}</li>
            ))}
          </ul>,
        );
        list = [];
      }
    };
    part.split('\n').forEach((line, li) => {
      const k = `${pi}-${li}`;
      const bullet = /^\s*(?:[-*]|\d+\.)\s+(.*)$/.exec(line);
      if (bullet) {
        list.push(bullet[1]);
        return;
      }
      flush(`ul-${k}`);
      const h = /^#{1,4}\s+(.*)$/.exec(line);
      if (h) blocks.push(<h4 key={k}>{inline(h[1], k)}</h4>);
      else if (line.trim()) blocks.push(<p key={k}>{inline(line, k)}</p>);
    });
    flush(`ul-end-${pi}`);
  });
  return <div className="md">{blocks}</div>;
}
