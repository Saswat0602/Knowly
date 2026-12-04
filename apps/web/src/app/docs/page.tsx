import { getAllDocs } from '@/lib/docs-loader';
import { DocsShell } from '@/components/docs/docs-shell';

export const dynamic = 'force-static';

export default function DocsIndexPage() {
  const docs = getAllDocs();
  const activeDoc = docs[0] ?? {
    slug: 'empty',
    filename: 'README.md',
    title: 'Documentation',
    description: 'No documentation files found.',
    section: 'Overview',
    order: 1,
    readingTime: '1 min',
    content: '# Knowly Docs\n\nAdd `.mdx` files to the `docs/` directory to view them here.',
  };

  return <DocsShell docs={docs} activeDoc={activeDoc} />;
}

