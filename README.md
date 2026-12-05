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

## Kurulum ve Çalıştırma

### 1. Paketleri Yükleyin
```powershell
npm install
```
*(PowerShell betik yürütme politikası engeli alırsanız `npm.cmd install` kullanın.)*

### 2. (İsteğe Bağlı) LLM API Anahtarı Ayarlayın
API anahtarı olmadan uygulama otomatik olarak **Statik + Kural Tabanlı Yedek Mod** ile çalışır. Gerçek LLM analizi için `.env.example` dosyasını `.env` olarak kopyalayıp anahtarınızı girebilir veya doğrudan web arayüzündeki **API / Mod Ayarları** penceresinden anahtarınızı ekleyebilirsiniz.

### 3. Geliştirme Sunucusunu Başlatın
```powershell
npm run dev
```
*(veya `npm.cmd run dev`)*

Tarayıcıda `http://localhost:3000` adresini açın.

### 4. Üretim Derlemesi (Opsiyonel)
```powershell
npm run build
npm start
```
