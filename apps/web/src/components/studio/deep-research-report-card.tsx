'use client';

import * as React from 'react';
import { DeepResearchReportDTO } from '@knowly/shared';
import { Alert } from 'oryn-ui/alert';
import { Badge } from 'oryn-ui/badge';
import { Card } from 'oryn-ui/card';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  ExternalLink,
  Globe,
  RefreshCw,
} from 'lucide-react';

interface DeepResearchReportCardProps {
  report: DeepResearchReportDTO;
}

const CONFIDENCE_STYLE: Record<'HIGH' | 'MEDIUM' | 'LOW', string> = {
  HIGH: 'bg-emerald-500/15 text-emerald-300 border-0',
  MEDIUM: 'bg-sky-500/15 text-sky-300 border-0',
  LOW: 'bg-amber-500/15 text-amber-300 border-0',
};

/**
 * Renders structured Deep Research output: verified findings with confidence & source tags,
 * detected cross-source contradictions, verification score, and source bibliography.
 */
export function DeepResearchReportCard({ report }: DeepResearchReportCardProps) {
  const verifiedPct = Math.round((report.verificationScore ?? 0) * 100);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge
          variant="success"
          size="sm"
          className="px-2 py-0.5 rounded-md text-[11px] border-0 bg-violet-500/15 text-violet-300 gap-1"
        >
          <CheckCircle2 className="h-3 w-3" />
          <span>{verifiedPct}% Verified</span>
        </Badge>
        <Badge
          variant="secondary"
          size="sm"
          className="px-2 py-0.5 rounded-md text-[11px] bg-white/[0.06] text-zinc-300 gap-1"
        >
          <RefreshCw className="h-3 w-3" />
          <span>{report.loopsUsed} research loop{report.loopsUsed === 1 ? '' : 's'}</span>
        </Badge>
        <Badge
          variant="secondary"
          size="sm"
          className="px-2 py-0.5 rounded-md text-[11px] bg-white/[0.06] text-zinc-300 gap-1"
        >
          {report.webSearchUsed ? <Globe className="h-3 w-3 text-sky-400" /> : <Database className="h-3 w-3 text-emerald-400" />}
          <span>{report.webSearchUsed ? 'KB + Web' : 'KB Only'}</span>
        </Badge>
        {(report.rejectedClaimsCount ?? 0) > 0 && (
          <Badge
            variant="warning"
            size="sm"
            className="px-2 py-0.5 rounded-md text-[11px] border-0 bg-amber-500/12 text-amber-300"
          >
            {report.rejectedClaimsCount} unverified claim{report.rejectedClaimsCount === 1 ? '' : 's'} filtered
          </Badge>
        )}
      </div>

      <div className="space-y-1.5">
        <h3 className="text-sm font-semibold text-white">Executive Summary</h3>
        <p className="text-[13.5px] text-zinc-300 leading-relaxed">{report.summary}</p>
      </div>

      {report.keyFindings.length > 0 && (
        <div className="space-y-2.5">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Verified Findings ({report.keyFindings.length})
          </h4>
          <div className="space-y-2">
            {report.keyFindings.map((finding, idx) => {
              const isHttp = finding.sourceUrl.startsWith('http://') || finding.sourceUrl.startsWith('https://');
              return (
                <Card
                  key={`${idx}-${finding.sourceUrl}`}
                  className="p-3.5 rounded-xl border-white/[0.06] bg-[#121621]/90 space-y-2 shadow-none"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Badge size="sm" className={`px-1.5 py-0.5 text-[10px] font-mono ${CONFIDENCE_STYLE[finding.confidence]}`}>
                        {finding.confidence}
                      </Badge>
                      <Badge
                        size="sm"
                        className="px-1.5 py-0.5 text-[10px] font-mono border-0 bg-white/[0.06] text-zinc-300"
                      >
                        {finding.sourceType.toUpperCase()}
                      </Badge>
                    </div>
                    {isHttp ? (
                      <a
                        href={finding.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] text-sky-400 hover:text-sky-300 truncate max-w-[260px]"
                      >
                        <span className="truncate">{finding.sourceTitle || finding.sourceUrl}</span>
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    ) : (
                      <span className="text-[11px] font-mono text-zinc-400 truncate max-w-[260px]">
                        {finding.sourceTitle || finding.sourceUrl}
                      </span>
                    )}
                  </div>
                  <p className="text-[13px] text-zinc-100 leading-relaxed">{finding.claim}</p>
                  {finding.evidenceSnippet && (
                    <blockquote className="pl-2.5 border-l-2 border-white/[0.1] text-[11.5px] text-zinc-400 line-clamp-2">
                      {finding.evidenceSnippet}
                    </blockquote>
                  )}
                  {finding.conflictNote && (
                    <p className="text-[11px] text-amber-300">Conflict note: {finding.conflictNote}</p>
                  )}
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {report.contradictions.length > 0 && (
        <Alert
          variant="warning"
          size="sm"
          icon={<AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />}
          className="rounded-xl border-amber-500/30 bg-amber-500/[0.06] p-3.5"
        >
          <div className="space-y-2">
            <div className="text-xs font-semibold text-amber-200">
              Detected Cross-Source Contradictions ({report.contradictions.length})
            </div>
            {report.contradictions.map((c, idx) => (
              <div key={idx} className="text-[12px] text-zinc-300 space-y-0.5">
                <div className="font-medium text-white">{c.topic}</div>
                <div>• {c.claimA} <span className="text-zinc-500">({c.sourceA})</span></div>
                <div>• {c.claimB} <span className="text-zinc-500">({c.sourceB})</span></div>
              </div>
            ))}
          </div>
        </Alert>
      )}

      <div className="space-y-1.5 pt-1 border-t border-white/[0.05]">
        <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">Conclusion</h4>
        <p className="text-[13px] text-zinc-300 leading-relaxed">{report.conclusion}</p>
      </div>
    </div>
  );
}

