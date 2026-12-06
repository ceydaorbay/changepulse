import type {
  LlmConfigPayload,
  LlmProvider,
  RiskReportResult,
  RuntimeStatusResponse,
  SeverityLevel,
  StaticAnalysisResult,
  TestScenario,
} from '../../shared/types.js';
import { buildFallbackRiskReport } from './fallbackReportEngine.js';

const DEFAULT_MODELS: Record<LlmProvider, string> = {
  gemini: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
  openai: process.env.OPENAI_MODEL || 'gpt-4o-mini',
  anthropic: process.env.ANTHROPIC_MODEL || 'claude-3-5-haiku-latest',
};

export function getRuntimeStatus(): RuntimeStatusResponse {
  if (process.env.GEMINI_API_KEY) {
    return {
      envConfiguredProvider: 'gemini',
      hasEnvApiKey: true,
      defaultModels: DEFAULT_MODELS,
    };
  }
  if (process.env.OPENAI_API_KEY) {
    return {
      envConfiguredProvider: 'openai',
      hasEnvApiKey: true,
      defaultModels: DEFAULT_MODELS,
    };
  }
  if (process.env.ANTHROPIC_API_KEY) {
    return {
      envConfiguredProvider: 'anthropic',
      hasEnvApiKey: true,
      defaultModels: DEFAULT_MODELS,
    };
  }
  return {
    envConfiguredProvider: null,
    hasEnvApiKey: false,
    defaultModels: DEFAULT_MODELS,
  };
}

function scoreToRiskLabel(score: number): 'Düşük' | 'Orta' | 'Yüksek' | 'Kritik' {
  if (score >= 80) return 'Kritik';
  if (score >= 55) return 'Yüksek';
  if (score >= 30) return 'Orta';
  return 'Düşük';
}

function getDeterministicScoreFloor(stage1: StaticAnalysisResult, fallbackScore: number): number {
  const hasBreakingSignal = stage1.riskSignals.some((s) =>
    /breaking change|http metodu|endpoint tanımı|girdi taşıma kırılması/i.test(s)
  );
  if (!hasBreakingSignal) return 0;
  // Kırıcı API/sözleşme değişikliğinde skor en az 55 (Yüksek) veya fallback tabanından düşük olamaz
  return Math.max(55, Math.min(95, fallbackScore));
}

function buildPrompt(rawCode: string, stage1: StaticAnalysisResult): string {
  const staticSummary = {
    inputFormat: stage1.inputFormat,
    detectedLanguages: stage1.detectedLanguages,
    files: stage1.files,
    lineStats: stage1.lineStats,
    imports: stage1.imports.map((i) => `${i.changeType}:${i.module} (L${i.line})`),
    symbols: stage1.symbols.map((s) => `${s.changeType}:${s.kind} ${s.name} (L${s.line})`),
    criticalMatches: stage1.criticalMatches.map((c) => ({
      category: c.category,
      count: c.count,
      keywords: c.keywords,
      sampleLines: c.matches.slice(0, 4).map((m) => `L${m.line} [${m.changeType}]: ${m.snippet}`),
    })),
    riskSignals: stage1.riskSignals,
  };

  return `Sen kıdemli bir Uygulama Güvenliği ve Yazılım Mimarisi uzmanısın.
Görevin: Aşağıdaki 1. Aşama Statik Ön Analiz çıktısını ve ham kod/git diff içeriğini inceleyip 2. Aşama Risk & Etki Raporunu YALNIZCA geçerli JSON formatında ve Türkçe üretmektir.
Skor (overallScore) ve riskLabel değerlerinin birbiriyle tutarlı olmasına dikkat et: 0-29 Düşük, 30-54 Orta, 55-79 Yüksek, 80-100 Kritik.

1. AŞAMA STATİK ÖN ANALİZ VERİLERİ:
${JSON.stringify(staticSummary, null, 2)}

KOD / GIT DIFF İÇERİĞİ:
\`\`\`
${rawCode.slice(0, 12000)}
\`\`\`

YANIT ŞEMASI (yalnızca JSON döndür, markdown kod bloğu dışına açıklama yazma):
{
  "scorecard": {
    "overallScore": 0-100 arası tam sayı,
    "riskLabel": "Düşük" | "Orta" | "Yüksek" | "Kritik",
    "counts": { "critical": sayı, "high": sayı, "medium": sayı, "low": sayı },
    "recommendedTestCount": sayı,
    "uncertaintyLevel": "Düşük" | "Orta" | "Yüksek",
    "uncertaintyReason": "1-2 cümlelik neden",
    "criticalWarning": "Tek cümlelik en kritik uyarı"
  },
  "findings": [
    {
      "id": "f-1",
      "title": "Bulgu başlığı",
      "severity": "critical" | "high" | "medium" | "low",
      "category": "Kategori",
      "description": "Net teknik açıklama",
      "evidence": "Koddan/difften somut kanıt"
    }
  ],
  "impactMap": [
    {
      "id": "imp-1",
      "severity": "critical" | "high" | "medium" | "low",
      "chain": ["fonksiyon()", "modül/dosya", "etkilenen iş akışı"],
      "impactSummary": "Etki zinciri açıklaması"
    }
  ],
  "whyCouldBeWrong": [
    {
      "id": "unc-1",
      "title": "Belirsizlik başlığı",
      "missingArtifact": "Eksik dosya / şema / varsayım",
      "explanation": "Neden kesin söylenemeyeceğinin açıklaması"
    }
  ],
  "recommendedTests": [
    {
      "id": "t-1",
      "title": "Test başlığı",
      "testType": "Birim" | "Entegrasyon" | "Güvenlik" | "E2E",
      "priority": "P0" | "P1" | "P2",
      "target": "Hedef fonksiyon/endpoint",
      "scenario": "Test adımı",
      "expectedResult": "Beklenen sonuç"
    }
  ]
}`;
}

