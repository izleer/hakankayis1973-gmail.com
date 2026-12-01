# izleer

Yaşayan ve süreç içinde değişen şeylerin hafızası: bonsai, evcil hayvan, bitki, heykel, tablo, ev… Her varlık için profil, zaman çizelgesi, fotoğraf/belge arşivi, bakım ve ölçüm kayıtları; seçili kişilerle paylaşım ve hafif bir keşfet katmanı.

Bu depo, ürünün **v1** sürümünü uçtan uca içerir: analiz, PostgreSQL şeması ve demo verisi, Fastify API, Next.js web, Kotlin/Jetpack Compose Android, yerel öncelikli Expo mobil uygulaması ve bulut bağımsız üretim altyapısı.

| Bileşen | Yol | Teknoloji |
| --- | --- | --- |
| Ürün ve teknik analiz | [`ANALYSIS.md`](ANALYSIS.md) | — |
| API | [`api/`](api) | Fastify 5, TypeScript, PostgreSQL 17 |
| Web | [`web/`](web) | Next.js 15 App Router, React 19 |
| Android | [`android/`](android) | Kotlin 2.0, Jetpack Compose, Material 3 |
| Mobil (yerel öncelikli) | [`mobile/`](mobile) | Expo SDK 58, React Native 0.88, SQLite |
| Veritabanı | [`db/`](db) | PostgreSQL migration + seed |
| Altyapı | [`docker-compose.yml`](docker-compose.yml), [`infra/`](infra) | Docker Compose, Caddy, Terraform |

## Neler var?

- **Hesap ve oturum:** kayıt, giriş (e-posta veya kullanıcı adı), opak bearer oturum, 30 günlük geçerlilik, çıkış.
- **Varlıklar:** tür ağacı, ad/açıklama, kapak görseli, görünürlük (`private`, `selected`, `public`), arşivleme, sahiplik geçmişi.
- **Zaman çizelgesi:** not, fotoğraf, bakım, edinme, ölçüm, sağlık, olay, belge türlerinde kayıtlar; medya ekleri; ölçüm serileri.
- **Arşiv:** tüm medyayı tür ve arama ile tarama, varlık/kayıt bağlamıyla görüntüleme.
- **Seçili paylaşım:** varlık bazında kullanıcıya erişim verme/kaldırma; görünürlük kuralları (kayıt, varlıktan daha açık olamaz).
- **Keşfet ve sosyal:** herkese açık varlıklar, gönderiler, beğeni, yorum (web/API), takip, bildirimler.
- **Güvenlik ve KVKK:** hız sınırlama, denetim günlüğü, moderasyon, engelleme/şikâyet, veri dışa aktarma ve hesap silme uçları.
- **Medya:** 10 MB'a kadar base64 yükleme; yerel disk veya S3 uyumlu depolama (presign).

## Hızlı başlangıç (yerel)

Gereksinimler: **Node.js 22+**, **PostgreSQL 17+**. Android için ayrıca JDK 17 ve Android SDK 35 (Android Studio ya da komut satırı araçları).

### 1. Veritabanı

```sql
-- psql -U postgres
CREATE ROLE vh_app LOGIN PASSWORD 'guclu-bir-sifre';
CREATE DATABASE varlik_hafizasi OWNER vh_app;
```

Windows'ta sistem PostgreSQL yoksa proje, `%USERPROFILE%\.izleer-pg` altındaki kalıcı bir kümeyi kullanabilir. Küme `initdb` ile bir kez oluşturulur (`vh_app` kullanıcısı, `varlik_hafizasi` veritabanı) ve günlük kullanımda şu betikle yönetilir:

```powershell
powershell -ExecutionPolicy Bypass -File infra/scripts/local-pg.ps1 -Action start
powershell -ExecutionPolicy Bypass -File infra/scripts/local-pg.ps1 -Action status
powershell -ExecutionPolicy Bypass -File infra/scripts/local-pg.ps1 -Action stop
```

