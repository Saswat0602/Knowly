export type GithubContentMode = 'docs' | 'code' | 'all';

export interface GithubTreeEntry {
  path: string;
  type: string;
  size?: number;
}

export interface GithubSyncPage {
  sourceUrl: string;
  title: string;
  markdown: string;
}

export const MAX_GITHUB_FILE_BYTES = 500 * 1024;

const IGNORED_DIRECTORY_SEGMENTS = [
  'node_modules/',
  '.git/',
  'dist/',
  'build/',
  'coverage/',
  '.venv/',
  'venv/',
  '__pycache__/',
  '.next/',
  '.turbo/',
  'target/',
  'vendor/',
];

const IGNORED_FILENAMES = new Set([
  'package-lock.json',
  'yarn.lock',
  'pnpm-lock.yaml',
  'poetry.lock',
  'cargo.lock',
  'composer.lock',
  'gemfile.lock',
  '.ds_store',
]);

const BINARY_OR_ASSET_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.ico',
  '.svg',
  '.webp',
  '.mp4',
  '.mp3',
  '.wav',
  '.zip',
  '.tar',
  '.gz',
  '.pdf',
  '.woff',
  '.woff2',
  '.ttf',
  '.eot',
  '.map',
  '.lock',
  '.pyc',
  '.so',
  '.dylib',
  '.dll',
  '.exe',
  '.wasm',
]);

const DOC_EXTENSIONS = new Set(['.md', '.mdx', '.txt']);

const CODE_EXTENSION_LANGUAGE: Record<string, string> = {
  '.ts': 'typescript',
  '.tsx': 'tsx',
  '.js': 'javascript',
  '.jsx': 'jsx',
  '.mjs': 'javascript',
  '.cjs': 'javascript',
  '.py': 'python',
  '.go': 'go',
  '.rs': 'rust',
  '.java': 'java',
  '.kt': 'kotlin',
  '.rb': 'ruby',
  '.php': 'php',
  '.cs': 'csharp',
  '.cpp': 'cpp',
  '.cc': 'cpp',
  '.c': 'c',
  '.h': 'c',
  '.sql': 'sql',
  '.prisma': 'prisma',
  '.yaml': 'yaml',
  '.yml': 'yaml',
  '.json': 'json',
  '.toml': 'toml',
  '.sh': 'bash',
  '.bash': 'bash',
  '.zsh': 'bash',
  '.css': 'css',
  '.scss': 'scss',
  '.html': 'html',
  '.graphql': 'graphql',
  '.gql': 'graphql',
};

function getExtension(filePath: string): string {
  const lower = filePath.toLowerCase();
  const base = lower.slice(lower.lastIndexOf('/') + 1);
  const dotIdx = base.lastIndexOf('.');
  return dotIdx >= 0 ? base.slice(dotIdx) : '';
}

function isIgnoredGithubPath(filePath: string): boolean {
  const normalized = filePath.replace(/^\/+/, '').toLowerCase();
  const basename = normalized.slice(normalized.lastIndexOf('/') + 1);

  if (IGNORED_FILENAMES.has(basename)) return true;
  if (normalized.endsWith('.min.js') || normalized.endsWith('.min.css')) return true;

  for (const dir of IGNORED_DIRECTORY_SEGMENTS) {
    if (normalized.startsWith(dir) || normalized.includes(`/${dir}`)) {
      return true;
    }
  }

  const ext = getExtension(normalized);
  return BINARY_OR_ASSET_EXTENSIONS.has(ext);
}

/**
 * Selects eligible documentation and/or source code blobs from a GitHub Git Tree
 * while filtering out binaries, lockfiles, vendored build directories, and >500KB files.
 */