function extractJsonObject(rawText: string): Record<string, unknown> {
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    throw new Error('LLM yanıtında geçerli JSON nesnesi bulunamadı.');
  }
  return JSON.parse(candidate.slice(firstBrace, lastBrace + 1)) as Record<string, unknown>;
}

function normalizeSeverity(val: unknown): SeverityLevel {
  if (val === 'critical' || val === 'high' || val === 'medium' || val === 'low') {
    return val;
  }
  return 'medium';
}

function normalizeLlmReport(
  parsed: Record<string, unknown>,
  stage1: StaticAnalysisResult,
  providerLabel: string,
  durationMs: number,
  fallback: RiskReportResult
): RiskReportResult {
  const sc = (parsed.scorecard ?? {}) as Record<string, unknown>;
  const rawScore = Number(sc.overallScore);
  const baseScore = Number.isFinite(rawScore)
    ? Math.min(100, Math.max(0, Math.round(rawScore)))
    : fallback.scorecard.overallScore;

  const deterministicFloor = getDeterministicScoreFloor(stage1, fallback.scorecard.overallScore);
  const overallScore = Math.max(baseScore, deterministicFloor);
  const riskLabel = scoreToRiskLabel(overallScore);

  const findingsRaw = Array.isArray(parsed.findings) ? parsed.findings : [];
  let findings =
    findingsRaw.length > 0
      ? findingsRaw.map((item, idx) => {
        const obj = (item ?? {}) as Record<string, unknown>;
        return {
          id: String(obj.id || `llm-f-${idx + 1}`),
          title: String(obj.title || 'Tespit Edilen Risk'),
          severity: normalizeSeverity(obj.severity),
          category: String(obj.category || 'Genel'),
          description: String(obj.description || ''),
          evidence: String(obj.evidence || ''),
        };
      })
      : fallback.findings;

  if (deterministicFloor > 0) {
    const hasBreakingFinding = findings.some((f) =>
      /breaking|sözleşme|http metodu|endpoint/i.test(`${f.title} ${f.category}`)
    );
    const fallbackBreaking = fallback.findings.find((f) => f.id === 'f-api-breaking-change');
    if (!hasBreakingFinding && fallbackBreaking) {
      findings = [fallbackBreaking, ...findings];
    }
  }

  const countsRaw = (sc.counts ?? {}) as Record<string, unknown>;
  const counts = {
    critical: Number.isFinite(Number(countsRaw.critical))
      ? Math.max(0, Math.round(Number(countsRaw.critical)))
      : findings.filter((f) => f.severity === 'critical').length,
    high: Number.isFinite(Number(countsRaw.high))
      ? Math.max(0, Math.round(Number(countsRaw.high)))
      : findings.filter((f) => f.severity === 'high').length,
    medium: Number.isFinite(Number(countsRaw.medium))
      ? Math.max(0, Math.round(Number(countsRaw.medium)))
      : findings.filter((f) => f.severity === 'medium').length,
    low: Number.isFinite(Number(countsRaw.low))
      ? Math.max(0, Math.round(Number(countsRaw.low)))
      : findings.filter((f) => f.severity === 'low').length,
  };

  const impactRaw = Array.isArray(parsed.impactMap) ? parsed.impactMap : [];
  const impactMap =
    impactRaw.length > 0
      ? impactRaw.map((item, idx) => {
        const obj = (item ?? {}) as Record<string, unknown>;
        const chain = Array.isArray(obj.chain)
          ? obj.chain.map((c) => String(c)).filter(Boolean)
          : ['Değişiklik', 'Modül', 'Uygulama Akışı'];
        return {
          id: String(obj.id || `llm-imp-${idx + 1}`),
          severity: normalizeSeverity(obj.severity),
          chain: chain.length >= 2 ? chain : ['Değişiklik', 'Uygulama Akışı'],
          impactSummary: String(obj.impactSummary || ''),
        };
      })
      : fallback.impactMap;

  const whyRaw = Array.isArray(parsed.whyCouldBeWrong) ? parsed.whyCouldBeWrong : [];
  const whyCouldBeWrong =
    whyRaw.length > 0
      ? whyRaw.map((item, idx) => {
        const obj = (item ?? {}) as Record<string, unknown>;
        return {
          id: String(obj.id || `llm-unc-${idx + 1}`),
          title: String(obj.title || 'Belirsizlik Başlığı'),
          missingArtifact: String(obj.missingArtifact || 'Ek dosya / şema'),
          explanation: String(obj.explanation || ''),
        };
      })
      : fallback.whyCouldBeWrong;

  const testsRaw = Array.isArray(parsed.recommendedTests) ? parsed.recommendedTests : [];
  const recommendedTests: TestScenario[] =
    testsRaw.length > 0
      ? testsRaw.map((item, idx): TestScenario => {
        const obj = (item ?? {}) as Record<string, unknown>;
        const testType: TestScenario['testType'] =
          obj.testType === 'Birim' ||
            obj.testType === 'Entegrasyon' ||
            obj.testType === 'Güvenlik' ||
            obj.testType === 'E2E'
            ? obj.testType
            : 'Entegrasyon';
        const priority: TestScenario['priority'] =
          obj.priority === 'P0' || obj.priority === 'P1' || obj.priority === 'P2'
            ? obj.priority
            : 'P1';
        return {
          id: String(obj.id || `llm-t-${idx + 1}`),
          title: String(obj.title || 'Test Senaryosu'),
          testType,
          priority,
          target: String(obj.target || 'Hedef Modül'),
          scenario: String(obj.scenario || ''),
          expectedResult: String(obj.expectedResult || ''),
        };
      })
      : fallback.recommendedTests;

  const uncertaintyLevel =
    sc.uncertaintyLevel === 'Düşük' || sc.uncertaintyLevel === 'Orta' || sc.uncertaintyLevel === 'Yüksek'
      ? sc.uncertaintyLevel
      : fallback.scorecard.uncertaintyLevel;

  const recommendedTestCount = Number.isFinite(Number(sc.recommendedTestCount))
    ? Math.max(1, Math.round(Number(sc.recommendedTestCount)))
    : recommendedTests.length;

  const criticalWarning =
    deterministicFloor > 0 && sc.criticalWarning
      ? String(sc.criticalWarning)
      : deterministicFloor > 0
        ? fallback.scorecard.criticalWarning
        : String(sc.criticalWarning || fallback.scorecard.criticalWarning);

  return {
    mode: 'llm',
    providerLabel,
    scorecard: {
      overallScore,
      riskLabel,
      counts,
      recommendedTestCount,
      uncertaintyLevel,
      uncertaintyReason: String(sc.uncertaintyReason || fallback.scorecard.uncertaintyReason),
      criticalWarning,
    },
    findings,
    impactMap,
    whyCouldBeWrong,
    recommendedTests,
    durationMs,
  };
}

