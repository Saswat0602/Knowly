import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  filterGithubTreeCandidates,
  formatGithubPageContent,
  MAX_GITHUB_FILE_BYTES,
} from './github-connector.helper';

describe('github-connector.helper', () => {
  const sampleTree = [
    { path: 'README.md', type: 'blob', size: 1200 },
    { path: 'src/index.ts', type: 'blob', size: 800 },
    { path: 'apps/rag-service/main.py', type: 'blob', size: 1500 },
    { path: 'node_modules/pkg/index.js', type: 'blob', size: 400 },
    { path: 'dist/bundle.min.js', type: 'blob', size: 5000 },
    { path: 'pnpm-lock.yaml', type: 'blob', size: 12000 },
    { path: 'assets/logo.png', type: 'blob', size: 4000 },
    { path: 'src/huge-generated.ts', type: 'blob', size: MAX_GITHUB_FILE_BYTES + 10 },
    { path: 'docs', type: 'tree' },
  ];

  it('defaults to docs mode and preserves markdown-only filtering', () => {
    const docs = filterGithubTreeCandidates(sampleTree, { contentMode: 'docs' });
    assert.deepEqual(
      docs.map((d) => d.path),
      ['README.md'],
    );
  });

  it('filters code mode cleanly, ignoring binaries, lockfiles, node_modules, minified and >500KB files', () => {
    const code = filterGithubTreeCandidates(sampleTree, { contentMode: 'code' });
    assert.deepEqual(
      code.map((d) => d.path),
      ['src/index.ts', 'apps/rag-service/main.py'],
    );
  });

  it('supports contentMode=all and includePaths filtering', () => {
    const filtered = filterGithubTreeCandidates(sampleTree, {
      contentMode: 'all',
      includePaths: ['apps/rag-service/'],
      maxFiles: 80,
    });
    assert.deepEqual(
      filtered.map((d) => d.path),
      ['apps/rag-service/main.py'],
    );
  });

  it('wraps code files with [File: repo/path | Language: lang] header while preserving Markdown raw', () => {
    const md = formatGithubPageContent('acme/app', 'README.md', '# Hello');
    assert.equal(md, '# Hello');

    const ts = formatGithubPageContent('acme/app', 'src/auth.ts', 'export const ok = true;');
    assert.ok(ts.startsWith('[File: acme/app/src/auth.ts | Language: typescript]'));
    assert.ok(ts.includes('```typescript\nexport const ok = true;\n```'));
  });
});

