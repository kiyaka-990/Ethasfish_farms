// Minimal, dependency-free Markdown renderer for the guides in content/blog.
// Supports the subset used by our articles: h2/h3 headings, paragraphs, bold,
// italic, links, inline code, ordered/unordered lists, pipe tables, blockquotes
// and horizontal rules. The H1 is rendered by the page hero, so it is skipped.
import type { ReactNode } from 'react';

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

function normalizeHref(raw: string): { href: string; external: boolean } {
  if (/^https?:\/\/(www\.)?ethasfishfarms\.com(\/|$|\?|#)/i.test(raw)) {
    try {
      const url = new URL(raw);
      return { href: `${url.pathname}${url.search}${url.hash}`, external: false };
    } catch {
      return { href: raw, external: false };
    }
  }
  return { href: raw, external: /^https?:\/\//i.test(raw) };
}

function renderInline(text: string, keyPrefix = 'i'): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /(\*\*([^*]+)\*\*)|(\[([^\]]+)\]\(([^)\s]+)\))|(`([^`]+)`)|(\*([^*]+)\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let index = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) nodes.push(text.slice(lastIndex, match.index));
    const key = `${keyPrefix}-${index++}`;

    if (match[2] !== undefined) {
      nodes.push(<strong key={key}>{renderInline(match[2], key)}</strong>);
    } else if (match[4] !== undefined) {
      const { href, external } = normalizeHref(match[5]);
      nodes.push(
        <a
          key={key}
          href={href}
          {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
        >
          {renderInline(match[4], key)}
        </a>
      );
    } else if (match[7] !== undefined) {
      nodes.push(<code key={key}>{match[7]}</code>);
    } else if (match[9] !== undefined) {
      nodes.push(<em key={key}>{renderInline(match[9], key)}</em>);
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) nodes.push(text.slice(lastIndex));
  return nodes;
}

function isTableSeparator(line: string): boolean {
  return /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line);
}

function splitTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

const BLOCK_START = /^(#{1,3}\s|[-*]\s|\d+\.\s|\||>)/;
const FAQ_QUESTION = /^\*\*([^*]+\?)\*\*$/;

export default function Markdown({ content }: { content: string }) {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;
  let key = 0;

  while (i < lines.length) {
    const trimmed = lines[i].trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // H1 is rendered by the page hero; skip it in the body.
    if (/^#\s+/.test(trimmed)) {
      i++;
      continue;
    }

    if (/^---+$/.test(trimmed) || /^\*\*\*+$/.test(trimmed)) {
      blocks.push(<hr key={key++} />);
      i++;
      continue;
    }

    const h2 = trimmed.match(/^##\s+(.+)$/);
    if (h2) {
      const text = h2[1].trim();
      blocks.push(
        <h2 key={key++} id={slugify(text)}>
          {renderInline(text, `h2-${key}`)}
        </h2>
      );
      i++;
      continue;
    }

    const h3 = trimmed.match(/^###\s+(.+)$/);
    if (h3) {
      const text = h3[1].trim();
      blocks.push(
        <h3 key={key++} id={slugify(text)}>
          {renderInline(text, `h3-${key}`)}
        </h3>
      );
      i++;
      continue;
    }

    if (trimmed.startsWith('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const header = splitTableRow(trimmed);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(splitTableRow(lines[i]));
        i++;
      }
      blocks.push(
        <div key={key++} className="blog-table-wrap">
          <table>
            <thead>
              <tr>
                {header.map((cell, ci) => (
                  <th key={ci}>{renderInline(cell, `th-${key}-${ci}`)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, ri) => (
                <tr key={ri}>
                  {row.map((cell, ci) => (
                    <td key={ci}>{renderInline(cell, `td-${key}-${ri}-${ci}`)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*]\s+/, '').trim());
        i++;
      }
      blocks.push(
        <ul key={key++}>
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item, `ul-${key}-${idx}`)}</li>
          ))}
        </ul>
      );
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, '').trim());
        i++;
      }
      blocks.push(
        <ol key={key++}>
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item, `ol-${key}-${idx}`)}</li>
          ))}
        </ol>
      );
      continue;
    }

    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push(
        <blockquote key={key++}>{renderInline(quoteLines.join(' '), `bq-${key}`)}</blockquote>
      );
      continue;
    }

    // FAQ style: a standalone bold question line followed by the answer.
    const faqMatch = trimmed.match(FAQ_QUESTION);
    if (faqMatch) {
      const answerLines: string[] = [];
      let j = i + 1;
      while (j < lines.length) {
        const next = lines[j].trim();
        if (!next || BLOCK_START.test(next) || FAQ_QUESTION.test(next)) break;
        answerLines.push(next);
        j++;
      }
      if (answerLines.length) {
        blocks.push(
          <div key={key++} className="blog-faq">
            <p className="blog-faq-q">{renderInline(faqMatch[1], `fq-${key}`)}</p>
            <p>{renderInline(answerLines.join(' '), `fa-${key}`)}</p>
          </div>
        );
        i = j;
        continue;
      }
    }

    // Paragraph: collect continuation lines until a blank line or new block.
    const paragraphLines: string[] = [trimmed];
    i++;
    while (i < lines.length) {
      const next = lines[i].trim();
      if (!next) break;
      if (/^---+$/.test(next) || BLOCK_START.test(next) || FAQ_QUESTION.test(next)) break;
      paragraphLines.push(next);
      i++;
    }
    blocks.push(<p key={key++}>{renderInline(paragraphLines.join(' '), `p-${key}`)}</p>);
  }

  return <div className="blog-prose">{blocks}</div>;
}
