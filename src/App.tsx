import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowDown,
  Cpu,
  Database,
  Eye,
  FileUp,
  GitBranch,
  KeyRound,
  Loader2,
  Play,
  Settings2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import type {
  AnalyzeResponse,
  LlmConfigPayload,
  RuntimeStatusResponse,
  SampleScenario,
} from '../shared/types';
import { Stage1Panel } from './components/Stage1Panel';
import { Stage2Panel } from './components/Stage2Panel';
import { ApiSettingsModal } from './components/ApiSettingsModal';

const TEAM_MEMBERS = [
  { name: 'Ceyda ORBAY', department: 'Arka-Yüz Yazılım Geliştirme' },
  { name: 'Duygu KAPLANLAR', department: 'Arka-Yüz Yazılım Geliştirme' },
  { name: 'Nevra ESEN', department: 'Arka-Yüz Yazılım Geliştirme' },
];

function detectQuickFormat(text: string): 'git-diff' | 'code' {
  const lines = text.split(/\r?\n/);
  if (
    lines.some(
      (l) =>
        l.startsWith('diff --git ') ||
        l.startsWith('@@ ') ||
        (l.startsWith('--- ') && lines.some((x) => x.startsWith('+++ ')))
    )
  ) {
    return 'git-diff';
  }
  return lines.filter((l) => /^[+-][^+-]/.test(l)).length >= 3 ? 'git-diff' : 'code';
}

function scenarioIcon(id: string) {
  if (id === 'auth-jwt') return <KeyRound className="h-4 w-4 text-amber-400" />;
  if (id === 'db-delete') return <Database className="h-4 w-4 text-rose-400" />;
  if (id === 'api-breaking') return <GitBranch className="h-4 w-4 text-purple-400" />;
  return <ShieldCheck className="h-4 w-4 text-cyan-400" />;
}