async function callGemini(apiKey: string, model: string, prompt: string): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(25000),
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: 'application/json',
      },
    }),
  });
  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    throw new Error(`Gemini HTTP ${res.status}: ${errBody.slice(0, 180)}`);
  }
  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error('Gemini boş yanıt döndürdü.');
  }
  return text;
}

async function callOpenAI(
  apiKey: string,
  model: string,
  baseUrl: string,
  prompt: string
): Promise<string> {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const res = await fetch(`${cleanBase}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    signal: AbortSignal.timeout(25000),
    body: JSON.stringify({
      model,
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: 'Yalnızca geçerli JSON döndür.' },
        { role: 'user', content: prompt },
      ],
    }),
  });
  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    throw new Error(`OpenAI HTTP ${res.status}: ${errBody.slice(0, 180)}`);
  }
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content;
  if (!text) {
    throw new Error('OpenAI boş yanıt döndürdü.');
  }
  return text;
}

async function callAnthropic(apiKey: string, model: string, prompt: string): Promise<string> {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    signal: AbortSignal.timeout(25000),
    body: JSON.stringify({
      model,
      max_tokens: 2200,
      temperature: 0.2,
      messages: [{ role: 'user', content: prompt }],
    }),
  });
  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    throw new Error(`Anthropic HTTP ${res.status}: ${errBody.slice(0, 180)}`);
  }
  const data = (await res.json()) as {
    content?: Array<{ type?: string; text?: string }>;
  };
  const text = data.content?.find((c) => c.type === 'text')?.text;
  if (!text) {
    throw new Error('Anthropic boş yanıt döndürdü.');
  }
  return text;
}

export async function generateRiskReport(
  rawCode: string,
  stage1: StaticAnalysisResult,
  llmConfig?: LlmConfigPayload
): Promise<RiskReportResult> {
  const fallbackReport = buildFallbackRiskReport(rawCode, stage1);

  if (llmConfig?.preferFallback) {
    return fallbackReport;
  }

  const runtime = getRuntimeStatus();
  const provider: LlmProvider = llmConfig?.provider || runtime.envConfiguredProvider || 'gemini';

  const apiKeyFromEnv =
    provider === 'gemini'
      ? process.env.GEMINI_API_KEY
      : provider === 'openai'
        ? process.env.OPENAI_API_KEY
        : process.env.ANTHROPIC_API_KEY;

  const activeApiKey = apiKeyFromEnv?.trim();

  if (!activeApiKey) {
    return fallbackReport;
  }

  const model = llmConfig?.model?.trim() || DEFAULT_MODELS[provider];
  const baseUrl = llmConfig?.baseUrl?.trim() || process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1';

  const start = performance.now();
  try {
    const prompt = buildPrompt(rawCode, stage1);
    let rawResponse = '';

    if (provider === 'gemini') {
      rawResponse = await callGemini(activeApiKey, model, prompt);
    } else if (provider === 'openai') {
      rawResponse = await callOpenAI(activeApiKey, model, baseUrl, prompt);
    } else {
      rawResponse = await callAnthropic(activeApiKey, model, prompt);
    }

    const parsedJson = extractJsonObject(rawResponse);
    const durationMs = Math.max(1, Math.round(performance.now() - start));
    const providerTitle =
      provider === 'gemini' ? 'Google Gemini' : provider === 'openai' ? 'OpenAI / Uyumlu' : 'Anthropic Claude';

    return normalizeLlmReport(parsedJson, stage1, `${providerTitle} (${model})`, durationMs, fallbackReport);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Bilinmeyen LLM hatası';
    return buildFallbackRiskReport(
      rawCode,
      stage1,
      `LLM bağlantısı başarısız olduğu için yedek motora geçildi (${message}).`
    );
  }
}