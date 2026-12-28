// File-based guides/blog. Articles live as Markdown files in content/blog with
// a small YAML-like frontmatter block. Keeping them in the repo (instead of a
// database) means they are statically rendered, versioned with the code, and
// need no admin CMS to publish a new guide.
import fs from 'node:fs';
import path from 'node:path';
import type { FaqItem } from './seo';

export interface BlogPostMeta {
  slug: string;
  title: string;
  metaTitle: string;
  metaDescription: string;
  primaryKeyword: string;
  secondaryKeywords: string[];
  category: string;
  order: number;
  datePublished: string;
  dateModified: string;
  image: string;
  imageAlt: string;
  readingMinutes: number;
  wordCount: number;
}

export interface BlogPost extends BlogPostMeta {
  content: string;
  faqs: FaqItem[];
}

const BLOG_DIR = path.join(process.cwd(), 'content', 'blog');

function unquote(value: string): string {
  const v = value.trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
    return v
      .slice(1, -1)
      .replace(/\\"/g, '"')
      .replace(/\\'/g, "'")
      .replace(/\\\\/g, '\\');
  }
  return v;
}

function parseFrontmatter(raw: string): { data: Record<string, string | string[]>; body: string } {
  const normalized = raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  if (!normalized.startsWith('---\n')) return { data: {}, body: normalized };
  const end = normalized.indexOf('\n---', 4);
  if (end === -1) return { data: {}, body: normalized };

  const fmText = normalized.slice(4, end);
  let body = normalized.slice(end + 4);
  if (body.startsWith('\n')) body = body.slice(1);

  const data: Record<string, string | string[]> = {};
  for (const line of fmText.split('\n')) {
    const match = line.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
    if (!match) continue;
    const key = match[1];
    const value = match[2].trim();
    if (value.startsWith('[') && value.endsWith(']')) {
      data[key] = value
        .slice(1, -1)
        .split(',')
        .map((item) => unquote(item))
        .filter(Boolean);
    } else {
      data[key] = unquote(value);
    }
  }

  return { data, body: body.trim() };
}

function stripInline(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

// Reads the FAQ pairs from a "## Frequently asked questions" section where
// each question is a standalone bold line followed by an answer paragraph.
function extractFaqs(body: string): FaqItem[] {
  const faqs: FaqItem[] = [];
  const lines = body.replace(/\r\n/g, '\n').split('\n');
  let inFaq = false;

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (/^##\s+/.test(trimmed)) {
      inFaq = /frequently asked questions/i.test(trimmed);
      continue;
    }
    if (!inFaq) continue;

    const questionMatch = trimmed.match(/^\*\*([^*]+)\*\*$/);
    if (!questionMatch || !/\?\s*$/.test(questionMatch[1])) continue;

    const answers: string[] = [];
    let j = i + 1;
    while (j < lines.length) {
      const next = lines[j].trim();
      if (!next) {
        if (answers.length) break;
        j++;
        continue;
      }
      if (/^(#{1,3}\s|[-*]\s|\d+\.\s|\||>)/.test(next) || /^---+$/.test(next)) break;
      answers.push(next);
      j++;
    }

    if (answers.length) {
      faqs.push({
        question: stripInline(questionMatch[1]),
        answer: stripInline(answers.join(' '))
      });
      i = j - 1;
    }
  }

  return faqs;
}

function str(value: string | string[] | undefined, fallback = ''): string {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

function strArray(value: string | string[] | undefined): string[] {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string' && value.trim()) return [value.trim()];
  return [];
}

function parsePost(fileName: string, raw: string): BlogPost {
  const { data, body } = parseFrontmatter(raw);
  const fallbackSlug = fileName.replace(/\.md$/i, '');
  const slug = str(data.slug, fallbackSlug);
  const title = str(data.title, slug);
  const wordCount = body.split(/\s+/).filter(Boolean).length;
  const datePublished = str(data.datePublished, '2026-12-28');
  const orderRaw = Number(str(data.order, '99'));

  return {
    slug,
    title,
    metaTitle: str(data.metaTitle, title),
    metaDescription: str(data.metaDescription, ''),
    primaryKeyword: str(data.primaryKeyword, ''),
    secondaryKeywords: strArray(data.secondaryKeywords),
    category: str(data.category, 'Guide'),
    order: Number.isFinite(orderRaw) ? orderRaw : 99,
    datePublished,
    dateModified: str(data.dateModified, datePublished),
    image: str(data.image, '/opengraph-image'),
    imageAlt: str(data.imageAlt, title),
    readingMinutes: Math.max(1, Math.round(wordCount / 200)),
    wordCount,
    content: body,
    faqs: extractFaqs(body)
  };
}

export function getAllPosts(): BlogPost[] {
  try {
    const files = fs
      .readdirSync(BLOG_DIR)
      .filter((file) => file.toLowerCase().endsWith('.md'));
    return files
      .map((file) => parsePost(file, fs.readFileSync(path.join(BLOG_DIR, file), 'utf8')))
      .sort((a, b) => {
        if (a.datePublished !== b.datePublished) return a.datePublished < b.datePublished ? 1 : -1;
        return a.order - b.order;
      });
  } catch {
    return [];
  }
}

export function getPostBySlug(slug: string): BlogPost | undefined {
  return getAllPosts().find((post) => post.slug === slug);
}

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

/** Deterministic date formatting (no locale/timezone drift between server and build). */
export function formatBlogDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!match) return iso;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return `${day} ${MONTHS[month - 1] ?? ''} ${year}`;
}
