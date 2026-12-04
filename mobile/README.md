# izleer mobil

Yerel öncelikli (local-first) İzleer mobil uygulaması. Varlıklar, zaman çizelgesi
kayıtları, ölçümler, hatırlatmalar ve fotoğraflar cihazdaki SQLite veritabanında
tutulur; internet olmadan çalışır.

Bu uygulama mevcut web ve Kotlin/Android ürünlerinden **ayrıdır**. Mobil ana
üründür ve kendi veri modelini kullanır.

## Durum

| Aşama | Kapsam | Durum |
|---|---|---|
| 1 | SQLite, medya, migration, yerel raporlar | ✅ |
| 2 | PDF/CSV/XLSX, fotoğraf ZIP, `.izleer` yedek, geri yükleme | ✅ |
| 3 | Google Play / App Store abonelik ve sunucu doğrulaması | 🟡 Sunucu + hesap/önbellek hazır, mağaza SDK'sı ⏳ |
| 4 | Web arşiv içe aktarma ve raporları | ⏳ |
| 5 | QR ile aktarım ✅, Wi-Fi/LAN, AES yedek, otomatik bulut ⏳ | 🟡 |

Ayrıntılı şartname: [`../docs/MOBIL-LOCAL-FIRST.md`](../docs/MOBIL-LOCAL-FIRST.md).

## Gereksinimler

- Node.js 22+
- Android için JDK 17 ve Android SDK (veya Expo Go / emülatör)
- Windows'ta `npm.ps1` engelliyse `npm.cmd` / `npx.cmd` kullanın

## Kurulum

```powershell
cd C:\hakan\yapay_zeka\varlik-hafizasi\mobile
npm.cmd install
npm.cmd start
```

Android:

```powershell
npm.cmd run android
```

## Komutlar

| Komut | Görev |
|---|---|
| `npm.cmd start` | Expo geliştirme sunucusu |
| `npm.cmd run android` | Android cihaz/emülatörde aç |
| `npm.cmd run typecheck` | TypeScript denetimi (`tsc --noEmit`) |
| `npm.cmd test` | Vitest birim testleri |
| `npm.cmd run bundle:android` | `expo export --platform android` |

## Neler var?

- **Varlıklar:** 25 tür, arama, tür filtresi, aktif/arşiv, yumuşak silme.
- **Zaman çizelgesi:** not, fotoğraf, bakım, edinme, ölçüm, sağlık, olay, belge,
  hatırlatma.
- **Ölçüm gelişimi:** varlık detayında birim başına en az iki ölçümden çubuk
  grafiği, en düşük/en yüksek değer ve dönem değişimi.
- **Fotoğraflar:** galeri/kamera, kapak seçimi, orijinal dosya koruma.
- **Hatırlatmalar:** bekleyen/tamamlanan, ana ekranda yaklaşanlar.
- **Raporlar:** PDF, CSV, XLSX; altı şablon (varlık geçmişi, fotoğraf gelişimi, ölçüm, tüm varlıklar, varlık özeti, ölçüm karşılaştırma), tür, kapsam, tarih aralığı ve içerik seçimi.
- **Fotoğraf arşivi:** anlamlı klasör yapısı + `metadata/kayitlar.csv`.
- **Tam yedek:** tutarlı SQLite anlık görüntüsü, medya, manifest ve SHA-256.
- **Geri yükleme:** önizleme, bütünlük doğrulaması, UUID ile birleştirme,
  ön yedek.
- **Ayarlar:** plan bilgisi, depolama kullanımı, önbellek temizliği.
- **Hesap ve abonelik:** giriş/kayıt, sunucudan yetki doğrulama, 7 günlük
  çevrimdışı yetki önbelleği, açılışta arka plan tazeleme, çıkış.

## Hesap ve abonelik

Hesap yalnızca aboneliği doğrulamak için kullanılır; arşiv içeriği sunucuya
gönderilmez. API adresi derleme zamanında `EXPO_PUBLIC_API_URL` ile verilir
(örnek: [`.env.example`](.env.example)). Boşsa üretim adresi kullanılır.

