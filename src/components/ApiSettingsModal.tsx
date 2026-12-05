import { Key, X } from 'lucide-react';
import type { LlmConfigPayload, LlmProvider, RuntimeStatusResponse } from '../../shared/types';

interface ApiSettingsModalProps {
  open: boolean;
  onClose: () => void;
  config: LlmConfigPayload;
  onChange: (next: LlmConfigPayload) => void;
  runtimeStatus: RuntimeStatusResponse | null;
}

export function ApiSettingsModal({
  open,
  onClose,
  config,
  onChange,
  runtimeStatus,
}: ApiSettingsModalProps) {
  if (!open) return null;

  const provider: LlmProvider =
    config.provider || runtimeStatus?.envConfiguredProvider || 'gemini';

  const defaultModel = runtimeStatus?.defaultModels[provider] || '';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-500/15 text-cyan-300">
              <Key className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-white">LLM &amp; Yedek Mod Ayarları</h3>
              <p className="text-xs text-slate-400">
                API anahtarı yoksa uygulama ücretsiz statik+kural tabanlı yedek modda çalışır.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 text-sm">
          {runtimeStatus?.hasEnvApiKey && (
            <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200">
              Sunucu `.env` dosyasında{' '}
              <span className="font-semibold uppercase">{runtimeStatus.envConfiguredProvider}</span>{' '}
              anahtarı algılandı. İsterseniz buradan geçersiz kılabilir veya yedek modu zorlayabilirsiniz.
            </div>
          )}

          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-3">
            <div>
              <div className="text-xs font-semibold text-slate-200">
                Yedek Modda Çalıştır (Demo / API Anahtarsız)
              </div>
              <div className="text-[11px] text-slate-400">
                Dış LLM çağrısı yapmadan deterministik + kural tabanlı 2. aşama raporu üretir.
              </div>
            </div>
            <input
              type="checkbox"
              checked={Boolean(config.preferFallback)}
              onChange={(e) => onChange({ ...config, preferFallback: e.target.checked })}
              className="h-4 w-4 accent-cyan-500"
            />
          </label>

          <div className={config.preferFallback ? 'opacity-50 pointer-events-none space-y-3' : 'space-y-3'}>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                LLM Sağlayıcısı
              </label>
              <select
                value={provider}
                onChange={(e) =>
                  onChange({
                    ...config,
                    provider: e.target.value as LlmProvider,
                    model: '',
                  })
                }
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
              >
                <option value="gemini">Google Gemini</option>
                <option value="openai">OpenAI / OpenAI-Uyumlu</option>
                <option value="anthropic">Anthropic Claude</option>
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                API Anahtarı (Yalnızca bu oturumda bellekte tutulur)
              </label>
              <input
                type="password"
                value={config.apiKey || ''}
                onChange={(e) => onChange({ ...config, apiKey: e.target.value })}
                placeholder={
                  runtimeStatus?.hasEnvApiKey
                    ? 'Boş bırakılırsa sunucu .env anahtarı kullanılır'
                    : 'Örn: AIza... veya sk-...'
                }
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:border-cyan-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Model Adı (Opsiyonel)
              </label>
              <input
                type="text"
                value={config.model || ''}
                onChange={(e) => onChange({ ...config, model: e.target.value })}
                placeholder={`Varsayılan: ${defaultModel}`}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:border-cyan-500 focus:outline-none"
              />
            </div>

            {provider === 'openai' && (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  OpenAI Uyumlu Base URL (Opsiyonel)
                </label>
                <input
                  type="text"
                  value={config.baseUrl || ''}
                  onChange={(e) => onChange({ ...config, baseUrl: e.target.value })}
                  placeholder="https://api.openai.com/v1"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:border-cyan-500 focus:outline-none"
                />
              </div>
            )}
          </div>
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-cyan-400"
          >
            Kaydet ve Kapat
          </button>
        </div>
      </div>
    </div>
  );
}
