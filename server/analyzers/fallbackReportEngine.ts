import type {
  ImpactChain,
  RiskFinding,
  RiskReportResult,
  SeverityLevel,
  StaticAnalysisResult,
  TestScenario,
  UncertaintyPoint,
} from '../../shared/types.js';

function getRiskLabel(score: number): 'Düşük' | 'Orta' | 'Yüksek' | 'Kritik' {
  if (score >= 80) return 'Kritik';
  if (score >= 55) return 'Yüksek';
  if (score >= 30) return 'Orta';
  return 'Düşük';
}

function getCategoryFlowLabel(category: string): string {
  switch (category) {
    case 'auth':
      return 'Kimlik Doğrulama & Giriş Akışı';
    case 'token':
      return 'Token İmza Doğrulama & Yetkili Oturum Zinciri';
    case 'session':
      return 'Tarayıcı Oturumu & Cookie Güvenliği';
    case 'database':
      return 'Veritabanı Sorgu Katmanı & Veri Bütünlüğü';
    case 'delete':
      return 'Kayıt Silme İşlemi & Kalıcı Veri Yaşam Döngüsü';
    case 'permission':
      return 'RBAC Yetkilendirme & Kiracı (Tenant) İzolasyonu';
    default:
      return 'Uygulama İş Mantığı Akışı';
  }
}