`api/.env` bu kümeye işaret eder; bağlantıyı `cd api && npm run db:check` doğrular.

### 2. API

```bash
cd api
cp .env.example .env
# .env içinde DATABASE_URL'i kendi kullanıcı/parolanıza göre düzenleyin
npm install
npm run db:migrate
npm run db:seed
npm run dev            # http://localhost:4000
```

Sağlık kontrolü: `curl http://localhost:4000/health`

### 2b. Supabase (yönetilen PostgreSQL) ile deneme

Yerel PostgreSQL yerine Supabase projesini kullanmak için ayrı bir env dosyası tutun (`api/.env.supabase` hazır gelir; `.gitignore` içindeki `**/.env.*` sayesinde sürüm kontrolüne girmez):

```bash
cd api
# Supabase > Project Settings > Database > Connection string:
#   DATABASE_URL            = Transaction pooler (port 6543)
#   DATABASE_MIGRATION_URL  = Session pooler (port 5432) veya doğrudan bağlantı
#   DATABASE_SSL=true, DATABASE_POOL_MAX=5

DOTENV_CONFIG_PATH=./.env.supabase npm run db:check    # hedef, TLS, tablo ve migration durumu
DOTENV_CONFIG_PATH=./.env.supabase npm run db:migrate
DOTENV_CONFIG_PATH=./.env.supabase npm run db:seed
DOTENV_CONFIG_PATH=./.env.supabase npm run dev         # API yine http://localhost:4000
```

PowerShell'de aynı komutlar `$env:DOTENV_CONFIG_PATH='./.env.supabase'; npm run db:check` biçiminde çalışır. `db:check`, parola yazdırmadan hangi sunucuya/pooler'a bağlanıldığını, TLS'in etkin olup olmadığını, uygulanmış migration'ları ve `anon` rolünün tablolara erişemediğini doğrular. `DATABASE_URL` her zaman uygulama trafiği (6543), `DATABASE_MIGRATION_URL` ise migration/seed (5432) içindir; transaction pooler üzerinden migration reddedilir.

### 3. Web

```bash
cd web
cp .env.example .env.local     # API_URL=http://127.0.0.1:4000
npm install
npm run dev                    # http://localhost:3000
```

### 4. Android

`android/` klasörünü Android Studio'da açın. Komut satırından derlemek için JDK 17 ve SDK 35 hazır olmalı; `android/local.properties` içine `sdk.dir` yazın ve `cd android && gradle assembleDebug` çalıştırın. Ayrıntılar, emülatör adresi ve APK yolu için [`android/README.md`](android/README.md).

### 5. Mobil (yerel öncelikli)

`mobile/` ayrı bir Expo uygulamasıdır; cihazdaki SQLite tek doğruluk kaynağıdır. Varlık, kayıt, ölçüm, hatırlatma, fotoğraf ve raporlar internet olmadan çalışır. PDF/CSV/XLSX raporları, klasörlü fotoğraf ZIP'i ve `.izleer` tam yedeği cihazda üretilir. Hesap girişi ve abonelik doğrulaması isteğe bağlıdır; arşiv verisi sunucuya gönderilmez ve son doğrulanan yetki 7 gün çevrimdışı geçerlidir.

Web'deki `/ice-aktar` sayfası, mobil uygulamadan alınan `.izleer` yedeğini hesap açmadan ve dosyayı sunucuya yüklemeden tarayıcıda salt okunur olarak görüntüler.

```powershell
cd mobile
npm.cmd install
npm.cmd start          # Expo geliştirme sunucusu
npm.cmd run android    # Android cihaz/emülatör
```

Ayrıntılar: [`mobile/README.md`](mobile/README.md) ve [`docs/MOBIL-LOCAL-FIRST.md`](docs/MOBIL-LOCAL-FIRST.md).

### Demo hesaplar

