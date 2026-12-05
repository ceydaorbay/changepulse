import type {
  ChangeKind,
  CriticalKeywordMatch,
  FileDiffStat,
  InputFormat,
  KeywordCategory,
  KeywordHitDetail,
  SeverityLevel,
  StaticAnalysisResult,
  StaticImportItem,
  StaticSymbolItem,
} from '../../shared/types.js';

interface ParsedLine {
  lineNumber: number;
  changeType: ChangeKind;
  content: string;
  filePath: string;
}

interface CategoryRule {
  category: KeywordCategory;
  categoryLabel: string;
  severity: SeverityLevel;
  patterns: RegExp[];
}

const KEYWORD_RULES: CategoryRule[] = [
  {
    category: 'auth',
    categoryLabel: 'Kimlik Doğrulama (Auth)',
    severity: 'critical',
    patterns: [
      /\b(auth|authenticate|authentication|login|logout|signin|signup|password|passwd|credential|credentials|oauth|oidc|sso|mfa|2fa|bcrypt|argon2|hashPassword|comparePassword)\b/gi,
    ],
  },
  {
    category: 'token',
    categoryLabel: 'Token / JWT / İmza',
    severity: 'critical',
    patterns: [
      /\b(token|jwt|jsonwebtoken|bearer|refresh_?token|access_?token|secret|signing|verify|decode|signature|api_?key|jwk|jwks)\b/gi,
    ],
  },
  {
    category: 'session',
    categoryLabel: 'Oturum (Session / Cookie)',
    severity: 'high',
    patterns: [
      /\b(session|session_?id|cookie|cookies|httponly|samesite|csrf|xsrf|maxage|expires|revoke|invalidate)\b/gi,
      /set-cookie/gi,
    ],
  },
  {
    category: 'database',
    categoryLabel: 'Veritabanı / Sorgu (Database)',
    severity: 'high',
    patterns: [
      /\b(database|db|sql|select|insert|update|prisma|mongoose|sequelize|typeorm|knex|drizzle|pool|transaction|commit|rollback|execute|rawQuery|queryRaw)\b/gi,
      /\b(?:db|prisma|mongoose|sequelize|typeorm|knex|drizzle|tx|client|repo|repository)\s*\.\s*(?:query|find|findOne|findMany|findUnique|create|update|delete|upsert|aggregate)\b/gi,
    ],
  },
  {
    category: 'delete',
    categoryLabel: 'Silme / Yıkıcı İşlem (Delete)',
    severity: 'critical',
    patterns: [
      /\b(delete|deleteOne|deleteMany|findByIdAndDelete|destroy|remove|drop|truncate|purge|erase|unlink|softDelete|hardDelete)\b/gi,
    ],
  },
  {
    category: 'permission',
    categoryLabel: 'Yetki / Rol Kontrolü (Permission)',
    severity: 'critical',
    patterns: [
      /\b(permission|permissions|role|roles|rbac|acl|admin|isAdmin|superuser|authorize|authorization|policy|scope|scopes|guard|canActivate|privilege|tenant|ownership)\b/gi,
    ],
  },
];

const CONTROL_FLOW_KEYWORDS = new Set([
  'if',
  'else',
  'for',
  'while',
  'switch',
  'catch',
  'return',
  'throw',
  'new',
  'await',
  'typeof',
  'delete',
  'super',
  'constructor',
]);

export function detectInputFormat(rawInput: string): InputFormat {
  const lines = rawInput.split(/\r?\n/);
  const hasDiffHeader = lines.some(
    (l) =>
      l.startsWith('diff --git ') ||
      l.startsWith('@@ ') ||
      (l.startsWith('--- ') && lines.some((x) => x.startsWith('+++ ')))
  );
  if (hasDiffHeader) {
    return 'git-diff';
  }
  const diffPrefixedCount = lines.filter((l) => /^[+-][^+-]/.test(l)).length;
  if (diffPrefixedCount >= 3) {
    return 'git-diff';
  }
  return 'code';
}

