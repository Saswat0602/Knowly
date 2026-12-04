'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Clock,
  FileCode2,
  Search,
  Sparkles,
} from 'lucide-react';
import type { DocPage } from '@/lib/docs-loader';
import { KnowlyLogo } from '@/components/studio/knowly-logo';
import { MarkdownMessage } from '@/components/studio/markdown-message';

interface DocsShellProps {
  docs: DocPage[];
  activeDoc: DocPage;
}

/**
 * Interactive documentation shell rendering MDX/Markdown pages from `/docs`
 * with section navigation, live filtering, and previous/next page links.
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
    <div className="flex flex-col h-screen w-full bg-[#090A0F] text-zinc-100 overflow-hidden">
      <header className="h-12 px-4 sm:px-6 border-b border-white/[0.06] bg-[#0B0C11] flex items-center justify-between shrink-0 gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <Link href="/" className="flex items-center gap-2.5 group">
            <KnowlyLogo className="h-7 w-7 shrink-0" />
            <span className="font-semibold text-sm text-white tracking-tight">Knowly</span>
          </Link>
          <span className="text-zinc-700">/</span>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full">
            <BookOpen className="h-3 w-3" />
            Docs
          </span>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] text-xs font-medium text-zinc-100 transition-colors"
          >
            <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
            <span>Open Studio</span>
          </Link>
        </div>
      </header>

      <div className="flex-1 flex overflow-hidden">
        <aside className="w-64 lg:w-72 shrink-0 border-r border-white/[0.06] bg-[#0B0C11] flex flex-col overflow-hidden">
          <div className="p-3 border-b border-white/[0.06]">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter docs..."
                className="w-full h-8 pl-8 pr-3 rounded-lg bg-[#090A0F] border border-white/[0.08] text-xs text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-white/20"
              />
            </div>
          </div>

          <nav className="flex-1 overflow-y-auto p-3 space-y-5" aria-label="Documentation navigation">
            {sections.length === 0 ? (
              <p className="text-xs text-zinc-500 px-2 py-4">No matching docs found.</p>
            ) : (
              sections.map(([sectionName, pages]) => (
                <div key={sectionName} className="space-y-1">
                  <div className="px-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    {sectionName}
                  </div>
                  {pages.map((doc) => {
                    const isActive = doc.slug === activeDoc.slug;
                    return (
                      <Link
                        key={doc.slug}
                        href={`/docs/${doc.slug}`}
                        className={`block px-2.5 py-2 rounded-lg text-xs transition-colors ${
                          isActive
                            ? 'bg-white/[0.08] text-white font-medium'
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

          <div className="p-3 border-t border-white/[0.06] text-[11px] text-zinc-500 flex items-center justify-between">
            <span>{docs.length} MDX guides</span>
            <span className="font-mono text-zinc-400">docs/*.mdx</span>
          </div>
        </aside>

        <main className="flex-1 overflow-y-auto px-6 sm:px-10 lg:px-14 py-8">
          <article className="max-w-3xl mx-auto space-y-6 pb-16">
            <div className="space-y-2 pb-5 border-b border-white/[0.06]">
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-zinc-400">
                <span className="px-2 py-0.5 rounded-full bg-white/[0.06] text-zinc-200">
                  {activeDoc.section}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3 w-3" />
                  {activeDoc.readingTime} read
                </span>
                <span className="inline-flex items-center gap-1 text-zinc-500">
                  <FileCode2 className="h-3 w-3" />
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

            <div className="pt-8 mt-10 border-t border-white/[0.06] grid grid-cols-1 sm:grid-cols-2 gap-3">
              {prevDoc ? (
                <Link
                  href={`/docs/${prevDoc.slug}`}
                  className="p-3.5 rounded-xl bg-white/[0.025] hover:bg-white/[0.05] border border-white/[0.06] transition-colors group"
                >
                  <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 mb-1">
                    <ArrowLeft className="h-3 w-3 group-hover:-translate-x-0.5 transition-transform" />
                    <span>Previous</span>
                  </div>
                  <div className="text-xs font-medium text-zinc-200 group-hover:text-white">
                    {prevDoc.title}
                  </div>
                </Link>
              ) : (
                <div />
              )}

              {nextDoc && (
                <Link
                  href={`/docs/${nextDoc.slug}`}
                  className="p-3.5 rounded-xl bg-white/[0.025] hover:bg-white/[0.05] border border-white/[0.06] transition-colors text-right group"
                >
                  <div className="flex items-center justify-end gap-1.5 text-[11px] text-zinc-500 mb-1">
                    <span>Next</span>
                    <ArrowRight className="h-3 w-3 group-hover:translate-x-0.5 transition-transform" />
                  </div>
                  <div className="text-xs font-medium text-zinc-200 group-hover:text-white">
                    {nextDoc.title}
                  </div>
                </Link>
              )}
            </div>
          </article>
        </main>
      </div>
    </div>
  );
}

