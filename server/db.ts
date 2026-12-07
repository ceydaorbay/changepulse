import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { AnalyzeResponse, AnalysisHistoryItem } from '../shared/types.js';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const HISTORY_FILE = path.join(DATA_DIR, 'analysis-history.json');
const MAX_STORED_RECORDS = 20;

interface StoredAnalysisEntry extends AnalysisHistoryItem {
    summaryReport: AnalyzeResponse;
}

function buildSanitizedSummaryResponse(response: AnalyzeResponse): AnalyzeResponse {
    const sanitizedStage1: AnalyzeResponse['stage1'] = {
        ...response.stage1,
        files: response.stage1.files.map((file) => ({ ...file })),
        imports: response.stage1.imports.map((imp) => ({ ...imp })),
        symbols: response.stage1.symbols.map((sym) => ({ ...sym })),
        criticalMatches: response.stage1.criticalMatches.map((match) => ({
            ...match,
            keywords: [...match.keywords],
            matches: match.matches.map((m) => ({
                ...m,
                snippet: '',
            })),
        })),
        riskSignals: [...response.stage1.riskSignals],
    };

    const sanitizedStage2: AnalyzeResponse['stage2'] = {
        ...response.stage2,
        scorecard: {
            ...response.stage2.scorecard,
            counts: { ...response.stage2.scorecard.counts },
        },
        findings: response.stage2.findings.map((f) => ({
            ...f,
            evidence: '',
        })),
        impactMap: response.stage2.impactMap.map((imp) => ({
            ...imp,
            chain: [...imp.chain],
        })),
        whyCouldBeWrong: response.stage2.whyCouldBeWrong.map((u) => ({ ...u })),
        recommendedTests: response.stage2.recommendedTests.map((t) => ({ ...t })),
    };

    return {
        stage1: sanitizedStage1,
        stage2: sanitizedStage2,
        analyzedAt: response.analyzedAt,
    };
}

function readAllEntries(): StoredAnalysisEntry[] {
    try {
        if (!fs.existsSync(HISTORY_FILE)) {
            return [];
        }
        const raw = fs.readFileSync(HISTORY_FILE, 'utf8');
        const parsed = JSON.parse(raw) as unknown;
        if (!Array.isArray(parsed)) {
            return [];
        }
        return (parsed as StoredAnalysisEntry[]).slice(0, MAX_STORED_RECORDS);
    } catch {
        return [];
    }
}

function writeAllEntries(entries: StoredAnalysisEntry[]): void {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tempFile = `${HISTORY_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tempFile, JSON.stringify(entries.slice(0, MAX_STORED_RECORDS), null, 2), 'utf8');
    fs.renameSync(tempFile, HISTORY_FILE);
}

export function saveAnalysisRecord(response: AnalyzeResponse, _codeSnippet?: string): AnalysisHistoryItem {
    const primaryFile = response.stage1.files[0]?.path;
    const summaryLabel = primaryFile
        ? `${primaryFile} (${response.stage1.inputFormat})`
        : `${response.stage1.inputFormat} Analizi`;

    const sanitizedReport = buildSanitizedSummaryResponse(response);

    const entry: StoredAnalysisEntry = {
        id: crypto.randomUUID(),
        analyzedAt: response.analyzedAt,
        inputFormat: response.stage1.inputFormat,
        overallScore: response.stage2.scorecard.overallScore,
        riskLabel: response.stage2.scorecard.riskLabel,
        mode: response.stage2.mode,
        providerLabel: response.stage2.providerLabel,
        summary: summaryLabel.slice(0, 120),
        summaryReport: sanitizedReport,
    };

    const current = readAllEntries();
    writeAllEntries([entry, ...current]);

    const { summaryReport: _ignored, ...publicItem } = entry;
    return publicItem;
}

export function listRecentAnalyses(limit = MAX_STORED_RECORDS): AnalysisHistoryItem[] {
    const safeLimit = Math.max(1, Math.min(MAX_STORED_RECORDS, Math.floor(limit)));
    return readAllEntries()
        .slice(0, safeLimit)
        .map(({ summaryReport: _ignored, ...item }) => item);
}

export function getAnalysisById(id: string): AnalyzeResponse | null {
    const found = readAllEntries().find((item) => item.id === id);
    return found ? found.summaryReport : null;
}