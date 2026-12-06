export type InputFormat = 'git-diff' | 'code';

export type SeverityLevel = 'critical' | 'high' | 'medium' | 'low';

export type ChangeKind = 'added' | 'removed' | 'context';

export type KeywordCategory =
  | 'auth'
  | 'token'
  | 'session'
  | 'database'
  | 'delete'
  | 'permission';

export type LlmProvider = 'gemini' | 'openai' | 'anthropic';

export interface FileDiffStat {
  path: string;
  added: number;
  removed: number;
  modified: number;
}

export interface LineStats {
  added: number;
  removed: number;
  modified: number;
  total: number;
}

export interface StaticImportItem {
  statement: string;
  module: string;
  line: number;
  changeType: ChangeKind;
}

export interface StaticSymbolItem {
  name: string;
  kind: 'function' | 'method' | 'class' | 'middleware' | 'route' | 'type';
  line: number;
  changeType: ChangeKind;
  signature: string;
}

export interface KeywordHitDetail {
  keyword: string;
  line: number;
  changeType: ChangeKind;
  snippet: string;
}

export interface CriticalKeywordMatch {
  category: KeywordCategory;
  categoryLabel: string;
  severity: SeverityLevel;
  keywords: string[];
  count: number;
  matches: KeywordHitDetail[];
}

export interface StaticAnalysisResult {
  inputFormat: InputFormat;
  detectedLanguages: string[];
  files: FileDiffStat[];
  lineStats: LineStats;
  imports: StaticImportItem[];
  symbols: StaticSymbolItem[];
  criticalMatches: CriticalKeywordMatch[];
  totalKeywordHits: number;
  riskSignals: string[];
  durationMs: number;
}

export interface RiskScorecard {
  overallScore: number;
  riskLabel: 'Düşük' | 'Orta' | 'Yüksek' | 'Kritik';
  counts: {
    critical: number;
    high: number;
    medium: number;
    low: number;
  };
  recommendedTestCount: number;
  uncertaintyLevel: 'Düşük' | 'Orta' | 'Yüksek';
  uncertaintyReason: string;
  criticalWarning: string;
}

export interface RiskFinding {
  id: string;
  title: string;
  severity: SeverityLevel;
  category: string;
  description: string;
  evidence: string;
}

export interface ImpactChain {
  id: string;
  severity: SeverityLevel;
  chain: string[];
  impactSummary: string;
}

export interface UncertaintyPoint {
  id: string;
  title: string;
  missingArtifact: string;
  explanation: string;
}

export interface TestScenario {
  id: string;
  title: string;
  testType: 'Birim' | 'Entegrasyon' | 'Güvenlik' | 'E2E';
  priority: 'P0' | 'P1' | 'P2';
  target: string;
  scenario: string;
  expectedResult: string;
}

export interface RiskReportResult {
  mode: 'llm' | 'fallback';
  providerLabel: string;
  fallbackReason?: string;
  scorecard: RiskScorecard;
  findings: RiskFinding[];
  impactMap: ImpactChain[];
  whyCouldBeWrong: UncertaintyPoint[];
  recommendedTests: TestScenario[];
  durationMs: number;
}

export interface LlmConfigPayload {
  provider?: LlmProvider;
  apiKey?: string;
  model?: string;
  baseUrl?: string;
  preferFallback?: boolean;
}

export interface AnalyzeRequest {
  code: string;
  llmConfig?: LlmConfigPayload;
}

export interface AnalyzeResponse {
  stage1: StaticAnalysisResult;
  stage2: RiskReportResult;
  analyzedAt: string;
}

export interface AnalysisHistoryItem {
  id: string;
  analyzedAt: string;
  inputFormat: InputFormat;
  overallScore: number;
  riskLabel: 'Düşük' | 'Orta' | 'Yüksek' | 'Kritik';
  mode: 'llm' | 'fallback';
  providerLabel: string;
  summary: string;
}

export interface SampleScenario {
  id: string;
  title: string;
  shortLabel: string;
  badge: string;
  description: string;
  code: string;
}

export interface RuntimeStatusResponse {
  envConfiguredProvider: LlmProvider | null;
  hasEnvApiKey: boolean;
  defaultModels: Record<LlmProvider, string>;
}