export function buildFallbackRiskReport(
  rawCode: string,
  stage1: StaticAnalysisResult,
  fallbackReason?: string
): RiskReportResult {
  const start = performance.now();
  const findings: RiskFinding[] = [];
  const addedOrAll = stage1.inputFormat === 'git-diff'
    ? rawCode
      .split(/\r?\n/)
      .filter((l) => l.startsWith('+') && !l.startsWith('+++'))
      .map((l) => l.slice(1))
      .join('\n')
    : rawCode;
  const removedText = stage1.inputFormat === 'git-diff'
    ? rawCode
      .split(/\r?\n/)
      .filter((l) => l.startsWith('-') && !l.startsWith('---'))
      .map((l) => l.slice(1))
      .join('\n')
    : '';

  let score = 8;

  const breakingSignals = stage1.riskSignals.filter((s) =>
    /breaking change|http metodu|endpoint tanımı|girdi taşıma kırılması/i.test(s)
  );
  if (breakingSignals.length > 0) {
    score = Math.max(score + 24, 55);
    findings.push({
      id: 'f-api-breaking-change',
      title: 'API Sözleşmesi / HTTP Metodu Değişikliği (Breaking Change)',
      severity: 'high',
      category: 'API Sözleşmesi / Uyumluluk',
      description:
        'Mevcut istemcilerin beklediği HTTP metodu, route tanımı veya istek parametre taşıma biçimi (`query` / `body`) değişmiş görünüyor. Geriye dönük uyumsuzluk istemci hatalarına yol açabilir.',
      evidence: breakingSignals.join(' | '),
    });
  }

  if (/\bjwt\.decode\b/i.test(addedOrAll) || (/\bjwt\.verify\b/i.test(removedText) && !/\bjwt\.verify\b/i.test(addedOrAll))) {
    score += 34;
    findings.push({
      id: 'f-jwt-verify-bypass',
      title: 'JWT İmza Doğrulaması Devre Dışı / jwt.decode Kullanımı',
      severity: 'critical',
      category: 'Token / Kimlik Doğrulama',
      description:
        'Token içeriği kriptografik imza doğrulaması (`jwt.verify`) olmadan okunuyor veya doğrulama çağrısı kaldırılmış. Saldırgan imzasız veya sahte payload içeren bir JWT ile kimlik taklidi yapabilir.',
      evidence: 'Kaldırılan satırlarda `jwt.verify` / eklenen satırlarda `jwt.decode` deseni yakalandı.',
    });
  }

  if (/\|\|\s*['"`][^'"`]{3,}['"`]/.test(addedOrAll) && /(secret|jwt|key|token)/i.test(addedOrAll)) {
    score += 20;
    findings.push({
      id: 'f-hardcoded-secret-fallback',
      title: 'Sabit Kodlanmış (Hardcoded) Gizli Anahtar Fallback Değeri',
      severity: 'critical',
      category: 'Token / Yapılandırma',
      description:
        'Ortam değişkeni eksik olduğunda sabit kodlanmış bir fallback anahtarına düşülüyor. Üretim ortamında env eksikliği sessizce kritik güvenlik açığına yol açar.',
      evidence: '`JWT_SECRET` / secret tanımında `|| \'...\'` fallback ifadesi saptandı.',
    });
  }

  if (/\bhttpOnly\s*:\s*false\b|\bsecure\s*:\s*false\b|sameSite\s*:\s*['"]none['"]/i.test(addedOrAll)) {
    score += 18;
    findings.push({
      id: 'f-insecure-cookie',
      title: 'Zayıflatılmış Cookie Güvenlik Bayrakları',
      severity: 'high',
      category: 'Oturum (Session)',
      description:
        '`httpOnly: false`, `secure: false` veya `sameSite: "none"` ayarları oturum çerezlerini XSS ve ağ dinleme / CSRF saldırılarına açık hale getirir.',
      evidence: 'Cookie seçeneklerinde güvensiz bayrak atamaları tespit edildi.',
    });
  }

  if (/(?:SELECT|DELETE|UPDATE|INSERT)[^;\n]*\$\{[^}]+\}/i.test(addedOrAll) ||
    /(?:SELECT|DELETE|UPDATE|INSERT)[^;\n]*\+\s*(?:req\.|user|id|input)/i.test(addedOrAll)) {
    score += 32;
    findings.push({
      id: 'f-sql-injection',
      title: 'Parametresiz Dinamik SQL Sorgusu (SQL Injection Riski)',
      severity: 'critical',
      category: 'Veritabanı / Sorgu',
      description:
        'Kullanıcı veya parametre girdisi SQL stringi içine doğrudan template literal (`${...}`) veya `+` ile yerleştiriliyor. Parametreli sorgu (`$1`, `?`) kullanılmadığı için SQL enjeksiyonu riski oluşur.',
      evidence: 'SQL anahtar kelimesi ile birlikte `${...}` / string birleştirme tespit edildi.',
    });
  }

  if (/(?:DELETE\s+FROM|DROP\s+TABLE|TRUNCATE\s+TABLE)/i.test(addedOrAll) && !/\bWHERE\b/i.test(addedOrAll.split(/DELETE\s+FROM/i).pop()?.split(';')[0] ?? '')) {
    score += 28;
    findings.push({
      id: 'f-unbounded-delete',
      title: 'WHERE Koşulsuz Toplu Silme / Yıkıcı Veritabanı İşlemi',
      severity: 'critical',
      category: 'Silme / Veri Kaybı',
      description:
        'Hedef tabloda `WHERE` filtresi olmadan toplu `DELETE` / `DROP` / `TRUNCATE` işlemi çalıştırılıyor. Geri döndürülemez tam tablo veri kaybına neden olabilir.',
      evidence: '`DELETE FROM ...` ifadesinde `WHERE` kısıtı bulunamadı.',
    });
  }

  if (/\b(BEGIN|COMMIT|ROLLBACK|transaction)\b/i.test(removedText) && !/\b(BEGIN|COMMIT|ROLLBACK|transaction)\b/i.test(addedOrAll)) {
    score += 14;
    findings.push({
      id: 'f-removed-transaction',
      title: 'Veritabanı Transaction Sınırının Kaldırılması',
      severity: 'high',
      category: 'Veritabanı / Bütünlük',
      description:
        'Çok adımlı veritabanı işleminde `BEGIN/COMMIT/ROLLBACK` bloğu kaldırılmış. Kısmi hata durumunda veri tutarsızlığı ve yetim (orphan) kayıtlar oluşabilir.',
      evidence: 'Kaldırılan satırlarda `BEGIN` / `ROLLBACK` çağrıları mevcut.',
    });
  }

  if (/\bevery\s*\(/i.test(removedText) && /\bsome\s*\(/i.test(addedOrAll)) {
    score += 26;
    findings.push({
      id: 'f-permission-some-bypass',
      title: 'Yetki Kontrolünün `every()` Yerine `some()` ile Gevşetilmesi',
      severity: 'critical',
      category: 'Yetki / RBAC',
      description:
        'İstenen tüm yetkilerin doğrulanması yerine yalnızca birinin eşleşmesi yeterli kılınmış. Çoklu izin gerektiren kritik işlemlerde yetkisiz erişim doğurur.',
      evidence: '`- ...every(...)` yerine `+ ...some(...)` değişikliği saptandı.',
    });
  }

  if (/x-internal-bypass|skipAuth|bypassAuth/i.test(addedOrAll) || (/\brole\b.*\|\|\s*['"`](admin|owner|superuser)['"`]/i.test(addedOrAll))) {
    score += 26;
    findings.push({
      id: 'f-auth-header-or-role-bypass',
      title: 'Başlık Tabanlı Yetki Atlama veya Varsayılan Admin Rolü Ataması',
      severity: 'critical',
      category: 'Yetki / Güvenlik',
      description:
        'Dışarıdan gönderilebilen bir HTTP başlığı ile yetki kontrolü atlanıyor veya eksik rol durumunda varsayılan olarak yüksek yetkili (`admin`) rol atanıyor.',
      evidence: 'Eklenen satırlarda bypass header kontrolü veya `|| \'admin\'` fallback ataması yakalandı.',
    });
  }

  if ((/\btenantId\b|\borgId\b/i.test(removedText) && !/\btenantId\b|\borgId\b/i.test(addedOrAll)) ||
    /\brequireRole\b/i.test(removedText)) {
    score += 20;
    findings.push({
      id: 'f-removed-tenant-or-role-guard',
      title: 'Kiracı (Tenant) İzolasyonu veya Route Rol Korumasının Kaldırılması',
      severity: 'high',
      category: 'Yetki / İzolasyon',
      description:
        'Önceki sürümdeki `tenantId` eşleştirme kontrolü veya `requireRole` ara katmanı kaldırılmış. Farklı kiracılara ait kaynaklara yatay yetki aşımı (IDOR) riski doğar.',
      evidence: 'Kaldırılan satırlarda `tenantId` / `requireRole` kontrolü yer alıyor.',
    });
  }

  for (const match of stage1.criticalMatches) {
    const alreadyCovered = findings.some((f) =>
      f.category.toLowerCase().includes(match.category)
    );
    if (!alreadyCovered) {
      const catScore = match.severity === 'critical' ? 16 : 11;
      score += catScore;
      findings.push({
        id: `f-cat-${match.category}`,
        title: `${match.categoryLabel} Alanında Yüksek Hassasiyetli Değişiklik`,
        severity: match.severity === 'critical' ? 'high' : 'medium',
        category: match.categoryLabel,
        description: `${match.count} satırda kritik anahtar kelimeler (${match.keywords.slice(0, 5).join(', ')}) tespit edildi. Bu alandaki regresyonlar doğrudan güvenlik veya veri bütünlüğü etkisi yaratır.`,
        evidence: `${match.matches[0]?.line ?? '?'}. satır: ${match.matches[0]?.snippet ?? ''}`,
      });
    }
  }

  if (stage1.lineStats.removed > 5 && stage1.lineStats.added > 5) {
    score += 5;
    findings.push({
      id: 'f-diff-churn',
      title: 'Aynı Akışta Eşzamanlı Ekleme/Silme Yoğunluğu',
      severity: 'low',
      category: 'Değişiklik Karmaşıklığı',
      description: `${stage1.lineStats.modified} değiştirilmiş, ${stage1.lineStats.removed} silinmiş satır bulunuyor. Eski davranış varsayımlarının bozulma olasılığına karşı regresyon testi gerekir.`,
      evidence: `+${stage1.lineStats.added} / -${stage1.lineStats.removed} satır farkı.`,
    });
  }

  if (findings.length === 0) {
    score = 18;
    findings.push({
      id: 'f-baseline-review',
      title: 'Kritik Anahtar Kelime Sinyali Düşük — Standart Kod İncelemesi Önerilir',
      severity: 'low',
      category: 'Genel Kod Sağlığı',
      description:
        'Statik ön analizde auth/token/delete/permission gibi doğrudan yüksek riskli anahtar kelime eşleşmesi bulunmadı; ancak yan etkiler ve sınır durumları doğrulanmalıdır.',
      evidence: `${stage1.symbols.length} sembol ve ${stage1.imports.length} modül bağımlılığı incelendi.`,
    });
  }

  const overallScore = Math.min(98, Math.max(5, Math.round(score)));
  const counts = {
    critical: findings.filter((f) => f.severity === 'critical').length,
    high: findings.filter((f) => f.severity === 'high').length,
    medium: findings.filter((f) => f.severity === 'medium').length,
    low: findings.filter((f) => f.severity === 'low').length,
  };

  const topFinding =
    findings.find((f) => f.severity === 'critical') ??
    findings.find((f) => f.severity === 'high') ??
    findings[0];

  const criticalWarning = topFinding
    ? `${topFinding.title}: ${topFinding.description.split('.')[0]}.`
    : 'Değişiklikte kritik güvenlik sinyali düşük görünse de çağrı zinciri testlerle doğrulanmalıdır.';

  const impactMap: ImpactChain[] = [];
  const primaryFile = stage1.files[0]?.path || 'hedef-modül';
  const primarySymbols = stage1.symbols
    .filter((s) => s.kind !== 'type')
    .slice(0, 4);

  if (primarySymbols.length > 0) {
    for (let i = 0; i < primarySymbols.length; i++) {
      const sym = primarySymbols[i];
      const matchedCat = stage1.criticalMatches[i % Math.max(1, stage1.criticalMatches.length)];
      const flowLabel = matchedCat
        ? getCategoryFlowLabel(matchedCat.category)
        : 'Uygulama İş Mantığı & API Yanıt Akışı';
      const severity: SeverityLevel =
        matchedCat?.severity ?? (counts.critical > 0 ? 'high' : 'medium');

      impactMap.push({
        id: `imp-${i + 1}`,
        severity,
        chain: [
          `${sym.name}${sym.kind === 'function' || sym.kind === 'method' ? '()' : ''}`,
          primaryFile,
          flowLabel,
        ],
        impactSummary: `${sym.name} sembolündeki değişiklik ${primaryFile} üzerinden doğrudan "${flowLabel}" zincirini etkiler.`,
      });
    }
  } else {
    const fallbackMod = stage1.imports[0]?.module || primaryFile;
    const flowLabel = stage1.criticalMatches[0]
      ? getCategoryFlowLabel(stage1.criticalMatches[0].category)
      : 'Genel Çalışma Zamanı Akışı';
    impactMap.push({
      id: 'imp-1',
      severity: counts.critical > 0 ? 'critical' : 'medium',
      chain: ['Değiştirilen Kod Bloğu', fallbackMod, flowLabel],
      impactSummary: `Değişiklik ${fallbackMod} bağımlılığı üzerinden "${flowLabel}" davranışını etkileyebilir.`,
    });
  }

  if (stage1.imports.length > 0 && impactMap.length < 4) {
    const dep = stage1.imports[0];
    impactMap.push({
      id: `imp-dep-${impactMap.length + 1}`,
      severity: counts.critical > 0 ? 'high' : 'low',
      chain: [dep.module, primaryFile, 'Dış Bağımlılık & Sözleşme Uyumluluğu'],
      impactSummary: `\`${dep.module}\` modülünün kullanım biçimindeki değişiklikler ${primaryFile} içinde çalışma zamanı hata riskini etkiler.`,
    });
  }

  const whyCouldBeWrong: UncertaintyPoint[] = [];

  const hasTestFile = stage1.files.some((f) => /\.(test|spec)\./i.test(f.path));
  if (!hasTestFile) {
    whyCouldBeWrong.push({
      id: 'unc-no-tests',
      title: 'Mevcut Test Dosyaları Görünmüyor',
      missingArtifact: '*.test.ts / *.spec.ts dosyaları',
      explanation:
        'Bu analiz yalnızca verilen kod/diff parçasını görüyor; mevcut birim veya entegrasyon testlerinin bu değişikliği yakalayıp yakalamadığı doğrulanamadı.',
    });
  }

  if (stage1.files.length <= 1) {
    whyCouldBeWrong.push({
      id: 'unc-callers',
      title: 'Çağıran Üst Katman ve Route Tanımları Eksik',
      missingArtifact: 'Çağıran Controller / Router / Middleware zinciri',
      explanation:
        'Değiştirilen fonksiyonların öncesinde başka bir global middleware, rate-limiter veya doğrulama katmanı çalışıyor olabilir; yalnızca tek dosya görülerek kesin erişim kararı verilemez.',
    });
  }

  if (stage1.criticalMatches.some((c) => c.category === 'database' || c.category === 'delete')) {
    whyCouldBeWrong.push({
      id: 'unc-db-schema',
      title: 'Veritabanı Şeması ve Cascade/Trigger Kuralları Bilinmiyor',
      missingArtifact: 'SQL Migration / ORM Schema / RLS Politikaları',
      explanation:
        'Tablolarda Row-Level Security (RLS), `ON DELETE CASCADE` veya veritabanı seviyesi trigger bulunup bulunmadığı görülmeden gerçek veri kaybı kapsamı kesinleştirilemez.',
    });
  }

  if (stage1.criticalMatches.some((c) => c.category === 'auth' || c.category === 'token' || c.category === 'session')) {
    whyCouldBeWrong.push({
      id: 'unc-env-gateway',
      title: 'API Gateway ve Ortam Yapılandırması Eksik',
      missingArtifact: 'Ortam değişkenleri (.env), Reverse Proxy / WAF kuralları',
      explanation:
        'Token doğrulaması veya cookie flagleri bir API Gateway / Nginx / Cloudflare katmanında ayrıca zorunlu kılınıyor olabilir; altyapı katmanı analiz kapsamında değildir.',
    });
  }

  if (whyCouldBeWrong.length < 2) {
    whyCouldBeWrong.push({
      id: 'unc-runtime-data',
      title: 'Çalışma Zamanı Veri Biçimleri ve Tip Sözleşmeleri Kısmi',
      missingArtifact: 'Tam TypeScript tip tanımları ve üretim veri örnekleri',
      explanation:
        'Girdi nesnelerinin (`req.user`, `req.body`, payload) çalışma zamanında hangi şemadan geçtiği (Zod/Joi vb.) yalnızca bu parçadan tam doğrulanamaz.',
    });
  }

  const uncertaintyLevel: 'Düşük' | 'Orta' | 'Yüksek' =
    stage1.files.length <= 1 && (stage1.lineStats.total < 60 || stage1.criticalMatches.length > 0)
      ? 'Yüksek'
      : 'Orta';
  const uncertaintyReason =
    uncertaintyLevel === 'Yüksek'
      ? 'Çağıran dosyalar, veritabanı şeması ve test paketi paylaşılmadığı için yan etkiler yalnızca görünen diff üzerinden çıkarıldı.'
      : 'Birden fazla bağlam ipucu mevcut ancak altyapı/ortam yapılandırması ve tam test paketi eksik.';

  const recommendedTests: TestScenario[] = [];
  const targetName = primarySymbols[0]?.name || primaryFile;

  if (findings.some((f) => f.id === 'f-api-breaking-change')) {
    recommendedTests.push({
      id: 't-api-contract',
      title: 'HTTP Metodu ve İstek Parametresi Uyumluluk Testi',
      testType: 'Entegrasyon',
      priority: 'P0',
      target: targetName,
      scenario: 'Eski HTTP metodu veya `query` parametresiyle istek gönderilirken yeni sözleşme (`method` / `body`) de test edilir.',
      expectedResult: 'İstemci kırılmalarının (404/405/400) kontrollü ele alındığı ve dokümantasyon/istemcilerin güncellendiği doğrulanmalıdır.',
    });
  }

  if (findings.some((f) => f.id === 'f-jwt-verify-bypass' || f.id === 'f-hardcoded-secret-fallback')) {
    recommendedTests.push(
      {
        id: 't-jwt-unsigned',
        title: 'İmzasız veya Sahte İmzalı JWT Reddi',
        testType: 'Güvenlik',
        priority: 'P0',
        target: targetName,
        scenario: 'Geçersiz imza veya `alg: none` ile oluşturulmuş sahte bir Bearer token ile korumalı endpoint çağrılır.',
        expectedResult: 'İstek 401 Unauthorized ile reddedilmeli ve `req.user` kesinlikle set edilmemelidir.',
      },
      {
        id: 't-jwt-expired',
        title: 'Süresi Dolmuş / İptal Edilmiş Token Kontrolü',
        testType: 'Entegrasyon',
        priority: 'P0',
        target: targetName,
        scenario: '`exp` süresi geçmiş veya session store üzerinden iptal edilmiş (revoked) token gönderilir.',
        expectedResult: 'Sistem 401 dönmeli; token fallback secret ile kabul edilmemelidir.',
      }
    );
  }

  if (findings.some((f) => f.id === 'f-sql-injection' || f.id === 'f-unbounded-delete' || f.id === 'f-removed-transaction')) {
    recommendedTests.push(
      {
        id: 't-sqli-payload',
        title: 'SQL Injection Yükü ile Parametre İzolasyonu Testi',
        testType: 'Güvenlik',
        priority: 'P0',
        target: targetName,
        scenario: "`userId` parametresine `' OR '1'='1` payload'ı verilerek silme/sorgu fonksiyonu çağrılır.",
        expectedResult: 'Sorgu parametreli çalışmalı, yalnızca tek eşleşen kayıt veya 0 kayıt etkilenmeli; toplu silme gerçekleşmemelidir.',
      },
      {
        id: 't-tenant-delete-scope',
        title: 'Farklı Kiracı (Tenant) Kaydını Silme Engeli',
        testType: 'Entegrasyon',
        priority: 'P0',
        target: targetName,
        scenario: 'A kiracısına ait aktör, B kiracısına ait geçerli `userId` ile silme isteği gönderir.',
        expectedResult: 'İşlem 0 satır etkilemeli veya 403/404 dönmeli; B kiracısının verisi silinmemelidir.',
      }
    );
  }

  if (findings.some((f) => f.id === 'f-permission-some-bypass' || f.id === 'f-auth-header-or-role-bypass' || f.id === 'f-removed-tenant-or-role-guard')) {
    recommendedTests.push(
      {
        id: 't-partial-perm',
        title: 'Kısmi İzin Seti ile Erişim Reddi (RBAC)',
        testType: 'Birim',
        priority: 'P0',
        target: targetName,
        scenario: 'İki izin gerektiren işleme yalnızca bir izne sahip kullanıcı ile erişim denenir.',
        expectedResult: '`hasAllPermissions` false dönmeli ve endpoint 403 Forbidden yanıtı vermelidir.',
      },
      {
        id: 't-bypass-header',
        title: 'Sahte Dahili Bypass Başlığının Engellenmesi',
        testType: 'Güvenlik',
        priority: 'P0',
        target: targetName,
        scenario: 'Yetkisiz kullanıcı isteğine `x-internal-bypass: 1` headerı eklenerek DELETE çağrısı yapılır.',
        expectedResult: 'Harici isteklerde bypass başlığı yok sayılmalı ve 403 dönülmelidir.',
      }
    );
  }

  if (findings.some((f) => f.id === 'f-insecure-cookie')) {
    recommendedTests.push({
      id: 't-cookie-flags',
      title: 'Session Cookie Güvenlik Bayrakları Doğrulaması',
      testType: 'Güvenlik',
      priority: 'P1',
      target: 'Set-Cookie Header',
      scenario: 'Oturum oluşturma sonrası dönen `Set-Cookie` başlığı incelenir.',
      expectedResult: 'Cookie üzerinde `HttpOnly`, `Secure` ve uygun `SameSite` bayrakları aktif olmalıdır.',
    });
  }

  if (recommendedTests.length < 3) {
    recommendedTests.push(
      {
        id: 't-happy-path',
        title: `${targetName} Temel Başarı ve Hata Yolu Regresyonu`,
        testType: 'Birim',
        priority: 'P1',
        target: targetName,
        scenario: 'Geçerli girdiler ve sınır değerlerle (boş/null/eksik alan) fonksiyon çağrılır.',
        expectedResult: 'Geçerli girdi beklenen çıktıyı üretmeli, eksik/hatalı girdi kontrollü hata fırlatmalıdır.',
      },
      {
        id: 't-e2e-flow',
        title: 'Değişiklik Sonrası Uçtan Uca Kritik Akış Doğrulaması',
        testType: 'E2E',
        priority: 'P2',
        target: primaryFile,
        scenario: 'Değiştirilen modülü kullanan ana kullanıcı akışı test ortamında uçtan uca çalıştırılır.',
        expectedResult: 'Önceki sürümle uyumlu HTTP durum kodları ve yan etkiler doğrulanmalıdır.',
      }
    );
  }

  const recommendedTestCount = Math.max(recommendedTests.length, counts.critical * 2 + counts.high + 2);

  return {
    mode: 'fallback',
    providerLabel: 'Statik + Kural Tabanlı Yedek Motor',
    fallbackReason,
    scorecard: {
      overallScore,
      riskLabel: getRiskLabel(overallScore),
      counts,
      recommendedTestCount,
      uncertaintyLevel,
      uncertaintyReason,
      criticalWarning,
    },
    findings,
    impactMap,
    whyCouldBeWrong,
    recommendedTests,
    durationMs: Math.max(1, Math.round(performance.now() - start)),
  };
}