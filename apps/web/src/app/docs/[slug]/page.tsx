import { notFound } from 'next/navigation';
import { getAllDocs, getDocBySlug } from '@/lib/docs-loader';
import { DocsShell } from '@/components/docs/docs-shell';

export const dynamic = 'force-static';

export function generateStaticParams() {
  return getAllDocs().map((doc) => ({ slug: doc.slug }));
}

export default async function DocSlugPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const docs = getAllDocs();
  const activeDoc = getDocBySlug(slug);

  if (!activeDoc) {
    notFound();
  }

  return <DocsShell docs={docs} activeDoc={activeDoc} />;
}

