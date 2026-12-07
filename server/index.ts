import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { AnalyzeRequest, AnalyzeResponse } from '../shared/types.js';
import { runStaticPreAnalysis } from './analyzers/staticAnalyzer.js';
import { generateRiskReport, getRuntimeStatus } from './analyzers/llmReportEngine.js';
import { SAMPLE_SCENARIOS } from './samples/scenarios.js';
import { getAnalysisById, listRecentAnalyses, saveAnalysisRecord } from './db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const dailyUsageByIp = new Map<string, { dayKey: string; count: number }>();
let dailyGlobalUsage: { dayKey: string; count: number } = { dayKey: '', count: 0 };

function getUtcDayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function getClientIp(req: express.Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function consumeDailyGlobalCap(maxGlobalPerDay = Number(process.env.DAILY_GLOBAL_CAP) || 200): boolean {
  const dayKey = getUtcDayKey();
  if (dailyGlobalUsage.dayKey !== dayKey) {
    dailyGlobalUsage = { dayKey, count: 1 };
    return false;
  }

  if (dailyGlobalUsage.count >= maxGlobalPerDay) {
    return true;
  }

  dailyGlobalUsage.count += 1;
  return false;
}

function createAnalyzeRateLimiter(maxPerDay = Number(process.env.RATE_LIMIT_PER_DAY) || 30) {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const ip = getClientIp(req);
    const dayKey = getUtcDayKey();
    const current = dailyUsageByIp.get(ip);

    if (!current || current.dayKey !== dayKey) {
      dailyUsageByIp.set(ip, { dayKey, count: 1 });
      next();
      return;
    }

    if (current.count >= maxPerDay) {
      res.status(429).json({
        error: `Günlük analiz kotasına (${maxPerDay}/gün) ulaşıldı. Lütfen yarın tekrar deneyin veya yedek modu kullanın.`,
      });
      return;
    }

    current.count += 1;
    next();
  };
}

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  const analyzeRateLimiter = createAnalyzeRateLimiter();

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'ChangePulse API' });
  });

  app.get('/api/status', (_req, res) => {
    res.json(getRuntimeStatus());
  });

  app.get('/api/samples', (_req, res) => {
    res.json({ samples: SAMPLE_SCENARIOS });
  });

  app.get('/api/history', (req, res) => {
    const rawLimit = Number(req.query.limit);
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(20, Math.floor(rawLimit)) : 20;
    res.json({ items: listRecentAnalyses(limit) });
  });

  app.get('/api/history/:id', (req, res) => {
    const record = getAnalysisById(req.params.id);
    if (!record) {
      res.status(404).json({ error: 'Kayıt bulunamadı.' });
      return;
    }
    res.json(record);
  });

  app.post('/api/analyze', analyzeRateLimiter, async (req, res) => {
    const body = (req.body ?? {}) as Partial<AnalyzeRequest>;
    const code = typeof body.code === 'string' ? body.code : '';

    if (!code.trim()) {
      res.status(400).json({
        error: 'Lütfen analiz edilecek kod veya git diff içeriği girin.',
      });
      return;
    }

    if (code.length > 200_000) {
      res.status(400).json({
        error: 'Girdi boyutu çok büyük (maksimum 200.000 karakter).',
      });
      return;
    }

    try {
      const globalCapReached = consumeDailyGlobalCap();
      const stage1 = runStaticPreAnalysis(code);
      const effectiveConfig = globalCapReached
        ? { ...(body.llmConfig ?? {}), preferFallback: true }
        : body.llmConfig;
      const stage2 = await generateRiskReport(code, stage1, effectiveConfig);

      const response: AnalyzeResponse = {
        stage1,
        stage2,
        analyzedAt: new Date().toISOString(),
      };
      saveAnalysisRecord(response, code);
      res.json(response);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Analiz sırasında beklenmeyen bir hata oluştu.';
      res.status(500).json({ error: msg });
    }
  });

  // Serve built frontend in production when dist exists
  const distDir = path.resolve(__dirname, '../../dist');
  const distDirAlt = path.resolve(__dirname, '../dist');
  const staticDir = fs.existsSync(distDir) ? distDir : fs.existsSync(distDirAlt) ? distDirAlt : null;

  if (staticDir) {
    app.use(express.static(staticDir));
    app.get(/^(?!\/api).*/, (_req, res) => {
      res.sendFile(path.join(staticDir, 'index.html'));
    });
  }

  return app;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  const port = Number(process.env.PORT) || 3001;
  const app = createApp();
  app.listen(port, () => {
    console.log(`ChangePulse API çalışıyor: http://localhost:${port}`);
  });
}