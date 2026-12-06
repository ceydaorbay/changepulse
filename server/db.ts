import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { AnalyzeResponse, AnalysisHistoryItem } from '../shared/types.js';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const HISTORY_FILE = path.join(DATA_DIR, 'analysis-history.json');
const MAX_STORED_RECORDS = 100;

interface StoredAnalysisEntry extends AnalysisHistoryItem {
    fullResult: AnalyzeResponse;
}

function readAllEntries(): StoredAnalysisEntry[] {
    try {
        if (!fs.existsSync(HISTORY_FILE)) {
            return [];
        }
        const raw = fs.readFileSync(HISTORY_FILE, 'utf8');
        const parsed = JSON.parse(raw) as unknown;
        return Array.isArray(parsed) ? (parsed as StoredAnalysisEntry[]) : [];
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

export function saveAnalysisRecord(response: AnalyzeResponse, codeSnippet: string): AnalysisHistoryItem {
    const cleanLine =
        codeSnippet
            .split(/\r?\n/)
            .map((l) => l.trim())
            .find((l) => l.length > 0 && !l.startsWith('diff --git') && !l.startsWith('@@')) ||
        'Kod / Diff Analizi';

    const entry: StoredAnalysisEntry = {
        id: crypto.randomUUID(),
        analyzedAt: response.analyzedAt,
        inputFormat: response.stage1.inputFormat,
        overallScore: response.stage2.scorecard.overallScore,
        riskLabel: response.stage2.scorecard.riskLabel,
        mode: response.stage2.mode,
        providerLabel: response.stage2.providerLabel,
        summary: cleanLine.slice(0, 120),
        fullResult: response,
    };

    const current = readAllEntries();
    writeAllEntries([entry, ...current]);

    const { fullResult: _ignored, ...publicItem } = entry;
    return publicItem;
}

export function listRecentAnalyses(limit = 20): AnalysisHistoryItem[] {
    const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
    return readAllEntries()
        .slice(0, safeLimit)
        .map(({ fullResult: _ignored, ...item }) => item);
}

export function getAnalysisById(id: string): AnalyzeResponse | null {
    const found = readAllEntries().find((item) => item.id === id);
    return found ? found.fullResult : null;
}