| Dosya | Görev |
|---|---|
| `src/services/api.ts` | Fastify istemcisi, oturum saklama, billing uçları |
| `src/services/entitlement.ts` | `subscription_cache` okuma/yazma, sunucu yenileme |
| `src/lib/entitlement.ts` | Saf plan eşleme ve çevrimdışı tolerans kuralları |
| `app/account.tsx` | Giriş/kayıt, plan durumu, doğrulama ve çıkış ekranı |

Kurallar:

- Ücretli özellik yalnızca sunucunun doğruladığı abonelikle açılır.
- Son doğrulamadan sonra `offlineGraceDays` (varsayılan 7 gün) boyunca internet
  olmadan da plan geçerli sayılır.
- Tolerans dolunca plan ücretsize döner; **hiçbir veri silinmez** ve dışa
  aktarma açık kalır.
- API planı `plus`, yerel önbellekte `premium_plus` olarak saklanır.
- Oturum jetonu iOS/Android'de işletim sisteminin güvenli deposunda (Keychain /
  Keystore, `expo-secure-store`) tutulur. Web'de SecureStore bulunmadığı için
  SQLite `meta` tablosuna geri düşülür; eski sürümden kalan kayıt ilk okumada
  güvenli depoya taşınır.

## Veri ve dosya düzeni

| Yol | İçerik |
|---|---|
| `izleer.db` | SQLite (WAL, foreign keys) |
| `media/` | Orijinal fotoğraflar |
| `exports/` | PDF, CSV, XLSX, ZIP, `.izleer` |
| `izleer-work/` | Geçici işler (önbellek) |

Yedek formatı ZIP tabanlıdır:

```
manifest.json
database.sqlite
assets/...
metadata/kategoriler.json
metadata/arsiv.json
metadata/export_info.json
```

`metadata/arsiv.json`, `database.sqlite` ile aynı anlık görüntüden üretilen
okunabilir JSON kopyasıdır. Web'deki `/ice-aktar` sayfası yedeği hesap açmadan
ve sunucuya yüklemeden bu dosyadan görüntüler.

Geri yükleme yalnızca `asset_types`, `assets`, `entries`, `media` tablolarını
birleştirir. `export_jobs`, `export_items` ve `subscription_cache` cihaza özgüdür
ve geri yüklenmez.

## İzinler

- **Galeri:** varlık fotoğrafı seçmek için.
- **Kamera:** fotoğraf çekmek ve QR aktarım karelerini okumak için.
- **Dosya seçici:** `.izleer` yedeği açmak için.

Uygulama arşiv verisini ağ üzerinden göndermez; reklam veya analitik yoktur.
Hesaba giriş yapılırsa yalnızca oturum ve abonelik doğrulama bilgisi gönderilir.

## Bilinen sınırlar

- Parola korumalı yedek yok (Aşama 5).
- QR aktarımı yalnızca metin verilerini taşır; fotoğraflar, medya satırları ve
  kapaklar aktarılmaz. En fazla 240 kare / 4 MB açılmış JSON sınırı vardır.
- Wi-Fi/LAN aktarımı yok; native HTTP sunucusu ve development build gerektirir.
  Dosya paylaşımı işletim sistemi ekranıyla, fotoğrafsız hızlı aktarım QR ile yapılır.
- "Paylaşıldı" durumu hedefe kaydı kanıtlamaz.
- Mağaza satın alımı bu sürümde yok; Premium ekranı yalnızca bilgilendirir.
  Sunucu tarafı doğrulama altyapısı (`api/src/lib/billing.ts`, migration 019),
  mobil hesap/oturum istemcisi ve çevrimdışı yetki önbelleği hazırdır; ancak
  uygulama mağazaya bağlı değildir ve hiçbir ücret almaz.
- Satın alımları geri yükleme akışı mağaza SDK'sı olmadan uçtan uca test
  edilemez; API hazırdır.
- PDF raporuna en fazla 28 fotoğraf eklenir.
- Gerçek cihaz/emülatör olmadan arayüz çalışma zamanı doğrulanamaz.

## Test

```powershell
npm.cmd run typecheck
npm.cmd test
npx.cmd expo export --platform android
```

Manuel yedek/geri yükleme ve ödeme test listesi için
[`../docs/MOBIL-LOCAL-FIRST.md`](../docs/MOBIL-LOCAL-FIRST.md) §10'a bakın.
