import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  FlaskConical,
  GitBranch,
  HelpCircle,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import type { AnalyzeResponse, SeverityLevel } from '../../shared/types';
import { ScoreGauge } from './ScoreGauge';

interface Stage2PanelProps {
  result: AnalyzeResponse;
}

function severityPill(sev: SeverityLevel): { label: string; cls: string } {
  switch (sev) {
    case 'critical':
      return { label: 'Kritik', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/30' };
    case 'high':
      return { label: 'Yüksek', cls: 'bg-orange-500/15 text-orange-300 border-orange-500/30' };
    case 'medium':
      return { label: 'Orta', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' };
    default:
      return { label: 'Düşük', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' };
  }
}

function priorityBadge(priority: 'P0' | 'P1' | 'P2'): string {
  switch (priority) {
    case 'P0':
      return 'bg-rose-500/20 text-rose-300 border-rose-500/40';
    case 'P1':
      return 'bg-amber-500/20 text-amber-300 border-amber-500/40';
    default:
      return 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40';
  }
}

function buildMarkdownExport(result: AnalyzeResponse): string {
  const { stage1, stage2 } = result;
  const sc = stage2.scorecard;
  const lines: string[] = [
    `# ChangePulse Risk & Etki Raporu`,
    `- **Mod:** ${stage2.providerLabel}`,
    `- **Genel Risk Puanı:** ${sc.overallScore}/100 (${sc.riskLabel})`,
    `- **Dağılım:** Kritik: ${sc.counts.critical}, Yüksek: ${sc.counts.high}, Orta: ${sc.counts.medium}, Düşük: ${sc.counts.low}`,
    `- **Önerilen Test Sayısı:** ${sc.recommendedTestCount}`,
    `- **Belirsizlik Seviyesi:** ${sc.uncertaintyLevel}`,
    `- **En Kritik Uyarı:** ${sc.criticalWarning}`,
    '',
    `## 1. Aşama Özeti`,
    `- Eklenen: +${stage1.lineStats.added} | Silinen: -${stage1.lineStats.removed} | Değişen: ~${stage1.lineStats.modified}`,
    '',
    `## Impact Map`,
    ...stage2.impactMap.map((imp) => `- **${imp.chain.join(' → ')}**: ${imp.impactSummary}`),
    '',
    `## Neden Yanılıyor Olabilirim?`,
    ...stage2.whyCouldBeWrong.map((u) => `- **${u.title}** (${u.missingArtifact}): ${u.explanation}`),
    '',
    `## Önerilen Test Senaryoları`,
    ...stage2.recommendedTests.map(
      (t) => `- [${t.priority} | ${t.testType}] **${t.title}** (${t.target}): ${t.scenario} → Beklenen: ${t.expectedResult}`
    ),
  ];
  return lines.join('\n');
}

export function Stage2Panel({ result }: Stage2PanelProps) {
  const [copied, setCopied] = useState(false);
  const { stage2 } = result;
  const { scorecard } = stage2;

  const handleCopyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(buildMarkdownExport(result));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked in non-HTTPS contexts
    }
  };

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5 shadow-xl backdrop-blur">
      {/* Header */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-300">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-md bg-rose-500/15 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-rose-300">
                2. Aşama
              </span>
              <h2 className="text-lg font-semibold text-white">Risk &amp; Etki Raporu</h2>
            </div>
            <p className="text-xs text-slate-400">
              1. Aşama verileri + kod bağlamı üzerinden oluşturulan etki, belirsizlik ve test raporu ({stage2.durationMs} ms)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium ${
              stage2.mode === 'llm'
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                : 'border-amber-500/30 bg-amber-500/10 text-amber-200'
            }`}
          >
            {stage2.mode === 'llm' ? (
              <Sparkles className="h-3.5 w-3.5" />
            ) : (
              <Cpu className="h-3.5 w-3.5" />
            )}
            {stage2.providerLabel}
          </span>

          <button
            type="button"
            onClick={handleCopyMarkdown}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-700"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Kopyalandı' : 'Markdown Kopyala'}
          </button>
        </div>
      </div>

      {stage2.fallbackReason && (
        <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <div>
            <span className="font-semibold">Otomatik Yedek Mod Devrede: </span>
            {stage2.fallbackReason}
          </div>
        </div>
      )}

      {/* Risk Karnesi */}
      <div className="mb-6 rounded-2xl border border-slate-800 bg-slate-950/70 p-5">
        <h3 className="mb-4 text-sm font-semibold uppercase tracking-wider text-slate-300">
          Risk Karnesi
        </h3>

        <div className="grid gap-5 md:grid-cols-[180px_1fr]">
          <div className="flex items-center justify-center rounded-xl border border-slate-800 bg-slate-900/60 p-4">
            <ScoreGauge score={scorecard.overallScore} label={scorecard.riskLabel} />
          </div>

          <div className="flex flex-col justify-between gap-4">
            {/* Risk severity counts + Test count + Uncertainty */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <div className="rounded-xl border border-rose-500/25 bg-rose-500/5 p-3">
                <div className="text-[11px] text-rose-300/80">Kritik</div>
                <div className="mt-1 text-xl font-bold text-rose-400">{scorecard.counts.critical}</div>
              </div>
              <div className="rounded-xl border border-orange-500/25 bg-orange-500/5 p-3">
                <div className="text-[11px] text-orange-300/80">Yüksek</div>
                <div className="mt-1 text-xl font-bold text-orange-400">{scorecard.counts.high}</div>
              </div>
              <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3">
                <div className="text-[11px] text-amber-300/80">Orta</div>
                <div className="mt-1 text-xl font-bold text-amber-400">{scorecard.counts.medium}</div>
              </div>
              <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3">
                <div className="text-[11px] text-emerald-300/80">Düşük</div>
                <div className="mt-1 text-xl font-bold text-emerald-400">{scorecard.counts.low}</div>
              </div>
              <div className="rounded-xl border border-cyan-500/25 bg-cyan-500/5 p-3">
                <div className="text-[11px] text-cyan-300/80">Önerilen Test</div>
                <div className="mt-1 text-xl font-bold text-cyan-300">
                  {scorecard.recommendedTestCount}
                </div>
              </div>
              <div className="rounded-xl border border-violet-500/25 bg-violet-500/5 p-3">
                <div className="text-[11px] text-violet-300/80">Belirsizlik</div>
                <div className="mt-1 text-lg font-bold text-violet-300">
                  {scorecard.uncertaintyLevel}
                </div>
              </div>
            </div>

            {/* Single-sentence critical warning */}
            <div className="rounded-xl border border-rose-500/40 bg-gradient-to-r from-rose-500/15 via-rose-500/5 to-transparent p-3.5">
              <div className="mb-1 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-rose-300">
                <AlertTriangle className="h-3.5 w-3.5" />
                Tek Cümlelik En Kritik Uyarı
              </div>
              <p className="text-sm font-medium leading-relaxed text-rose-50">
                {scorecard.criticalWarning}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Findings Breakdown */}
      <div className="mb-6">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-200">
          <ShieldAlert className="h-4 w-4 text-rose-400" />
          Tespit Edilen Risk Bulguları ({stage2.findings.length})
        </h3>
        <div className="grid gap-3 md:grid-cols-2">
          {stage2.findings.map((finding) => {
            const pill = severityPill(finding.severity);
            return (
              <div
                key={finding.id}
                className="rounded-xl border border-slate-800 bg-slate-950/60 p-4"
              >
                <div className="mb-2 flex items-start justify-between gap-2">
                  <div className="text-sm font-semibold text-slate-100">{finding.title}</div>
                  <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${pill.cls}`}>
                    {pill.label}
                  </span>
                </div>
                <div className="mb-2 text-[11px] font-medium text-slate-400">{finding.category}</div>
                <p className="text-xs leading-relaxed text-slate-300">{finding.description}</p>
                {finding.evidence && (
                  <div className="mt-2.5 rounded-lg border border-slate-800 bg-slate-900/90 px-2.5 py-1.5 font-mono text-[11px] text-slate-400">
                    Kanıt: {finding.evidence}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Impact Map */}
      <div className="mb-6 rounded-2xl border border-slate-800 bg-slate-950/60 p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-200">
            <GitBranch className="h-4 w-4 text-cyan-400" />
            Impact Map (Etki Zinciri)
          </h3>
          <span className="text-xs text-slate-400">Fonksiyon → Modül → Etkilenen Akış</span>
        </div>

        <div className="space-y-3">
          {stage2.impactMap.map((item) => {
            const pill = severityPill(item.severity);
            return (
              <div
                key={item.id}
                className="rounded-xl border border-slate-800/90 bg-slate-900/60 p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {item.chain.map((node, idx) => (
                      <div key={`${item.id}-${idx}`} className="flex items-center gap-1.5">
                        <span
                          className={`rounded-lg border px-2.5 py-1 font-mono text-xs ${
                            idx === 0
                              ? 'border-cyan-500/35 bg-cyan-500/10 text-cyan-200'
                              : idx === item.chain.length - 1
                                ? 'border-rose-500/35 bg-rose-500/10 text-rose-200'
                                : 'border-slate-700 bg-slate-800 text-slate-200'
                          }`}
                        >
                          {node}
                        </span>
                        {idx < item.chain.length - 1 && (
                          <ArrowRight className="h-3.5 w-3.5 text-slate-500" />
                        )}
                      </div>
                    ))}
                  </div>
                  <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${pill.cls}`}>
                    {pill.label} Etki
                  </span>
                </div>
                <p className="mt-2 text-xs text-slate-400">{item.impactSummary}</p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Why Could I Be Wrong & Recommended Tests */}
      <div className="grid gap-5 lg:grid-cols-2">
        {/* Why Could I Be Wrong */}
        <div className="rounded-2xl border border-violet-500/20 bg-violet-950/10 p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-violet-200">
              <HelpCircle className="h-4 w-4 text-violet-400" />
              Neden Yanılıyor Olabilirim?
            </h3>
            <span className="rounded-full border border-violet-500/30 bg-violet-500/10 px-2 py-0.5 text-[11px] text-violet-300">
              Belirsizlik: {scorecard.uncertaintyLevel}
            </span>
          </div>
          <p className="mb-3 text-xs text-slate-400">{scorecard.uncertaintyReason}</p>
          <div className="space-y-2.5">
            {stage2.whyCouldBeWrong.map((point) => (
              <div
                key={point.id}
                className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5"
              >
                <div className="text-xs font-semibold text-slate-100">{point.title}</div>
                <div className="mt-1 inline-block rounded bg-violet-500/15 px-2 py-0.5 font-mono text-[11px] text-violet-300">
                  Eksik Bağlam: {point.missingArtifact}
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                  {point.explanation}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Recommended Tests */}
        <div className="rounded-2xl border border-emerald-500/20 bg-emerald-950/10 p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-emerald-200">
              <FlaskConical className="h-4 w-4 text-emerald-400" />
              Önerilen Test Senaryoları
            </h3>
            <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] text-emerald-300">
              {stage2.recommendedTests.length} senaryo
            </span>
          </div>
          <div className="space-y-2.5">
            {stage2.recommendedTests.map((test) => (
              <div
                key={test.id}
                className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${priorityBadge(test.priority)}`}
                    >
                      {test.priority}
                    </span>
                    <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-medium text-slate-300">
                      {test.testType}
                    </span>
                    <span className="text-xs font-semibold text-slate-100">{test.title}</span>
                  </div>
                  <span className="font-mono text-[11px] text-cyan-300">{test.target}</span>
                </div>
                <p className="mt-2 text-xs text-slate-300">
                  <span className="font-medium text-slate-400">Senaryo: </span>
                  {test.scenario}
                </p>
                <p className="mt-1 flex items-start gap-1.5 text-xs text-emerald-300/90">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  <span>{test.expectedResult}</span>
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
