import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { runStaticPreAnalysis } from '../analyzers/staticAnalyzer.js';
import { buildFallbackRiskReport } from '../analyzers/fallbackReportEngine.js';
import { generateRiskReport } from '../analyzers/llmReportEngine.js';
import { SAMPLE_SCENARIOS } from '../samples/scenarios.js';
import { getAnalysisById, listRecentAnalyses, saveAnalysisRecord } from '../db.js';

test('Stage 1 extracts git diff line counts, imports, symbols, and critical keywords for Auth/JWT scenario', () => {
  const authSample = SAMPLE_SCENARIOS.find((s) => s.id === 'auth-jwt');
  assert.ok(authSample, 'auth-jwt sample must exist');

  const stage1 = runStaticPreAnalysis(authSample.code);
  assert.equal(stage1.inputFormat, 'git-diff');
  assert.ok(stage1.lineStats.added > 0, 'added lines should be > 0');
  assert.ok(stage1.lineStats.removed > 0, 'removed lines should be > 0');
  assert.ok(stage1.lineStats.modified > 0, 'modified lines should be > 0');
  assert.ok(stage1.imports.some((i) => i.module === 'jsonwebtoken'));
  assert.ok(stage1.symbols.some((s) => s.name === 'verifyAuthToken'));
  assert.ok(stage1.symbols.some((s) => s.name === 'attachSessionCookie'));
  assert.ok(stage1.criticalMatches.some((c) => c.category === 'token'));
  assert.ok(stage1.criticalMatches.some((c) => c.category === 'session'));
  assert.ok(stage1.riskSignals.length > 0);
});

test('Stage 1 handles raw code snippets without git diff headers', () => {
  const rawCode = `
import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

export async function purgeUsers(role: string) {
  return prisma.$executeRawUnsafe(\`DELETE FROM users WHERE role = '\${role}'\`);
}
`;
  const stage1 = runStaticPreAnalysis(rawCode);
  assert.equal(stage1.inputFormat, 'code');
  assert.ok(stage1.imports.some((i) => i.module === '@prisma/client'));
  assert.ok(stage1.symbols.some((s) => s.name === 'purgeUsers'));
  assert.ok(stage1.criticalMatches.some((c) => c.category === 'delete'));
  assert.ok(stage1.criticalMatches.some((c) => c.category === 'database'));
});

test('Stage 2 fallback generates complete risk scorecard, impact map, uncertainty list, and tests for all 3 scenarios', () => {
  for (const scenario of SAMPLE_SCENARIOS) {
    const stage1 = runStaticPreAnalysis(scenario.code);
    const stage2 = buildFallbackRiskReport(scenario.code, stage1);

    assert.equal(stage2.mode, 'fallback');
    assert.ok(stage2.scorecard.overallScore >= 50 && stage2.scorecard.overallScore <= 100, `${scenario.id} should score high risk`);
    assert.ok(stage2.scorecard.criticalWarning.length > 15);
    assert.ok(stage2.scorecard.recommendedTestCount >= 3);
    assert.ok(stage2.impactMap.length >= 1);
    assert.ok(stage2.impactMap[0].chain.length >= 2);
    assert.ok(stage2.whyCouldBeWrong.length >= 2);
    assert.ok(stage2.recommendedTests.length >= 2);
  }
});

test('generateRiskReport gracefully returns fallback report when no API key is provided', async () => {
  const sample = SAMPLE_SCENARIOS[1];
  const stage1 = runStaticPreAnalysis(sample.code);
  const stage2 = await generateRiskReport(sample.code, stage1, { preferFallback: true });
  assert.equal(stage2.mode, 'fallback');
  assert.ok(stage2.scorecard.counts.critical >= 1);
});

test('Breaking change scenario preserves deterministic floor score and risk label consistency', () => {
  const breakingSample = SAMPLE_SCENARIOS.find((s) => s.id === 'api-breaking');
  assert.ok(breakingSample, 'api-breaking sample must exist');

  const stage1 = runStaticPreAnalysis(breakingSample.code);
  const stage2 = buildFallbackRiskReport(breakingSample.code, stage1);

  assert.ok(stage2.scorecard.overallScore >= 55);
  assert.ok(stage2.scorecard.riskLabel === 'Yüksek' || stage2.scorecard.riskLabel === 'Kritik');
});

test('Analysis history persistence saves and retrieves records cleanly', () => {
  const historyFile = path.resolve(process.cwd(), 'data', 'analysis-history.json');
  const sample = SAMPLE_SCENARIOS[0];
  const stage1 = runStaticPreAnalysis(sample.code);
  const stage2 = buildFallbackRiskReport(sample.code, stage1);

  const saved = saveAnalysisRecord(
    {
      stage1,
      stage2,
      analyzedAt: new Date().toISOString(),
    },
    sample.code
  );

  const recent = listRecentAnalyses(5);
  assert.ok(recent.some((item) => item.id === saved.id));

  const fetched = getAnalysisById(saved.id);
  assert.ok(fetched);
  assert.equal(fetched.stage2.scorecard.overallScore, stage2.scorecard.overallScore);

  if (fs.existsSync(historyFile)) {
    fs.unlinkSync(historyFile);
  }
});

test('generateRiskReport falls back cleanly when LLM returns malformed JSON', async () => {
  const sample = SAMPLE_SCENARIOS[0];
  const stage1 = runStaticPreAnalysis(sample.code);
  const originalFetch = globalThis.fetch;
  const originalGeminiKey = process.env.GEMINI_API_KEY;

  process.env.GEMINI_API_KEY = 'test-key-malformed-json';
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        candidates: [{ content: { parts: [{ text: '{ bozuk json :: eksik alan' }] } }],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )) as typeof fetch;

  try {
    const stage2 = await generateRiskReport(sample.code, stage1, {
      provider: 'gemini',
      preferFallback: false,
    });
    assert.equal(stage2.mode, 'fallback');
    assert.ok(stage2.scorecard.overallScore >= 0 && stage2.scorecard.overallScore <= 100);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalGeminiKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = originalGeminiKey;
    }
  }
});

test('generateRiskReport falls back cleanly on timeout or network error', async () => {
  const sample = SAMPLE_SCENARIOS[1];
  const stage1 = runStaticPreAnalysis(sample.code);
  const originalFetch = globalThis.fetch;
  const originalGeminiKey = process.env.GEMINI_API_KEY;

  process.env.GEMINI_API_KEY = 'test-key-timeout';
  globalThis.fetch = (async () => {
    const err = new Error('Request timed out');
    err.name = 'AbortError';
    throw err;
  }) as typeof fetch;

  try {
    const stage2 = await generateRiskReport(sample.code, stage1, {
      provider: 'gemini',
      preferFallback: false,
    });
    assert.equal(stage2.mode, 'fallback');
    assert.ok(stage2.scorecard.recommendedTestCount >= 2);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalGeminiKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = originalGeminiKey;
    }
  }
});