export function filterGithubTreeCandidates(
  tree: GithubTreeEntry[],
  options: {
    contentMode?: GithubContentMode;
    includePaths?: string[];
    maxFiles?: number;
  },
): GithubTreeEntry[] {
  const mode: GithubContentMode = options.contentMode ?? 'docs';
  const defaultLimit = mode === 'docs' ? 20 : 60;
  const maxLimit = mode === 'docs' ? 25 : 100;
  const limit = Math.min(Math.max(1, options.maxFiles ?? defaultLimit), maxLimit);
  const prefixes = (options.includePaths ?? [])
    .map((p) => p.trim().replace(/^\/+/, '').toLowerCase())
    .filter(Boolean);

  return tree
    .filter((item) => {
      if (item.type !== 'blob') return false;
      if (item.size !== undefined && item.size > MAX_GITHUB_FILE_BYTES) return false;
      if (isIgnoredGithubPath(item.path)) return false;

      const lowerPath = item.path.replace(/^\/+/, '').toLowerCase();
      if (prefixes.length > 0 && !prefixes.some((prefix) => lowerPath.startsWith(prefix))) {
        return false;
      }

      const ext = getExtension(lowerPath);
      const isDoc = DOC_EXTENSIONS.has(ext);
      const isCode = Object.prototype.hasOwnProperty.call(CODE_EXTENSION_LANGUAGE, ext);

      if (mode === 'docs') return isDoc;
      if (mode === 'code') return isCode;
      return isDoc || isCode;
    })
    .slice(0, limit);
}

/**
 * Formats fetched GitHub content so source files retain explicit [File: repo/path | Language: lang]
 * contextual headers and fenced code blocks for code-aware chunking and hybrid search.
 */
export function formatGithubPageContent(repo: string, filePath: string, rawText: string): string {
  const ext = getExtension(filePath);
  if (DOC_EXTENSIONS.has(ext)) {
    return rawText;
  }

  const language = CODE_EXTENSION_LANGUAGE[ext] ?? (ext.slice(1) || 'text');
  return `[File: ${repo}/${filePath} | Language: ${language}]\n\n\`\`\`${language}\n${rawText}\n\`\`\``;
}

/**
 * Fetches GitHub documentation and/or source files for a repository connector.
 */
export async function fetchGithubRepositoryFiles(
  config: Record<string, unknown>,
): Promise<GithubSyncPage[]> {
  const repo = String(config.repo ?? '').trim();
  const branch = String(config.branch ?? 'main').trim() || 'main';
  const rawMode = String(config.contentMode ?? 'docs');
  const contentMode: GithubContentMode =
    rawMode === 'code' || rawMode === 'all' ? rawMode : 'docs';
  const includePaths = Array.isArray(config.includePaths)
    ? config.includePaths.filter((p): p is string => typeof p === 'string')
    : undefined;
  const maxFiles = typeof config.maxFiles === 'number' ? config.maxFiles : Number(config.maxFiles) || undefined;
  const githubToken =
    typeof config.githubToken === 'string' && config.githubToken.trim().length >= 10
      ? config.githubToken.trim()
      : undefined;

  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'Knowly-Connector/1.0',
  };
  if (githubToken) {
    headers.Authorization = `Bearer ${githubToken}`;
  }

  const treeRes = await fetch(
    `https://api.github.com/repos/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
    {
      headers,
      signal: AbortSignal.timeout(20000),
    },
  );
  if (!treeRes.ok) {
    throw new Error(`GitHub API returned HTTP ${treeRes.status} for ${repo}@${branch}`);
  }

  const treeData = (await treeRes.json()) as {
    tree?: GithubTreeEntry[];
  };

  const candidates = filterGithubTreeCandidates(treeData.tree ?? [], {
    contentMode,
    includePaths,
    maxFiles,
  });

  const rawHeaders: Record<string, string> = { 'User-Agent': 'Knowly-Connector/1.0' };
  if (githubToken) {
    rawHeaders.Authorization = `Bearer ${githubToken}`;
  }

  const pages: GithubSyncPage[] = [];
  for (const file of candidates) {
    const rawUrl = `https://raw.githubusercontent.com/${repo}/${branch}/${file.path}`;
    const fileRes = await fetch(rawUrl, {
      headers: rawHeaders,
      signal: AbortSignal.timeout(15000),
    });
    if (!fileRes.ok) continue;

    const text = (await fileRes.text()).trim();
    if (!text) continue;
    if (Buffer.byteLength(text, 'utf-8') > MAX_GITHUB_FILE_BYTES) continue;

    pages.push({
      sourceUrl: `https://github.com/${repo}/blob/${branch}/${file.path}`,
      title: `${repo}:${file.path}`,
      markdown: formatGithubPageContent(repo, file.path, text),
    });
  }

  return pages;
}

