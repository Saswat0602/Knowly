'use client';

import * as React from 'react';
import Link from 'next/link';
import { Badge } from 'oryn-ui/badge';
import { Card } from 'oryn-ui/card';
import { EmptyState } from 'oryn-ui/empty-state';
import { Input } from 'oryn-ui/input';
import { ScrollArea } from 'oryn-ui/scroll-area';
import { Separator } from 'oryn-ui/separator';
import {
  ArrowLeft,
  ArrowRight,
  Clock,
  FileCode2,
  Search,
} from 'lucide-react';
import type { DocPage } from '@/lib/docs-loader';
import { AppShell } from '@/components/layout/app-shell';
import { MarkdownMessage } from '@/components/studio/markdown-message';

interface DocsShellProps {
  docs: DocPage[];
  activeDoc: DocPage;
}

/**
 * Interactive documentation view rendering MDX/Markdown pages inside the shared AppShell
 * with clean table-of-contents navigation and previous/next page links.
 */
export function DocsShell({ docs, activeDoc }: DocsShellProps) {
  const [searchQuery, setSearchQuery] = React.useState('');

  const filteredDocs = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return docs;
    return docs.filter(
      (d) =>
        d.title.toLowerCase().includes(q) ||
        d.description.toLowerCase().includes(q) ||
        d.section.toLowerCase().includes(q) ||
        d.content.toLowerCase().includes(q),
    );
  }, [docs, searchQuery]);

  const sections = React.useMemo(() => {
    const map = new Map<string, DocPage[]>();
    for (const doc of filteredDocs) {
      const list = map.get(doc.section) ?? [];
      list.push(doc);
      map.set(doc.section, list);
    }
    return Array.from(map.entries());
  }, [filteredDocs]);

  const currentIdx = docs.findIndex((d) => d.slug === activeDoc.slug);
  const prevDoc = currentIdx > 0 ? docs[currentIdx - 1] : null;
  const nextDoc = currentIdx >= 0 && currentIdx < docs.length - 1 ? docs[currentIdx + 1] : null;

  return (
    <AppShell
      title={activeDoc.title}
      subtitle={`${activeDoc.section} · ${activeDoc.readingTime} read`}
      fullHeight
    >
      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
        <aside className="w-full lg:w-64 shrink-0 border-b lg:border-b-0 lg:border-r border-white/[0.05] bg-[#0B0D13] flex flex-col max-h-60 lg:max-h-none overflow-hidden">
          <div className="p-3 border-b border-white/[0.05]">
            <Input
              type="text"
              aria-label="Filter documentation guides"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter docs..."
              leftIcon={<Search className="h-3.5 w-3.5" />}
              className="h-9 bg-[#12151E] border-white/[0.06] text-xs"
            />
          </div>

          <ScrollArea className="flex-1 min-h-0" scrollbarVariant="subtle" scrollbarSize="sm">
            <nav className="p-3 space-y-5" aria-label="Documentation guides">
              {sections.length === 0 ? (
                <EmptyState
                  icon={Search}
                  title="No matching docs"
                  description="No matching docs found."
                  className="py-6 px-2"
                />
              ) : (
                sections.map(([sectionName, pages]) => (
                  <div key={sectionName} className="space-y-1">
                    <div className="px-2.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                      {sectionName}
                    </div>
                    {pages.map((doc) => {
                      const isActive = doc.slug === activeDoc.slug;
                      return (
                        <Link
                          key={doc.slug}
                          href={`/docs/${doc.slug}`}
                          className={`block px-3 py-2 rounded-lg text-xs transition-colors ${
                            isActive
                              ? 'bg-white/[0.09] text-white font-medium'
                              : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]'
                          }`}
                        >
                          {doc.title}
                        </Link>
                      );
                    })}
                  </div>
                ))
              )}
            </nav>
          </ScrollArea>

          <Separator className="bg-white/[0.05] hidden lg:block" />
          <div className="p-3 text-[11px] text-zinc-500 hidden lg:flex items-center justify-between">
            <span>{docs.length} MDX guides</span>
            <span className="font-mono text-zinc-400">docs/*.mdx</span>
          </div>
        </aside>

        <main className="flex-1 overflow-y-auto px-6 sm:px-10 lg:px-14 py-8">
          <article className="max-w-3xl mx-auto space-y-6 pb-16">
            <div className="space-y-2 pb-5 border-b border-white/[0.05]">
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-zinc-400">
                <Badge
                  variant="secondary"
                  size="sm"
                  className="px-2.5 py-0.5 bg-white/[0.07] text-zinc-200 font-mono"
                >
                  {activeDoc.section}
                </Badge>
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" />
                  {activeDoc.readingTime} read
                </span>
                <span className="inline-flex items-center gap-1 text-zinc-500">
                  <FileCode2 className="h-3.5 w-3.5" />
                  docs/{activeDoc.filename}
                </span>
              </div>
              {activeDoc.description && (
                <p className="text-sm text-zinc-400 leading-relaxed pt-1">
                  {activeDoc.description}
                </p>
              )}
            </div>

            <MarkdownMessage content={activeDoc.content} />

            <div className="pt-8 mt-10 border-t border-white/[0.05] grid grid-cols-1 sm:grid-cols-2 gap-3">
              {prevDoc ? (
                <Link href={`/docs/${prevDoc.slug}`} className="group block">
                  <Card
                    hoverable
                    className="p-4 rounded-xl border-white/[0.06] bg-[#10131C] hover:bg-[#151925] shadow-none"
                  >
                    <div className="flex items-center gap-1.5 text-xs text-zinc-500 mb-1">
                      <ArrowLeft className="h-3.5 w-3.5 group-hover:-translate-x-0.5 transition-transform" />
                      <span>Previous</span>
                    </div>
                    <div className="text-sm font-medium text-zinc-200 group-hover:text-white">
                      {prevDoc.title}
                    </div>
                  </Card>
                </Link>
              ) : (
                <div />
              )}

              {nextDoc && (
                <Link href={`/docs/${nextDoc.slug}`} className="group block">
                  <Card
                    hoverable
                    className="p-4 rounded-xl border-white/[0.06] bg-[#10131C] hover:bg-[#151925] text-right shadow-none"
                  >
                    <div className="flex items-center justify-end gap-1.5 text-xs text-zinc-500 mb-1">
                      <span>Next</span>
                      <ArrowRight className="h-3.5 w-3.5 group-hover:translate-x-0.5 transition-transform" />
                    </div>
                    <div className="text-sm font-medium text-zinc-200 group-hover:text-white">
                      {nextDoc.title}
                    </div>
                  </Card>
                </Link>
              )}
            </div>
          </article>
        </main>
      </div>
    </AppShell>
  );
}