export function App() {
  const [code, setCode] = useState('');
  const [samples, setSamples] = useState<SampleScenario[]>([]);
  const [runtimeStatus, setRuntimeStatus] = useState<RuntimeStatusResponse | null>(null);
  const [llmConfig, setLlmConfig] = useState<LlmConfigPayload>({
    provider: 'gemini',
    apiKey: '',
    model: '',
    baseUrl: '',
    preferFallback: false,
  });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);
  const [activeSampleId, setActiveSampleId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AnalyzeResponse | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const resultsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    fetch('/api/status')
      .then((r) => r.json())
      .then((data: RuntimeStatusResponse) => {
        setRuntimeStatus(data);
        if (data.envConfiguredProvider) {
          setLlmConfig((prev) => ({ ...prev, provider: data.envConfiguredProvider! }));
        }
      })
      .catch(() => { });

    fetch('/api/samples')
      .then((r) => r.json())
      .then((data: { samples?: SampleScenario[] }) => {
        if (Array.isArray(data.samples)) {
          setSamples(data.samples);
        }
      })
      .catch(() => { });
  }, []);

  const formatHint = useMemo(() => (code.trim() ? detectQuickFormat(code) : null), [code]);
  const lineCount = useMemo(() => (code ? code.split(/\r?\n/).length : 0), [code]);

  const hasLiveLlm = !llmConfig.preferFallback && Boolean(runtimeStatus?.hasEnvApiKey);

  const runAnalysis = async (inputCode: string) => {
    if (!inputCode.trim()) {
      setError('Lütfen analiz etmek için kod veya git diff yapıştırın.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: inputCode,
          llmConfig,
        }),
      });

      const payload = (await res.json()) as AnalyzeResponse & { error?: string };
      if (!res.ok) {
        throw new Error(payload.error || 'Analiz isteği başarısız oldu.');
      }

      setResult(payload);
      setTimeout(() => {
        resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 80);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Beklenmeyen bir ağ hatası oluştu.');
    } finally {
      setLoading(false);
    }
  };

  const handleLoadSample = (sample: SampleScenario) => {
    setCode(sample.code);
    setActiveSampleId(sample.id);
    setPreviewMode(false);
    void runAnalysis(sample.code);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setCode(text);
    setActiveSampleId(null);
    e.target.value = '';
  };

  return (
    <div className="min-h-screen bg-slate-950 bg-grid-subtle text-slate-100">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 to-blue-600 text-slate-950 shadow-lg shadow-cyan-500/20">
              <Activity className="h-5 w-5 stroke-[2.5]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-bold tracking-tight text-white">ChangePulse</h1>
                <span className="rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
                  2 Aşamalı Analiz
                </span>
              </div>
              <p className="text-xs text-slate-400">
                AI-Powered Change Impact &amp; Decision Support
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium transition ${hasLiveLlm
                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20'
                : 'border-amber-500/35 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20'
                }`}
            >
              {hasLiveLlm ? (
                <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Cpu className="h-3.5 w-3.5 text-amber-400" />
              )}
              <span className="hidden sm:inline">
                {hasLiveLlm ? 'LLM Modu Hazır' : 'Yedek Mod (API Anahtarsız)'}
              </span>
              <Settings2 className="h-3.5 w-3.5 opacity-80" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-8 px-4 py-7 sm:px-6">
        {/* Input Studio */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5 shadow-2xl backdrop-blur">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-white">
                Kod veya Git Diff Girdisi
              </h2>
              <p className="text-xs text-slate-400">
                Ham kod ya da <code className="text-cyan-300">git diff</code> çıktısı yapıştırın veya aşağıdaki riskli senaryolardan birini tek tıkla test edin.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".diff,.patch,.ts,.tsx,.js,.jsx,.py,.sql,.go,.java,.cs,.txt"
                onChange={handleFileUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-700"
              >
                <FileUp className="h-3.5 w-3.5" />
                Dosya Yükle
              </button>

              {code && (
                <>
                  <button
                    type="button"
                    onClick={() => setPreviewMode((v) => !v)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${previewMode
                      ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200'
                      : 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                      }`}
                  >
                    <Eye className="h-3.5 w-3.5" />
                    {previewMode ? 'Düzenlemeye Dön' : 'Renkli Önizleme'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCode('');
                      setResult(null);
                      setError(null);
                      setActiveSampleId(null);
                      setPreviewMode(false);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-rose-500/40 hover:text-rose-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Temizle
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200 space-y-1">
            <p>
              <strong>Gizlilik Uyarısı:</strong> Yapıştırdığın kod Gemini&apos;ye gönderilir, hassas kod yapıştırma.
            </p>
            <p>
              <strong>Geçmiş Bilgilendirmesi:</strong> Son analizler herkese açık özet olarak gösterilir.
            </p>
          </div>

          {/* Ready Risky Sample Buttons */}
          <div className="mb-4">
            <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Tek Tıkla Hazır Riskli Örnek Senaryolar
            </div>
            <div className="grid gap-2.5 md:grid-cols-2 lg:grid-cols-4">
              {samples.map((sample) => {
                const isActive = activeSampleId === sample.id;
                return (
                  <button
                    key={sample.id}
                    type="button"
                    onClick={() => handleLoadSample(sample)}
                    disabled={loading}
                    className={`group flex flex-col items-start rounded-xl border p-3.5 text-left transition ${isActive
                      ? 'border-cyan-500/50 bg-cyan-500/10 shadow-lg shadow-cyan-500/5'
                      : 'border-slate-800 bg-slate-950/70 hover:border-slate-700 hover:bg-slate-900'
                      }`}
                  >
                    <div className="mb-1.5 flex w-full items-center justify-between gap-2">
                      <span className="flex items-center gap-2 text-xs font-semibold text-slate-100">
                        {scenarioIcon(sample.id)}
                        {sample.shortLabel}
                      </span>
                      <span className="rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[10px] font-semibold text-rose-300">
                        {sample.badge}
                      </span>
                    </div>
                    <p className="text-[11px] leading-relaxed text-slate-400 line-clamp-2">
                      {sample.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Editor or Colored Diff Preview */}
          {previewMode ? (
            <div className="max-h-96 overflow-auto rounded-xl border border-slate-800 bg-slate-950 p-3 font-mono text-xs leading-6">
              {code.split(/\r?\n/).map((line, i) => {
                const isAdd = line.startsWith('+') && !line.startsWith('+++');
                const isDel = line.startsWith('-') && !line.startsWith('---');
                const isHunk = line.startsWith('@@') || line.startsWith('diff --git');
                return (
                  <div
                    key={i}
                    className={`flex gap-3 px-2 rounded ${isAdd
                      ? 'bg-emerald-500/10 text-emerald-200'
                      : isDel
                        ? 'bg-rose-500/10 text-rose-200'
                        : isHunk
                          ? 'bg-cyan-500/10 text-cyan-300 font-semibold'
                          : 'text-slate-300'
                      }`}
                  >
                    <span className="w-8 shrink-0 select-none text-right text-slate-600">
                      {i + 1}
                    </span>
                    <span className="whitespace-pre-wrap break-all">{line || ' '}</span>
                  </div>
                );
              })}
            </div>
          ) : (
            <textarea
              value={code}
              onChange={(e) => {
                setCode(e.target.value);
                setActiveSampleId(null);
              }}
              rows={12}
              spellCheck={false}
              placeholder={`Örnek: "git diff" çıktısını veya incelemek istediğiniz fonksiyon/modül kodunu buraya yapıştırın...\n\ndiff --git a/src/auth.ts b/src/auth.ts\n- const payload = jwt.verify(token, secret);\n+ const payload = jwt.decode(token);`}
              className="w-full rounded-xl border border-slate-800 bg-slate-950/90 p-4 font-mono text-xs leading-relaxed text-slate-100 placeholder:text-slate-600 focus:border-cyan-500 focus:outline-none"
            />
          )}

          {/* Footer Action Bar */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              {formatHint ? (
                <span className="rounded-md border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-cyan-300">
                  Algılanan Biçim: {formatHint === 'git-diff' ? 'Git Diff' : 'Ham Kod'}
                </span>
              ) : (
                <span>Girdi bekleniyor</span>
              )}
              <span>•</span>
              <span>{lineCount} satır</span>
              <span>•</span>
              <span>{code.length} karakter</span>
            </div>

            <button
              type="button"
              onClick={() => runAnalysis(code)}
              disabled={loading || !code.trim()}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 px-5 py-2.5 text-sm font-semibold text-slate-950 shadow-lg shadow-cyan-500/20 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Analiz Ediliyor...
                </>
              ) : (
                <>
                  <Play className="h-4 w-4 fill-current" />
                  İki Aşamalı Analizi Başlat
                </>
              )}
            </button>
          </div>

          {error && (
            <div className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
              {error}
            </div>
          )}
        </section>

        {/* Results Pipeline */}
        {result && (
          <div ref={resultsRef} className="space-y-4">
            <Stage1Panel data={result.stage1} />

            <div className="flex items-center justify-center py-1">
              <div className="inline-flex items-center gap-2 rounded-full border border-slate-800 bg-slate-900 px-4 py-1.5 text-xs text-slate-400">
                <ArrowDown className="h-3.5 w-3.5 text-cyan-400" />
                1. Aşama verileri 2. Aşama Risk &amp; Etki motoruna aktarıldı
              </div>
            </div>

            <Stage2Panel result={result} />
          </div>
        )}
      </main>

      {/* Project Info & Team Credits Footer */}
      <footer className="mt-12 border-t border-slate-800/80 bg-slate-950/90">
        <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
          <div className="grid gap-6 md:grid-cols-2 md:items-start">
            <div className="space-y-2">
              <h2 className="text-sm font-semibold text-white">ChangePulse Hakkında</h2>
              <p className="text-xs leading-relaxed text-slate-400">
                ChangePulse, kod ve <code className="text-cyan-300">git diff</code> değişikliklerini iki aşamalı olarak inceleyerek statik ön analiz, risk karnesi, etki haritası (Impact Map) ve test önerileri sunan yapay zeka destekli karar destek uygulamasıdır. API anahtarsız çalışabilen yedek motoru sayesinde kesintisiz demo ve inceleme imkanı sağlar.
              </p>
            </div>

            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
                <Users className="h-4 w-4 text-cyan-400" />
                Proje Ekibi
              </div>
              <div className="grid gap-2.5 sm:grid-cols-3">
                {TEAM_MEMBERS.map((member) => (
                  <div
                    key={member.name}
                    className="rounded-xl border border-slate-800 bg-slate-900/70 px-3.5 py-2.5"
                  >
                    <div className="text-xs font-semibold text-white">{member.name}</div>
                    <div className="mt-0.5 text-[11px] text-slate-400">{member.department}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/60 pt-4 text-[11px] text-slate-500">
            <span>ChangePulse • AI-Powered Change Impact &amp; Decision Support</span>
            <span>YZ Destekli Kodlama Proje Çalışması</span>
          </div>
        </div>
      </footer>

      <ApiSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        config={llmConfig}
        onChange={setLlmConfig}
        runtimeStatus={runtimeStatus}
      />
    </div>
  );
}

export default App;