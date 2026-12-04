import fs from 'fs';
import path from 'path';

export interface DocPage {
  slug: string;
  filename: string;
  title: string;
  description: string;
  section: string;
  order: number;
  readingTime: string;
  content: string;
}

function resolveDocsDirectory(): string {
  const candidates = [
    path.resolve(process.cwd(), 'docs'),
    path.resolve(process.cwd(), '../../docs'),
    path.resolve(process.cwd(), '../docs'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) {
      return dir;
    }
  }
  return candidates[0];
}

function parseFrontmatter(raw: string): {
  meta: Record<string, string>;
  body: string;
} {
  const match = raw.match(/^---\s*\r?\n([\s\S]*?)\r?\n---\s*(?:\r?\n|$)/);
  if (!match) {
    return { meta: {}, body: raw.trim() };
  }

  const meta: Record<string, string> = {};
  const lines = (match[1] ?? '').split(/\r?\n/);
  for (const line of lines) {
    const colonIdx = line.indexOf(':');
    if (colonIdx <= 0) continue;
    const key = line.slice(0, colonIdx).trim();
    const value = line
      .slice(colonIdx + 1)
      .trim()
      .replace(/^["']|["']$/g, '');
    meta[key] = value;
  }

  return {
    meta,
    body: raw.slice(match[0].length).trim(),
  };
}

/**
 * Loads all MDX/Markdown documentation files from the repository `docs/` directory
 * sorted by frontmatter `order`.
 */
export function getAllDocs(): DocPage[] {
  const docsDir = resolveDocsDirectory();
  if (!fs.existsSync(docsDir)) {
    return [];
  }

  const files = fs
    .readdirSync(docsDir)
    .filter((f) => f.endsWith('.mdx') || f.endsWith('.md'))
    .sort();

  const pages: DocPage[] = files.map((filename, index) => {
    const raw = fs.readFileSync(path.join(docsDir, filename), 'utf-8');
    const { meta, body } = parseFrontmatter(raw);
    const slug = filename.replace(/\.(mdx|md)$/i, '');

    return {
      slug,
      filename,
      title: meta.title || slug,
      description: meta.description || '',
      section: meta.section || 'Documentation',
      order: meta.order ? Number(meta.order) || index + 1 : index + 1,
      readingTime: meta.readingTime || '3 min',
      content: body,
    };
  });

  return pages.sort((a, b) => a.order - b.order);
}

export function getDocBySlug(slug: string): DocPage | null {
  const all = getAllDocs();
  return all.find((d) => d.slug === slug) ?? null;
}

