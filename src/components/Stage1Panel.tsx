import {
  AlertCircle,
  Code2,
  FileCode2,
  GitCompare,
  KeyRound,
  Package,
  Terminal,
} from 'lucide-react';
import type { ChangeKind, SeverityLevel, StaticAnalysisResult } from '../../shared/types';

interface Stage1PanelProps {
  data: StaticAnalysisResult;
}

function ChangeBadge({ type }: { type: ChangeKind }) {
  if (type === 'added') {
    return (
      <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
        +Eklendi
      </span>
    );
  }
  if (type === 'removed') {
    return (
      <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-rose-300">
        -Silindi
      </span>
    );
  }
  return (
    <span className="rounded bg-slate-700/60 px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
      Bağlam
    </span>
  );
}

function severityBorder(sev: SeverityLevel): string {
  switch (sev) {
    case 'critical':
      return 'border-rose-500/30 bg-rose-500/5';
    case 'high':
      return 'border-orange-500/30 bg-orange-500/5';
    case 'medium':
      return 'border-amber-500/30 bg-amber-500/5';
    default:
      return 'border-slate-700 bg-slate-800/40';
  }
}

export function Stage1Panel({ data }: Stage1PanelProps) {
  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5 shadow-xl backdrop-blur">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-500/10 text-cyan-300">
            <Terminal className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-md bg-cyan-500/15 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
                1. Aşama
              </span>
              <h2 className="text-lg font-semibold text-white">Statik Ön Analiz</h2>
            </div>
            <p className="text-xs text-slate-400">
              LLM çağrısından önce kod ayrıştırıcı tarafından deterministik olarak çıkarılan veriler ({data.durationMs} ms)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-xs font-medium text-slate-200">
            <GitCompare className="h-3.5 w-3.5 text-cyan-400" />
            {data.inputFormat === 'git-diff' ? 'Git Diff Biçimi' : 'Ham Kod Parçası'}
          </span>
          {data.detectedLanguages.map((lang) => (
            <span
              key={lang}
              className="rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-xs text-slate-300"
            >
              {lang}
            </span>
          ))}
        </div>
      </div>

      {/* Line Counts */}
      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3.5">
          <div className="text-xs text-emerald-300/80">Eklenen Satır</div>
          <div className="mt-1 text-2xl font-bold text-emerald-400">+{data.lineStats.added}</div>
        </div>
        <div className="rounded-xl border border-rose-500/20 bg-rose-500/5 p-3.5">
          <div className="text-xs text-rose-300/80">Silinen Satır</div>
          <div className="mt-1 text-2xl font-bold text-rose-400">-{data.lineStats.removed}</div>
        </div>
        <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-3.5">
          <div className="text-xs text-amber-300/80">Değişen Satır</div>
          <div className="mt-1 text-2xl font-bold text-amber-400">~{data.lineStats.modified}</div>
        </div>
        <div className="rounded-xl border border-slate-700/80 bg-slate-800/40 p-3.5">
          <div className="text-xs text-slate-400">Kritik Anahtar Eşleşme</div>
          <div className="mt-1 text-2xl font-bold text-slate-100">{data.totalKeywordHits}</div>
        </div>
      </div>

      {/* Files summary */}
      {data.files.length > 0 && (
        <div className="mb-5 flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-400">Dosyalar:</span>
          {data.files.map((file) => (
            <span
              key={file.path}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/70 px-2.5 py-1 text-xs text-slate-300"
            >
              <FileCode2 className="h-3.5 w-3.5 text-slate-400" />
              <span className="font-mono">{file.path}</span>
              <span className="text-emerald-400">+{file.added}</span>
              <span className="text-rose-400">-{file.removed}</span>
            </span>
          ))}
        </div>
      )}

      {/* Imports & Symbols */}
      <div className="mb-5 grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-200">
              <Package className="h-4 w-4 text-cyan-400" />
              Yakalanan Import / Modül İfadeleri
            </h3>
            <span className="rounded-full bg-slate-800 px-2 py-0.5 text-xs text-slate-300">
              {data.imports.length}
            </span>
          </div>
          {data.imports.length === 0 ? (
            <p className="text-xs text-slate-500">Bu parçada import / require ifadesi yakalanmadı.</p>
          ) : (
            <ul className="space-y-2 max-h-52 overflow-y-auto pr-1">
              {data.imports.map((imp, idx) => (
                <li
                  key={`${imp.module}-${imp.line}-${idx}`}
                  className="flex items-start justify-between gap-2 rounded-lg border border-slate-800/80 bg-slate-900/60 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-mono font-semibold text-cyan-300 truncate">{imp.module}</div>
                    <div className="mt-0.5 font-mono text-[11px] text-slate-400 truncate">
                      {imp.statement}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="text-[11px] text-slate-500">L{imp.line}</span>
                    <ChangeBadge type={imp.changeType} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-200">
              <Code2 className="h-4 w-4 text-violet-400" />
              Fonksiyon / Sınıf / Metod İsimleri
            </h3>
            <span className="rounded-full bg-slate-800 px-2 py-0.5 text-xs text-slate-300">
              {data.symbols.length}
            </span>
          </div>
          {data.symbols.length === 0 ? (
            <p className="text-xs text-slate-500">Bu parçada fonksiyon/sınıf/metod tanımı yakalanmadı.</p>
          ) : (
            <ul className="space-y-2 max-h-52 overflow-y-auto pr-1">
              {data.symbols.map((sym, idx) => (
                <li
                  key={`${sym.name}-${sym.line}-${idx}`}
                  className="flex items-start justify-between gap-2 rounded-lg border border-slate-800/80 bg-slate-900/60 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-violet-500/15 px-1.5 py-0.5 text-[10px] font-medium uppercase text-violet-300">
                        {sym.kind}
                      </span>
                      <span className="font-mono font-semibold text-slate-100 truncate">
                        {sym.name}
                      </span>
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-slate-400 truncate">
                      {sym.signature}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="text-[11px] text-slate-500">L{sym.line}</span>
                    <ChangeBadge type={sym.changeType} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Critical Keywords */}
      <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-200">
            <KeyRound className="h-4 w-4 text-amber-400" />
            Kritik Anahtar Kelime Eşleşmeleri
          </h3>
          <span className="text-xs text-slate-400">
            auth • token • session • database/query • delete • permission
          </span>
        </div>

        {data.criticalMatches.length === 0 ? (
          <p className="text-xs text-slate-500">
            Yüksek hassasiyetli anahtar kelime kategorilerinde eşleşme saptanmadı.
          </p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {data.criticalMatches.map((cat) => (
              <div
                key={cat.category}
                className={`rounded-xl border p-3.5 ${severityBorder(cat.severity)}`}
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-100">{cat.categoryLabel}</span>
                  <span className="rounded-full bg-slate-900/90 px-2 py-0.5 text-[11px] font-semibold text-slate-200">
                    {cat.count} satır
                  </span>
                </div>
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {cat.keywords.map((kw) => (
                    <span
                      key={kw}
                      className="rounded border border-slate-700/80 bg-slate-900/90 px-1.5 py-0.5 font-mono text-[11px] text-amber-200"
                    >
                      {kw}
                    </span>
                  ))}
                </div>
                <div className="space-y-1 max-h-28 overflow-y-auto">
                  {cat.matches.slice(0, 4).map((m, idx) => (
                    <div
                      key={`${m.line}-${idx}`}
                      className="flex items-center gap-2 rounded bg-slate-950/70 px-2 py-1 font-mono text-[11px] text-slate-300"
                    >
                      <span className="shrink-0 text-slate-500">L{m.line}</span>
                      <span
                        className={
                          m.changeType === 'added'
                            ? 'text-emerald-400'
                            : m.changeType === 'removed'
                              ? 'text-rose-400'
                              : 'text-slate-400'
                        }
                      >
                        {m.changeType === 'added' ? '+' : m.changeType === 'removed' ? '-' : '•'}
                      </span>
                      <span className="truncate">{m.snippet}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Deterministic Signals */}
      {data.riskSignals.length > 0 && (
        <div className="mt-4 rounded-xl border border-amber-500/25 bg-amber-500/5 p-3.5">
          <div className="mb-1.5 flex items-center gap-2 text-xs font-semibold text-amber-300">
            <AlertCircle className="h-4 w-4" />
            Ön Analizde Yakalanan Deterministik Sinyaller
          </div>
          <ul className="space-y-1 text-xs text-amber-100/90">
            {data.riskSignals.map((sig, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />
                <span>{sig}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