| E-posta | Şifre | Rol |
| --- | --- | --- |
| `ada@demo.local` | `Demo1234!` | Kullanıcı |
| `mert@demo.local` | `Demo1234!` | Kullanıcı |
| `selin@demo.local` | `Demo1234!` | Moderatör |
| `deniz@demo.local` | `Demo1234!` | Kullanıcı |

Demo verisi yalnızca geliştirme içindir; üretimde hesapları silin veya şifrelerini değiştirin.

## Mimari özeti

```
web (Next.js) ── /api/vh BFF ──► api (Fastify) ──► PostgreSQL 17
android (Compose) ── bearer ───────┘        └──► yerel disk / S3
                      Caddy: TLS, /v1 ve /files ters vekil
```

- Web, tarayıcıya API token'ı sızdırmaz: httpOnly `vh_token` çerezi ve sunucu tarafı BFF kullanır.
- Android, API'ye doğrudan bearer token ile bağlanır; token DataStore'da saklanır.
- API oturumları veritabanında tutulduğu için yatay ölçeklenebilir; medya S3'ye taşınabilir.
- Ayrıntılı veri modeli, uç sözleşmeleri, güvenlik ve NFR'ler: [`ANALYSIS.md`](ANALYSIS.md).

## Çok dillilik

Desteklenen diller: Türkçe (varsayılan), İngilizce, Almanca, Fransızca, İspanyolca. Kullanıcı içeriği (varlık adları, notlar) çevrilmez.

- **Web:** İlk açılışta tarayıcı dili (`Accept-Language`) seçilir, tercih `vh_locale` çerezinde saklanır. `?lang=en` gibi parametreyle de değiştirilebilir. Kataloglar `web/lib/i18n/messages/<dil>/` altındadır; BFF ve sunucu bileşenleri bu dili API'ye `Accept-Language` olarak iletir.
- **API:** Her istek `Accept-Language` başlığına göre yerelleşir. Mesaj katalogları `api/src/lib/i18n/<dil>.ts`, varlık türü çevirileri `asset_type_translations` tablosundadır (`db/migrations/004_i18n.sql`). Bildirimler `message_key` + parametre olarak saklanır ve okunurken alıcının dilinde üretilir.
- **Android:** Metinler `res/values-<dil>/strings*.xml` dosyalarındadır. Dil, Profil → Dil ekranından seçilir; seçim Android 13+ sistem dil ayarıyla da eşlenir ve isteklerde `Accept-Language` gönderilir.

Yeni bir dil eklemek için sırasıyla: (1) `web/lib/i18n/config.ts` içindeki `locales` listesine kodu ekleyip katalog klasörünü oluşturun, (2) API'de `api/src/lib/locale.ts` listesine ve yeni katalog dosyasına ekleyin, (3) 004 migration'ındaki `CHECK` kısıtını yeni dili kapsayacak şekilde güncelleyip `asset_type_translations` satırlarını ekleyin, (4) Android'de `AppLanguage` listesi, `values-<dil>` klasörleri ve `res/xml/locales_config.xml` dosyasını güncelleyin.

## Üretim

Docker Compose ile tek sunucu:

```bash
cp .env.production.example .env.production
# DOMAIN, ACME_EMAIL, POSTGRES_PASSWORD düzenleyin
docker compose --env-file .env.production up -d --build
```

Terraform (SSH üzerinden Docker sağlayıcısı) alternatifi, DNS/TLS, yedekleme/geri yükleme, S3 geçişi ve güvenlik kontrol listesi: [`infra/README.md`](infra/README.md).

Supabase (yönetilen PostgreSQL) kullanmak için `DATABASE_URL`'e transaction pooler, `DATABASE_MIGRATION_URL`'e doğrudan veya session pooler adresini verin; Supabase TLS zorunlu kıldığı için `DATABASE_SSL=true` ayarlanır. Yerel `db` servisi atlanır (`docker compose up -d api web caddy`). Kurulum adımları, Data API kilidi ve yedekleme notları: [`infra/README.md`](infra/README.md) → "Supabase (yönetilen PostgreSQL)".

