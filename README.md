# ChangePulse

**ChangePulse**, yapıştırılan kod veya `git diff` çıktısı üzerinden iki aşamalı analiz yapan bir web uygulamasıdır:

1. **1. Aşama — Statik Ön Analiz (LLM Öncesi):**
   - Eklenen, silinen ve değişen satır sayıları
   - Yakalanan `import` / `require` / modül ifadeleri
   - Yakalanan fonksiyon, sınıf ve metod isimleri
   - `auth`, `token`, `session`, `database/query`, `delete`, `permission` gibi kritik anahtar kelime eşleşmeleri

2. **2. Aşama — Risk & Etki Raporu:**
   - **Risk Karnesi:** Genel Risk Puanı (0–100), Kritik/Yüksek/Orta/Düşük sayıları, Önerilen Test Sayısı, Belirsizlik Seviyesi ve Tek Cümlelik En Kritik Uyarı
   - **Impact Map:** `fonksiyon -> modül -> akış` zinciri
   - **"Neden Yanılıyor Olabilirim?":** Eksik dosya/şema/varsayım listesi
   - **Önerilen Test Senaryoları:** Somut güvenlik, birim, entegrasyon ve regresyon test maddeleri

## Canlı Demo
- **Canlı Adres:** https://changepulse.onrender.com

## Yedek Motor (Fallback) Davranışı
API anahtarı olmadığında veya dış LLM servisi yoğunluk (`503`), zaman aşımı (`timeout`) ya da bağlantı hatası verdiğinde uygulama çökmeden otomatik olarak **Statik + Kural Tabanlı Yedek Motor** ile çalışır ve rapor üretmeye devam eder.

## Ortam Değişkenleri
- `GEMINI_API_KEY`
- `NODE_ENV` (ör. `production`)
- `RATE_LIMIT_PER_DAY` (ör. `30`)
- `DAILY_GLOBAL_CAP` (ör. `200`)

## Kurulum ve Çalıştırma

### 1. Paketleri Yükleyin
```powershell
npm install