function detectLanguages(lines: ParsedLine[], files: FileDiffStat[]): string[] {
  const langs = new Set<string>();

  for (const file of files) {
    const p = file.path.toLowerCase();
    if (p.endsWith('.ts') || p.endsWith('.tsx')) langs.add('TypeScript');
    else if (p.endsWith('.js') || p.endsWith('.jsx') || p.endsWith('.mjs')) langs.add('JavaScript');
    else if (p.endsWith('.py')) langs.add('Python');
    else if (p.endsWith('.sql')) langs.add('SQL');
    else if (p.endsWith('.go')) langs.add('Go');
    else if (p.endsWith('.java')) langs.add('Java');
    else if (p.endsWith('.cs')) langs.add('C#');
    else if (p.endsWith('.rs')) langs.add('Rust');
    else if (p.endsWith('.php')) langs.add('PHP');
  }

  const fullText = lines.map((l) => l.content).join('\n');
  if (langs.size === 0) {
    if (/\b(interface|type\s+\w+\s*=|:\s*(string|number|boolean|Promise<))\b/.test(fullText)) {
      langs.add('TypeScript');
    } else if (/\b(const|let|var|require\(|import\s+.*from|=>)\b/.test(fullText)) {
      langs.add('JavaScript');
    }
    if (/\b(def\s+\w+\(|elif\b|from\s+[\w.]+\s+import)\b/.test(fullText)) {
      langs.add('Python');
    }
    if (/\b(SELECT|INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM|DROP\s+TABLE|ALTER\s+TABLE)\b/i.test(fullText)) {
      langs.add('SQL');
    }
    if (/\bfunc\s+(\([^)]+\)\s*)?\w+\(/.test(fullText) && /\bpackage\s+\w+/.test(fullText)) {
      langs.add('Go');
    }
  }

  if (langs.size === 0) {
    langs.add('Genel Kod / Metin');
  }

  return Array.from(langs);
}

function parseDiffAndLines(rawInput: string, format: InputFormat): {
  parsedLines: ParsedLine[];
  files: FileDiffStat[];
  lineStats: { added: number; removed: number; modified: number; total: number };
} {
  const rawLines = rawInput.split(/\r?\n/);

  if (format === 'code') {
    const parsedLines: ParsedLine[] = rawLines.map((content, idx) => ({
      lineNumber: idx + 1,
      changeType: 'context',
      content,
      filePath: 'snippet',
    }));
    const nonEmptyCount = rawLines.filter((l) => l.trim().length > 0).length;
    return {
      parsedLines,
      files: [{ path: 'yapıştırılan-kod', added: nonEmptyCount, removed: 0, modified: 0 }],
      lineStats: {
        added: nonEmptyCount,
        removed: 0,
        modified: 0,
        total: rawLines.length,
      },
    };
  }

  const parsedLines: ParsedLine[] = [];
  const fileMap = new Map<string, FileDiffStat>();
  let currentFile = 'bilinmeyen-dosya';
  let currentNewLine = 1;
  let currentOldLine = 1;
  let inHunk = false;

  let added = 0;
  let removed = 0;
  let modified = 0;

  let pendingRemovedBlock = 0;
  let pendingAddedBlock = 0;

  const ensureFile = (path: string): FileDiffStat => {
    const existing = fileMap.get(path);
    if (existing) return existing;
    const created: FileDiffStat = { path, added: 0, removed: 0, modified: 0 };
    fileMap.set(path, created);
    return created;
  };

  const flushPendingBlock = () => {
    if (pendingRemovedBlock > 0 && pendingAddedBlock > 0) {
      const paired = Math.min(pendingRemovedBlock, pendingAddedBlock);
      modified += paired;
      const stat = ensureFile(currentFile);
      stat.modified += paired;
    }
    pendingRemovedBlock = 0;
    pendingAddedBlock = 0;
  };

  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i];

    if (line.startsWith('diff --git ')) {
      flushPendingBlock();
      inHunk = false;
      const match = line.match(/diff --git a\/(.+?)\s+b\/(.+)/);
      if (match) {
        currentFile = match[2];
        ensureFile(currentFile);
      }
      continue;
    }

    if (line.startsWith('--- ')) {
      flushPendingBlock();
      continue;
    }

    if (line.startsWith('+++ ')) {
      flushPendingBlock();
      const target = line.slice(4).trim().replace(/^b\//, '');
      if (target && target !== '/dev/null') {
        currentFile = target;
        ensureFile(currentFile);
      }
      continue;
    }

    if (line.startsWith('index ') || line.startsWith('new file mode') || line.startsWith('deleted file mode')) {
      continue;
    }

    const hunkMatch = line.match(/^@@\s+-(\d+)(?:,\d+)?\s+\+(\d+)(?:,\d+)?\s+@@(.*)$/);
    if (hunkMatch) {
      flushPendingBlock();
      inHunk = true;
      currentOldLine = Number(hunkMatch[1]);
      currentNewLine = Number(hunkMatch[2]);
      if (hunkMatch[3]?.trim()) {
        parsedLines.push({
          lineNumber: currentNewLine,
          changeType: 'context',
          content: hunkMatch[3].trim(),
          filePath: currentFile,
        });
      }
      continue;
    }

    if (line.startsWith('\\ No newline at end of file')) {
      continue;
    }

    if (line.startsWith('+') && !line.startsWith('+++')) {
      pendingAddedBlock++;
      added++;
      const stat = ensureFile(currentFile);
      stat.added++;
      parsedLines.push({
        lineNumber: inHunk ? currentNewLine++ : i + 1,
        changeType: 'added',
        content: line.slice(1),
        filePath: currentFile,
      });
      continue;
    }

    if (line.startsWith('-') && !line.startsWith('---')) {
      if (pendingAddedBlock > 0) {
        flushPendingBlock();
      }
      pendingRemovedBlock++;
      removed++;
      const stat = ensureFile(currentFile);
      stat.removed++;
      parsedLines.push({
        lineNumber: inHunk ? currentOldLine++ : i + 1,
        changeType: 'removed',
        content: line.slice(1),
        filePath: currentFile,
      });
      continue;
    }

    flushPendingBlock();
    const content = line.startsWith(' ') ? line.slice(1) : line;
    parsedLines.push({
      lineNumber: inHunk ? currentNewLine++ : i + 1,
      changeType: 'context',
      content,
      filePath: currentFile,
    });
    if (inHunk) {
      currentOldLine++;
    }
  }

  flushPendingBlock();

  const files = Array.from(fileMap.values());
  if (files.length === 0) {
    files.push({ path: 'diff-girdisi', added, removed, modified });
  }

  return {
    parsedLines,
    files,
    lineStats: {
      added,
      removed,
      modified,
      total: parsedLines.length,
    },
  };
}

function extractImports(lines: ParsedLine[]): StaticImportItem[] {
  const imports: StaticImportItem[] = [];
  const seen = new Set<string>();

  const addImport = (statement: string, module: string, line: number, changeType: ChangeKind) => {
    const cleanStmt = statement.trim();
    const cleanMod = module.trim();
    if (!cleanMod) return;
    const key = `${cleanMod}:${line}:${changeType}`;
    if (seen.has(key)) return;
    seen.add(key);
    imports.push({
      statement: cleanStmt,
      module: cleanMod,
      line,
      changeType,
    });
  };

  for (let i = 0; i < lines.length; i++) {
    const { content, lineNumber, changeType } = lines[i];
    const trimmed = content.trim();
    if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('#')) continue;

    const esImport = trimmed.match(/^import\s+(?:type\s+)?(?:[\s\S]+?\s+from\s+)?['"]([^'"]+)['"]/);
    if (esImport) {
      addImport(trimmed, esImport[1], lineNumber, changeType);
      continue;
    }

    if (/^import\s+(?:type\s+)?\{/.test(trimmed) && !trimmed.includes('from')) {
      let combined = trimmed;
      let j = i + 1;
      while (j < lines.length && j <= i + 12) {
        const nextTrimmed = lines[j].content.trim();
        combined += ' ' + nextTrimmed;
        const fromMatch = nextTrimmed.match(/\}\s*from\s*['"]([^'"]+)['"]/);
        if (fromMatch) {
          addImport(combined, fromMatch[1], lineNumber, changeType);
          break;
        }
        j++;
      }
      continue;
    }

    const reqRegex = /\b(?:require|import)\(\s*['"]([^'"]+)['"]\s*\)/g;
    let reqMatch: RegExpExecArray | null;
    while ((reqMatch = reqRegex.exec(trimmed)) !== null) {
      addImport(trimmed, reqMatch[1], lineNumber, changeType);
    }

    const pyFrom = trimmed.match(/^from\s+([\w.]+)\s+import\s+(.+)/);
    if (pyFrom) {
      addImport(trimmed, pyFrom[1], lineNumber, changeType);
      continue;
    }

    const genericImport = trimmed.match(/^import\s+["']?([\w./:@-]+)["']?/);
    if (genericImport && !trimmed.includes('(')) {
      addImport(trimmed, genericImport[1], lineNumber, changeType);
      continue;
    }

    const usingMatch = trimmed.match(/^(?:using|use)\s+([\w.:\\]+)\s*;/);
    if (usingMatch) {
      addImport(trimmed, usingMatch[1], lineNumber, changeType);
    }
  }

  return imports;
}

function extractSymbols(lines: ParsedLine[]): StaticSymbolItem[] {
  const symbols: StaticSymbolItem[] = [];
  const seen = new Set<string>();

  const addSymbol = (
    name: string,
    kind: StaticSymbolItem['kind'],
    line: number,
    changeType: ChangeKind,
    signature: string
  ) => {
    if (!name || CONTROL_FLOW_KEYWORDS.has(name)) return;
    const key = `${kind}:${name}:${changeType}`;
    if (seen.has(key)) return;
    seen.add(key);
    symbols.push({
      name,
      kind,
      line,
      changeType,
      signature: signature.trim().slice(0, 110),
    });
  };

  for (const { content, lineNumber, changeType } of lines) {
    const trimmed = content.trim();
    if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('#')) {
      continue;
    }

    const routeMatch = trimmed.match(
      /^(?:app|router|server)\.(get|post|put|patch|delete|use|all)\(\s*['"`]([^'"`]+)['"`]/i
    );
    if (routeMatch) {
      const method = routeMatch[1].toUpperCase();
      const routePath = routeMatch[2];
      addSymbol(
        `${method} ${routePath}`,
        method === 'USE' ? 'middleware' : 'route',
        lineNumber,
        changeType,
        trimmed
      );
      continue;
    }

    const classMatch = trimmed.match(
      /^(?:export\s+(?:default\s+)?)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/
    );
    if (classMatch) {
      addSymbol(classMatch[1], 'class', lineNumber, changeType, trimmed);
      continue;
    }

    const typeMatch = trimmed.match(/^(?:export\s+)?(?:interface|type)\s+([A-Za-z_$][\w$]*)/);
    if (typeMatch) {
      addSymbol(typeMatch[1], 'type', lineNumber, changeType, trimmed);
      continue;
    }

    const fnMatch = trimmed.match(
      /^(?:export\s+(?:default\s+)?)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)\s*\(/
    );
    if (fnMatch) {
      const kind = /middleware|guard|auth|authorize/i.test(fnMatch[1]) ? 'middleware' : 'function';
      addSymbol(fnMatch[1], kind, lineNumber, changeType, trimmed);
      continue;
    }

    const arrowMatch = trimmed.match(
      /^(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:async\s+)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/
    );
    if (arrowMatch) {
      const kind = /middleware|guard|auth|authorize/i.test(arrowMatch[1]) ? 'middleware' : 'function';
      addSymbol(arrowMatch[1], kind, lineNumber, changeType, trimmed);
      continue;
    }

    const pyDef = trimmed.match(/^(?:async\s+)?def\s+([A-Za-z_]\w*)\s*\(/);
    if (pyDef) {
      addSymbol(pyDef[1], 'function', lineNumber, changeType, trimmed);
      continue;
    }

    const goFunc = trimmed.match(/^func\s+(?:\([^)]+\)\s*)?([A-Za-z_]\w*)\s*\(/);
    if (goFunc) {
      addSymbol(goFunc[1], 'function', lineNumber, changeType, trimmed);
      continue;
    }

    const methodMatch = trimmed.match(
      /^(?:(?:public|private|protected|static|override|async)\s+)+([A-Za-z_$][\w$]*)\s*\([^;]*\)\s*(?::\s*[\w<>[\]| ]+\s*)?\{/
    );
    if (methodMatch) {
      addSymbol(methodMatch[1], 'method', lineNumber, changeType, trimmed);
      continue;
    }

    const plainMethodMatch = trimmed.match(
      /^(?:async\s+)?([A-Za-z_$][\w$]*)\s*\([^)]*\)\s*(?::\s*[\w<>[\]| ]+\s*)?\{$/
    );
    if (plainMethodMatch && !trimmed.includes('=>')) {
      addSymbol(plainMethodMatch[1], 'method', lineNumber, changeType, trimmed);
    }
  }

  return symbols;
}

function extractCriticalKeywords(lines: ParsedLine[]): {
  criticalMatches: CriticalKeywordMatch[];
  totalKeywordHits: number;
} {
  const results: CriticalKeywordMatch[] = [];
  let totalKeywordHits = 0;

  for (const rule of KEYWORD_RULES) {
    const matchedKeywords = new Set<string>();
    const hits: KeywordHitDetail[] = [];

    for (const line of lines) {
      const text = line.content;
      if (!text.trim()) continue;

      let lineMatched = false;
      for (const pattern of rule.patterns) {
        pattern.lastIndex = 0;
        let m: RegExpExecArray | null;
        while ((m = pattern.exec(text)) !== null) {
          const word = m[0].toLowerCase();
          matchedKeywords.add(word);
          if (!lineMatched) {
            hits.push({
              keyword: m[0],
              line: line.lineNumber,
              changeType: line.changeType,
              snippet: text.trim().slice(0, 120),
            });
            lineMatched = true;
          }
          totalKeywordHits++;
        }
      }
    }

    if (hits.length > 0) {
      results.push({
        category: rule.category,
        categoryLabel: rule.categoryLabel,
        severity: rule.severity,
        keywords: Array.from(matchedKeywords).sort(),
        count: hits.length,
        matches: hits.slice(0, 25),
      });
    }
  }

  return { criticalMatches: results, totalKeywordHits };
}

function detectHttpMethodBreakingChanges(lines: ParsedLine[]): string[] {
  const findings: string[] = [];
  const routeRegex = /\b(?:app|router|server)\.(get|post|put|patch|delete|all)\s*\(\s*['"`]([^'"`]+)['"`]/i;

  const removedRoutes: Array<{ method: string; path: string }> = [];
  const addedRoutes: Array<{ method: string; path: string }> = [];

  for (const line of lines) {
    if (line.changeType !== 'removed' && line.changeType !== 'added') continue;
    const match = line.content.match(routeRegex);
    if (!match) continue;
    const entry = { method: match[1].toUpperCase(), path: match[2] };
    if (line.changeType === 'removed') removedRoutes.push(entry);
    if (line.changeType === 'added') addedRoutes.push(entry);
  }

  for (const rem of removedRoutes) {
    const matchingPathAdded = addedRoutes.filter(
      (add) => add.path === rem.path && add.method !== rem.method
    );
    if (matchingPathAdded.length > 0) {
      for (const add of matchingPathAdded) {
        findings.push(
          `Breaking Change: "${rem.path}" endpoint'inin HTTP metodu ${rem.method} -> ${add.method} olarak değiştirilmiş; mevcut istemciler kırılabilir.`
        );
      }
    } else if (!addedRoutes.some((add) => add.path === rem.path && add.method === rem.method)) {
      findings.push(
        `API Breaking Change: "${rem.method} ${rem.path}" endpoint tanımı kaldırılmış veya değiştirilmiş görünüyor.`
      );
    }
  }

  const removedText = lines
    .filter((l) => l.changeType === 'removed')
    .map((l) => l.content)
    .join('\n');
  const addedText = lines
    .filter((l) => l.changeType === 'added')
    .map((l) => l.content)
    .join('\n');

  if (/\breq\.query\b/.test(removedText) && /\breq\.body\b/.test(addedText)) {
    findings.push(
      'Girdi taşıma kırılması: İstek parametreleri `req.query` üzerinden alınırken `req.body` yapısına taşınmış; istemci istek gövdeleri uyumsuz kalabilir.'
    );
  }

  return findings;
}

function detectDeterministicSignals(
  lines: ParsedLine[],
  criticalMatches: CriticalKeywordMatch[]
): string[] {
  const signals: string[] = [...detectHttpMethodBreakingChanges(lines)];

  const addedLines = lines.filter((l) => l.changeType === 'added' || l.changeType === 'context');
  const removedLines = lines.filter((l) => l.changeType === 'removed');

  const addedText = addedLines.map((l) => l.content).join('\n');
  const removedText = removedLines.map((l) => l.content).join('\n');

  if (/\bjwt\.verify\b|\bverifyToken\b|\brequireAuth\b/i.test(removedText) && !/\bjwt\.verify\b/i.test(addedText)) {
    signals.push('Kaldırılan satırlarda token/kimlik doğrulama çağrısı (verify/requireAuth) silinmiş görünüyor.');
  }

  if (/\bjwt\.decode\b/i.test(addedText)) {
    signals.push('İmza doğrulaması yapmayan `jwt.decode` kullanımı tespit edildi.');
  }

  if (
    /['"`](?:dev-secret|fallback-secret|secret|changeme|123456|default-key)['"`]/i.test(addedText) ||
    (/\|\|\s*['"`][^'"`]{3,}['"`]/.test(addedText) && /secret|jwt|key/i.test(addedText))
  ) {
    signals.push('Gizli anahtar (secret) için zayıf veya sabit kodlanmış (hardcoded) fallback değeri tespit edildi.');
  }

  if (/(?:DELETE\s+FROM|DROP\s+TABLE|TRUNCATE\s+TABLE)/i.test(addedText) && !/\bWHERE\b/i.test(addedText)) {
    signals.push('WHERE koşulu içermeyen yıkıcı SQL (DELETE/DROP/TRUNCATE) ifadesi tespit edildi.');
  }

  if (
    /(?:SELECT|DELETE|UPDATE|INSERT)[^;\n]*\$\{[^}]+\}/i.test(addedText) ||
    /(?:SELECT|DELETE|UPDATE|INSERT)[^;\n]*\+\s*(?:req\.|user|id|input)/i.test(addedText)
  ) {
    signals.push('SQL sorgusu içinde string birleştirme / template interpolation (SQL Injection riski) tespit edildi.');
  }

  if (/\b(deleteMany|destroy|remove|delete)\s*\(\s*\{?\s*\}\s*\)/i.test(addedText)) {
    signals.push('Boş filtre nesnesi ile toplu silme çağrısı tespit edildi.');
  }

  if (/\bhttpOnly\s*:\s*false\b|\bsecure\s*:\s*false\b|sameSite\s*:\s*['"]none['"]/i.test(addedText)) {
    signals.push('Cookie güvenlik bayraklarında (httpOnly / secure / sameSite) zayıflatma tespit edildi.');
  }

  if (/\bevery\s*\(/i.test(removedText) && /\bsome\s*\(/i.test(addedText)) {
    signals.push('Yetki/koşul kontrolü `every()` yerine `some()` ile gevşetilmiş görünüyor.');
  }

  if (/\bignoreExpiration\s*:\s*true\b/i.test(addedText)) {
    signals.push('JWT doğrulamasında `ignoreExpiration: true` bayrağı tespit edildi.');
  }

  if (/\btenantId\b|\borgId\b|\buserId\b/i.test(removedText) && criticalMatches.some((c) => c.category === 'permission' || c.category === 'delete')) {
    signals.push('Kaldırılan satırlarda kullanıcı/kiracı (tenantId/userId) sahiplik filtresi çıkarılmış olabilir.');
  }

  if (signals.length === 0 && criticalMatches.length > 0) {
    signals.push(
      `Kritik etki alanlarında (${criticalMatches.map((c) => c.category).join(', ')}) doğrudan değişiklik veya kullanım tespit edildi.`
    );
  }

  return signals;
}

export function runStaticPreAnalysis(rawInput: string): StaticAnalysisResult {
  const start = performance.now();
  const normalized = rawInput.trim();
  const inputFormat = detectInputFormat(normalized);
  const { parsedLines, files, lineStats } = parseDiffAndLines(normalized, inputFormat);
  const detectedLanguages = detectLanguages(parsedLines, files);
  const imports = extractImports(parsedLines);
  const symbols = extractSymbols(parsedLines);
  const { criticalMatches, totalKeywordHits } = extractCriticalKeywords(parsedLines);
  const riskSignals = detectDeterministicSignals(parsedLines, criticalMatches);

  return {
    inputFormat,
    detectedLanguages,
    files,
    lineStats,
    imports,
    symbols,
    criticalMatches,
    totalKeywordHits,
    riskSignals,
    durationMs: Math.max(1, Math.round(performance.now() - start)),
  };
}