Yedekler:

```bash
./infra/scripts/backup.sh
./infra/scripts/restore.sh db backups/db-....dump.gz
```

## Doğrulama durumu

- API: `tsc --noEmit`, `tsup` derlemesi ve `vitest` (21 test) başarılı; uçtan uca giriş, okuma, yükleme, varlık/kayıt/ölçüm oluşturma ve silme curl ile doğrulandı. Migration'lar taze bir PostgreSQL 18 kümesinde uygulandı; `Accept-Language` ile varlık türü etiketleri, doğrulama/hata mesajları ve bildirimler tr/en/de/fr/es dillerinde doğrulandı.
- Supabase: transaction/session pooler ve SSL algılama birim testleri geçti; transaction pooler üzerinden migration reddi, `anon`/`authenticated` rolleriyle Data API kilidi (25 tabloda RLS, tablo/sequence/fonksiyon yetkilerinin kaldırılması, yeni nesnelerde kapalı varsayılan yetkiler) taze PostgreSQL 18 kümesinde doğrulandı. Gerçek bir Supabase projesine bağlanılmadı; TLS el sıkışması ve pooler davranışı sağlayıcıda denenmedi.
- Web: `tsc --noEmit` ve `next build` (17 rota) başarılı; standalone sunucu `/api/health` ile ayağa kalktı; giriş, panel, varlıklar, arşiv, keşfet, profil, bildirimler ve varlık detayı oturumlu olarak 200 döndü. Dil değişimi SSR'de (`<html lang>`) ve BFF üzerinden API yanıtlarında tr/en/de/fr/es için doğrulandı.
- Altyapı: `docker compose config` ve `terraform validate` (Terraform 1.9.8, Docker sağlayıcısı 3.9.0) başarılı; Caddyfile `caddy validate` ile doğrulandı.
- Android: Temurin JDK 17, Android SDK 35 (build-tools 35.0.0) ve Gradle 8.9 ile `assembleDebug` başarılı; debug APK emülatöre kuruldu, İngilizce ve Almanca arayüz, sistem dil değişimi ve uygulama içi dil seçici (TR→DE→EN→TR) görsel olarak doğrulandı; dil kaynaklarının beş dilde anahtar eşitliği kontrol edildi.
- Docker motoru bu ortamda bulunmadığından imajlar çalıştırılmadı; TLS ve yedek geri yükleme uçtan uca denenmedi.

## Bilinen sınırlar (v1)

- E-posta doğrulama, parola sıfırlama, push bildirim, çevrimdışı mod, yapay zekâ ve ödeme yok.
- Android'de belge/video yükleme ve gönderi yorumları yok (beğeni var); bunlar web/API üzerinden kullanılabilir.
- Yedekleme betikleri tek sunucu varsayar; yönetilen PostgreSQL kullanılıyorsa sağlayıcının yedeklerini ayrıca açın.
- Ölçekleme için dış yük dengeleyici, S3 ve yönetilen veritabanı gerekir; compose tek sunucu içindir.

## Komut özeti

| Komut | Açıklama |
| --- | --- |
| `cd api && npm run dev` | API geliştirme sunucusu |
| `cd api && npm run db:migrate` / `db:seed` | Şema / demo verisi |
| `cd api && npm test` | API testleri |
| `cd web && npm run dev` | Web geliştirme sunucusu |
| `cd web && npm run build` | Üretim derlemesi |
| `cd android && gradle assembleDebug` | Android debug APK |
| `docker compose --env-file .env.production up -d --build` | Üretim yığını |
| `./infra/scripts/backup.sh` | Yedek al |
| `cd infra/terraform && terraform plan` | Altyapı planı |
