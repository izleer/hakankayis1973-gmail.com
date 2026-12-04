# İzleer Mobil — Yerel Öncelikli Mimari ve Aktarım Merkezi

> **Sürüm:** 0.1.0 · **Durum:** Aşama 1 + 2 tamamlandı; Aşama 3 sunucu ve hesap/önbellek hazır, mağaza SDK'sı bekliyor
> **Son güncelleme:** 28 Kasım 2026
>
> **Kaynak notu:** Bu belge, `izleer mobil merkezli tasarım.pdf` analizinin uygulanabilir
> teknik şartnamesidir. PDF'teki tablo ve şema sayfaları (özellikle s. 194–233, 258–269,
> 300–330) metin katmanı olmadan dışa aktarıldığı için boş görünmektedir. Aşağıdaki
> tablolar, PDF'in anlatı metninden ve çalışan kod tabanından **yeniden oluşturulmuştur**;
> yeni özellik eklenirken gözden geçirilmelidir.

---

## 1. Kapsam ve temel ilkeler

İzleer'in mobil sürümü, mevcut web ve Kotlin/Android ürününden **ayrı** bir uygulamadır.
Mobil uygulama ana üründür; cihazdaki SQLite veritabanı tek doğruluk kaynağıdır.

1. **Yerel öncelik:** Varlık, kayıt, ölçüm, hatırlatma, fotoğraf ve rapor işlemleri
   internet olmadan çalışır.
2. **Kullanıcı kontrolü:** Bilgisayara aktarımı kullanıcı başlatır. Aktarım tamamlanmadan
   kaynak dosyalar silinmez.
3. **Veri rehin alınmaz:** Kendi verisini dışa aktarma ve yedekleme her planda ücretsizdir.
   Abonelik bitince veriler silinmez.
4. **Güvenli geri yükleme:** Yedek doğrulanmadan hiçbir veri değiştirilmez; geri yükleme
   öncesinde mevcut arşivin güvenlik yedeği alınır.
5. **Dürüst durum gösterimi:** `SHARED`, dosyanın bilgisayara kaydedildiğini değil, yalnızca
   işletim sistemi paylaşım ekranına teslim edildiğini gösterir.

---

## 2. Uygulama durumu

### 2.1. Çalışan ekranlar

| Ekran | Yol | Durum | Not |
|---|---|---|---|
| Ana ekran | `app/(tabs)/index.tsx` | ✅ | Özet, yaklaşan hatırlatmalar, son kayıtlar, son yedek |
| Varlıklar | `app/(tabs)/assets.tsx` | ✅ | Arama, tür filtresi, aktif/arşiv |
| Varlık ekle | `app/asset/new.tsx` | ✅ | 25 tür, GPS/elle konum, edinme tarihi |
| Varlık detay | `app/asset/[id]/index.tsx` | ✅ | Kapak, galeri, ölçüm gelişim grafiği, zaman çizelgesi, arşiv/sil |
| Varlık düzenle | `app/asset/[id]/edit.tsx` | ✅ | GPS/elle konum |
| Varlık fotoğrafları | `app/asset/[id]/photos.tsx` | ✅ | Galeri/kamera, kapak, sil |
| Kayıt ekle/düzenle | `app/asset/[id]/entry.tsx`, `app/entry/[id]/edit.tsx` | ✅ | 9 kayıt türü, ölçüm, hatırlatma, fotoğraf |
| Kayıt detay | `app/entry/[id]/index.tsx` | ✅ | Ölçüm, not, hatırlatma durumu |
| Hatırlatmalar | `app/reminders.tsx` | ✅ | Bekleyen/tamamlanan |
| Aktarım merkezi | `app/(tabs)/transfer.tsx` | ✅ | 6 aktarım türü, son işler |
| Rapor oluştur | `app/transfer/report.tsx` | ✅ | PDF / CSV / XLSX |
| Fotoğraf arşivi | `app/transfer/photos.tsx` | ✅ | Klasörlü ZIP + metadata |
| Tam yedek | `app/transfer/backup.tsx` | ✅ | `.izleer` arşivi |
| Geri yükle | `app/transfer/restore.tsx` | ✅ | Önizleme, doğrulama, birleştirme |
| QR ile gönder | `app/transfer/qr-send.tsx` | ✅ | Çevrimdışı, animasyonlu çok kareli QR |
| QR ile al | `app/transfer/qr-receive.tsx` | ✅ | Kamera, kare toplama, birleştirme |
| Aktarım işleri | `app/transfer/jobs.tsx` | ✅ | Filtre, paylaş, kayıt/dosya sil |
| Ayarlar | `app/(tabs)/settings.tsx` | ✅ | Plan, depolama, önbellek, hakkında |

### 2.2. Çalışan servisler

| Servis | Dosya | Görev |
|---|---|---|
| Veri erişimi | `src/db/repo.ts` | Varlık, kayıt, medya, rapor, iş ve meta sorguları |
| Şema | `src/db/schema.ts` | SQLite v1 şeması, 25 tür tohumu, migration |
| Medya | `src/services/media.ts` | Seçim, kopyalama, kapak, silme, data-URI |
| Rapor | `src/services/report.ts` | 6 şablon, PDF/CSV/XLSX, fotoğraf bütçesi, iş takibi |
| Fotoğraf arşivi | `src/services/photos.ts` | Klasör yapısı, ZIP, `metadata/` |
| Yedek/geri yükleme | `src/services/backup.ts` | Anlık görüntü, manifest, SHA-256, ATTACH + UPSERT |
| QR aktarımı | `src/services/qr-transfer.ts` | Veritabanı anlık görüntüsünü QR yüküne çevirir; gelen yükü UUID ile birleştirir |
| QR kodek | `src/lib/qr-transfer.ts` | gzip + base64, kare bölme/toplama, FNV-1a bütünlük, şema doğrulama |
| Paylaşım | `src/services/share.ts` | İşletim sistemi paylaşım ekranı |
| Dosya yolları | `src/lib/paths.ts` | `media/`, `exports/`, `izleer-work/` |
| ZIP | `src/lib/zip.ts` | JSZip sarmalayıcı |
| XLSX | `src/lib/xlsx.ts` | Bağımlılıksız minimal OOXML üretici |
| PDF HTML | `src/lib/reporthtml.ts` | Yazdırmaya hazır rapor HTML/CSS |
| Ölçüm serisi | `src/lib/measurements.ts` | Birim gruplama, sıralama, min/max ve değişim |
| Ölçüm grafiği | `components/measurement-chart.tsx` | View tabanlı çubuk grafik, yatay kaydırma |
| Konum | `components/location-field.tsx`, `src/lib/geo.ts` | GPS izni, çevrimdışı koordinat biçimlendirme/okuma, elle giriş |
| Harita bağlantısı | `src/services/map.ts` | Koordinatı haritada açar; harita karoları için internet gerekir |

---

## 3. Teknoloji ve klasör yapısı

| Katman | Teknoloji |
|---|---|
| Çalışma ortamı | Expo SDK 58, React Native 0.88, React 19.3, TypeScript 6 |
| Yönlendirme | Expo Router (dosya tabanlı, sekmeler) |
| Veritabanı | `expo-sqlite` (WAL, foreign keys) |
| Dosya sistemi | `expo-file-system` yeni `File` / `Directory` / `Paths` API'si |
| PDF | `expo-print` (HTML → PDF) |
| Paylaşım | `expo-sharing` |
| Seçiciler | `expo-document-picker`, `expo-image-picker` |
| Görsel | `expo-image` |
| Kamera / QR | `expo-camera`, `react-native-qrcode-svg`, `react-native-svg` |
| Sıkıştırma | `fflate` (gzip), `expo-keep-awake` |
| ZIP | `jszip` |
| Test | Vitest |

```
mobile/
├── app/                     # Expo Router ekranları
│   ├── (tabs)/              # Ana, Varlıklar, Aktarım, Ayarlar
│   ├── asset/[id]/          # Varlık detay, düzenle, kayıt, fotoğraf
│   ├── entry/[id]/          # Kayıt detay, düzenle
│   └── transfer/            # Rapor, fotoğraf, yedek, geri yükle, QR, işler
├── components/              # Paylaşılan arayüz bileşenleri
├── src/
│   ├── db/                  # schema, bağlantı, repo
│   ├── hooks/               # useAsyncData
│   ├── lib/                 # format, slug, csv, zip, xlsx, reporthtml, paths
│   ├── services/            # media, report, photos, backup, share
│   ├── theme.ts             # Renk, boşluk, tipografi
│   └── types.ts             # Alan tipleri
└── app.json                 # izleer / app.izleer.mobile
```

**Depolama yerleşimi**

| Klasör | Konum | İçerik |
|---|---|---|
| `media/` | Uygulama belgeleri | Orijinal fotoğraflar, `varlik-slug/tarih_baslik/foto_001.jpg` |
| `exports/` | Uygulama belgeleri | Üretilen PDF, CSV, XLSX, ZIP, `.izleer` |
| `izleer-work/` | Uygulama önbelleği | Geçici ZIP parçaları, geri yükleme çalışma alanı |
| `izleer.db` | Uygulama belgeleri | SQLite veritabanı (WAL) |

---

## 4. Yerel SQLite veri modeli

Şema sürümü: **1** (`PRAGMA user_version`). Şema `CREATE TABLE IF NOT EXISTS` ile
kurulur; ileride sürüm artırıldığında migration adımları `SCHEMA_VERSION` ile sıralanır.

### 4.1. `meta`

| Alan | Tip | Kısıt | Açıklama |
|---|---|---|---|
| `key` | TEXT | PK | Ayar anahtarı |
| `value` | TEXT | NOT NULL | Değer |

Kullanım: son geri yükleme arşiv kimliği, cihaz tercihleri.

### 4.2. `asset_types`

| Alan | Tip | Kısıt | Açıklama |
|---|---|---|---|
| `slug` | TEXT | PK | Kararlı kimlik (`canli-bitki-bonsai`) |
| `name` | TEXT | NOT NULL | Görünen ad |
| `parent_slug` | TEXT | NULL | Üst tür |
| `sort` | INTEGER | NOT NULL, default 0 | Sıralama |

Tohum: 25 tür, 3 seviye. Kökler: Canlılar, Taşınabilir varlıklar, Gayrimenkul,
Koleksiyon ve sanat, Diğer.

### 4.3. `assets`

| Alan | Tip | Kısıt | Açıklama |
|---|---|---|---|
| `id` | TEXT | PK | UUID |
| `name` | TEXT | NOT NULL | Varlık adı |
| `type_slug` | TEXT | NULL | `asset_types.slug` |
| `description` | TEXT | NULL | Açıklama |
| `location` | TEXT | NULL | Konum; serbest metin veya GPS koordinatı (`41.00824, 28.97836`) |
| `acquired_on` | TEXT | NULL | ISO 8601 edinme tarihi |
| `cover_path` | TEXT | NULL | `media/` göreli kapak yolu |
| `visibility` | TEXT | NOT NULL, default `private` | `private`, `selected`, `friends`, `public` |
| `status` | TEXT | NOT NULL, default `active` | `active`, `archived` |
| `created_at` | TEXT | NOT NULL | ISO 8601 |
| `updated_at` | TEXT | NOT NULL | ISO 8601 |
| `deleted_at` | TEXT | NULL | Yumuşak silme |

İndeksler: `(status, updated_at DESC)`, `(type_slug)`.

Konum alanı serbest metindir. Yeni/düzenle ekranındaki “GPS ile konum al”
düğmesi ön plan konum izniyle koordinatı beş ondalıkla yazar. GPS alıcısı veri
bağlantısı gerektirmez; uçak modunda da koordinat alınabilir. Adres çözümlemesi
(ters geocode) yapılmadığı için çevrimdışıyken yalnızca koordinat kaydedilir;
kullanıcı metni elle düzenleyebilir. Konum izni reddedilirse elle giriş korunur,
konum servisleri kapalıysa uyarı gösterilir ve 20 saniyelik zaman aşımı uygulanır.

Konum metni koordinat olarak okunabiliyorsa (`41.00824, 28.97836`) konum alanında
ve varlık detayında “Haritada aç” düğmesi görünür. Bağlantı Google Haritalar'ın
evrensel https adresini kullanır; harita uygulaması yoksa tarayıcıda açılır.
Harita karoları cihazda saklanmadığı için bu düğme internet gerektirir; bağlantı
kurulamazsa koordinatlar değişmeden kalır. Adres metinleri harita bağlantısına
dönüştürülmez, yalnızca koordinatlar açılır.

### 4.4. `entries`

| Alan | Tip | Kısıt | Açıklama |
|---|---|---|---|
| `id` | TEXT | PK | UUID |
| `asset_id` | TEXT | NOT NULL, FK → `assets(id)` ON DELETE CASCADE | |
| `type` | TEXT | NOT NULL | 9 tür (aşağıda) |
| `title` | TEXT | NOT NULL | Başlık |
| `note` | TEXT | NULL | Serbest not |
| `occurred_at` | TEXT | NOT NULL | Olay zamanı (ISO 8601) |
| `measurement_value` | REAL | NULL | Ölçüm değeri |
| `measurement_unit` | TEXT | NULL | `cm`, `kg`, `ml`… |
| `reminder_at` | TEXT | NULL | Hatırlatma zamanı |
| `reminder_done` | INTEGER | NOT NULL, default 0 | 0/1 |
| `extra_json` | TEXT | NULL | Gelecekteki türe özel alanlar |
| `created_at` | TEXT | NOT NULL | |
| `updated_at` | TEXT | NOT NULL | |
| `deleted_at` | TEXT | NULL | Yumuşak silme |

Kayıt türleri: `note`, `photo`, `maintenance`, `acquisition`, `measurement`,
`health`, `event`, `document`, `reminder`.

İndeksler: `(asset_id, occurred_at DESC)`, `(reminder_at, reminder_done)`, `(deleted_at)`.

### 4.5. `media`

| Alan | Tip | Kısıt | Açıklama |
|---|---|---|---|
| `id` | TEXT | PK | UUID |
| `asset_id` | TEXT | NOT NULL, FK → `assets(id)` ON DELETE CASCADE | |
| `entry_id` | TEXT | NULL | Bağlı kayıt |
| `kind` | TEXT | NOT NULL, default `image` | `image`, `video`, `document` |
| `relative_path` | TEXT | NOT NULL, UNIQUE | `media/` göreli yol |
| `mime` | TEXT | NULL | |
| `bytes` | INTEGER | NOT NULL, default 0 | |
| `width` / `height` | INTEGER | NULL | |
| `created_at` | TEXT | NOT NULL | |
| `deleted_at` | TEXT | NULL | Yumuşak silme |

İndeksler: `(asset_id, created_at DESC)`, `(entry_id)`, `(deleted_at)`.

### 4.6. `export_jobs`

| Alan | Tip | Kısıt | Açıklama |
|---|---|---|---|
| `id` | TEXT | PK | UUID |
| `export_type` | TEXT | NOT NULL | `report`, `photos`, `backup` |
| `status` | TEXT | NOT NULL | Aşağıdaki durumlar |
| `started_at` | TEXT | NULL | |
| `completed_at` | TEXT | NULL | |
| `file_path` | TEXT | NULL | Üretilen dosyanın URI'si |
| `file_name` | TEXT | NULL | |
| `total_files` | INTEGER | NOT NULL, default 0 | |
| `processed_files` | INTEGER | NOT NULL, default 0 | |
| `total_bytes` | INTEGER | NOT NULL, default 0 | |
| `processed_bytes` | INTEGER | NOT NULL, default 0 | |
| `error_message` | TEXT | NULL | |
| `options_json` | TEXT | NULL | Rapor/fotoğraf seçenekleri |
| `created_at` | TEXT | NOT NULL | |

Durumlar: `PENDING`, `PREPARING`, `PROCESSING`, `READY`, `SHARED`, `FAILED`,
`CANCELLED`.

> `SHARED` yalnızca paylaşım ekranına teslimi gösterir. Hedef cihaza kayıt
> doğrulanamaz; arayüz bu nedenle "bilgisayara kaydedildi" demez.

### 4.7. `export_items`

| Alan | Tip | Kısıt | Açıklama |
|---|---|---|---|
| `id` | TEXT | PK | UUID |
| `job_id` | TEXT | NOT NULL, FK → `export_jobs(id)` ON DELETE CASCADE | |
| `kind` | TEXT | NOT NULL | `file`, `photo`, `database`… |
| `source_path` | TEXT | NULL | |
| `target_path` | TEXT | NULL | Arşiv içi yol |
| `status` | TEXT | NOT NULL | |
| `error_message` | TEXT | NULL | |

İndeks: `(job_id)`.

### 4.8. `subscription_cache` (kullanımda)

| Alan | Tip | Kısıt | Açıklama |
|---|---|---|---|
| `id` | INTEGER | PK, `CHECK (id = 1)` | Tek satır |
| `plan` | TEXT | NOT NULL, default `free` | `free`, `premium`, `premium_plus` |
| `status` | TEXT | NOT NULL, default `none` | `none`, `active`, `grace`, `expired`, `refunded` |
| `store` | TEXT | NULL | `google`, `apple` |
| `product_id` | TEXT | NULL | Mağaza ürün kimliği |
| `expires_at` | TEXT | NULL | |
| `verified_at` | TEXT | NULL | Son sunucu doğrulaması |
| `offline_grace_days` | INTEGER | NOT NULL, default 7 | Çevrimdışı tolerans |

Okuma/yazma `mobile/src/services/entitlement.ts`, değerlendirme
`mobile/src/lib/entitlement.ts` içindedir. Bu tablo **cihaza özgüdür** ve
yedeğe/geri yüklemeye dahil edilmez.

### 4.9. Geri yüklemede birleştirilen tablolar

Sıra: `asset_types` → `assets` → `entries` → `media`.

| Tablo | Kural |
|---|---|
| `asset_types` | `slug` çakışırsa ad/üst/sıra güncellenir |
| `assets` | `id` (UUID) çakışırsa yalnızca daha yeni `updated_at` kazanır |
| `entries` | `id` çakışırsa yalnızca daha yeni `updated_at` kazanır |
| `media` | `INSERT OR IGNORE`; yerel silme işareti korunur |

`export_jobs`, `export_items`, `subscription_cache` ve `meta` geri yüklenmez;
bunlar cihaza özgüdür.

---

## 5. Aktarım merkezi

### 5.1. Aktarım türleri

| Tür | Çıktı | Biçim | Ücret | Aşama |
|---|---|---|---|---|
| Rapor | Varlık geçmişi, fotoğraf gelişimi, ölçüm, tüm varlıklar, varlık özeti, ölçüm karşılaştırma | PDF / CSV / XLSX | Ücretsiz | 1–2 ✅ |
| Fotoğraf arşivi | Orijinal fotoğraflar + metadata | ZIP | Ücretsiz | 2 ✅ |
| Tam yedek | Veritabanı + medya + metadata | `.izleer` (ZIP) | Ücretsiz | 2 ✅ |
| Geri yükleme | Başka cihazdan gelen arşiv | `.izleer` | Ücretsiz | 2 ✅ |
| QR ile gönder | Metin verileri (fotoğrafsız) | Animasyonlu çok kareli QR | Ücretsiz | 5 ✅ |
| QR ile al | Metin verileri (fotoğrafsız) | Kamera + birleştirme | Ücretsiz | 5 ✅ |

Dosya teslim yöntemi **işletim sistemi paylaşım ekranıdır**. QR aktarımı internet
ve sunucu gerektirmeden iki telefon arasında çalışır; Wi-Fi/LAN aktarımı ise
native HTTP sunucusu ve development build gerektirdiği için ertelenmiştir.
Masaüstü uygulaması gerekmez.

### 5.2. Rapor türleri

| Tür | Kapsam | İçerik |
|---|---|---|
| Varlık geçmişi | Tek varlık | Kronolojik kayıtlar, notlar, ölçümler, fotoğraflar |
| Fotoğraf gelişimi | Tek varlık | Tarihli fotoğraf albümü |
| Ölçüm raporu | Seçili varlıklar | Ölçüm tablosu, birimler |
| Tüm varlıklar | Tümü veya seçim | Varlık özetleri + kayıtlar |
| Varlık özeti | Tümü veya seçim | Tür, durum, edinme, konum, kayıt/fotoğraf sayısı, son hareket, bekleyen hatırlatma |
| Ölçüm karşılaştırma | Tümü veya seçim | Birim bazında ölçüm sayısı, ilk/son değer, min/max, değişim ve yüzde değişim |

**Varlık özeti** fotoğraf içermez; kayıt ve fotoğraf sayıları seçilen tarih
aralığına, bekleyen hatırlatmalar tüm arşive göre hesaplanır. **Ölçüm
karşılaştırma** tek ölçümlü birimleri de listeler; yüzde değişim ilk değere
göre hesaplanır ve ilk değer 0 ise gösterilmez. Her iki şablon da PDF, CSV ve
XLSX olarak üretilebilir; PDF'te tablolar varlık bölümlerinden önce gelir.

PDF'e en fazla **28 fotoğraf** (varlık başına 8, dosya başına 2,5 MB) eklenir.
Tam fotoğraf arşivi için "Fotoğrafları aktar" kullanılır. Rapor tamamen cihazda
üretilir; sunucuya veri gitmez.

### 5.3. Fotoğraf arşivi yapısı

```
izleer-fotograflar-20261127-1430.zip
├── Canlılar/
│   └── Delice-Zeytin/
│       ├── 2026-03-12_Ilk-Kayit/
│       │   └── foto_001.jpg
│       └── 2026-04-20_Budama/
│           └── foto_001.jpg
└── metadata/
    ├── kayitlar.csv
    └── export_info.json
```

Klasör kuralı: **varlık türü / varlık adı / tarih_kayıt başlığı**. Dosya adları
`foto_001.jpg` biçiminde sıralıdır; özgün bilgiler CSV'de korunur.

`metadata/kayitlar.csv` sütunları:

| Sütun | Açıklama |
|---|---|
| Arşiv yolu | ZIP içindeki göreli yol |
| Varlık | Varlık adı |
| Varlık türü | Tür adı |
| Kayıt | Bağlı kayıt başlığı |
| Kayıt türü | `maintenance`, `photo`… |
| Tarih | Kayıt tarihi |
| Kaynak yol | Cihazdaki özgün `media/` yolu |
| Boyut (bayt) | Dosya boyutu |
| Medya kimliği | UUID |
| Varlık kimliği | UUID |

Seçenekler: tüm fotoğraflar veya seçili varlıklar, tarih aralığı, metadata CSV.
Orijinal dosyalar **silinmez veya değiştirilmez**; yalnızca okunur.

### 5.4. İş durumu ve ilerleme

Her aktarım `export_jobs` satırı oluşturur. İlerleme `processed_files/total_files`
veya `processed_bytes/total_bytes` üzerinden yüzde olarak gösterilir. Uygulama
kapanırsa iş `PROCESSING` kalır; kullanıcı yeni iş başlatabilir. Otomatik kaldığı
yerden devam Aşama 5 kapsamındadır; mevcut sürüm güvenli yeniden başlatma sunar.

### 5.5. QR ile cihazdan cihaza aktarım

QR aktarımı tamamen **çevrimdışıdır**: sunucu, Wi-Fi veya veri bağlantısı
kullanmaz. Gönderen telefon veritabanı anlık görüntüsünü sıkıştırıp QR karelerine
böler; alıcı telefon kamerayla kareleri toplar ve mevcut arşiviyle birleştirir.
Expo Go ile çalışır; development build gerekmez.

**Taşınan veriler:** varlık türleri, varlıklar (kapak yolu hariç), kayıtlar,
ölçümler ve hatırlatmalar. **Taşınmayanlar:** fotoğraf dosyaları, medya satırları,
kapak görselleri, aktarım işi geçmişi ve abonelik önbelleği. Fotoğraflı tam
aktarım için `.izleer` yedeği kullanılır.

**Kare biçimi:**

```
IZLQ1|<transferId>|<index>/<total>|<checksum>|<rawBytes>|<chunk>
```

- JSON → gzip → base64; base64 metni 1600 karakterlik parçalara bölünür.
- En fazla 240 kare; açılmış JSON en fazla 4 MB. Daha büyük arşivler reddedilir
  ve kullanıcı `.izleer` yedeğine yönlendirilir.
- `checksum`, base64 metninin FNV-1a 32 bit özetidir; `rawBytes` açılmış JSON
  boyutudur ve gzip çıktısı bu tamponla doğrulanır.
- Kareler 600 ms aralıkla otomatik yenilenir; alıcı sırasız ve yinelenen kareleri
  kabul eder. Yeni bir `transferId` görülürse ilerleme sıfırlanır.
- Alıcı yükü şemaya göre doğrular (bilinmeyen tür, eksik alan, sayı tutarsızlığı
  reddedilir); ancak doğrulama geçerse yazma yapılır.

**Birleştirme kuralları** `.izleer` geri yüklemesiyle aynıdır: UUID üzerinden
UPSERT, `updated_at` daha yeni olan kazanır, hiçbir kayıt silinmez, alıcıdaki
mevcut kapak ve medya korunur. İşlem tek transaction içinde çalışır ve
`PRAGMA foreign_key_check` ile doğrulanır.

---

## 6. `.izleer` tam yedek formatı

### 6.1. Arşiv yapısı

```
izleer-yedek-20261127-1430.izleer   (ZIP)
├── manifest.json
├── database.sqlite
├── assets/
│   ├── varlik-slug/
│   │   └── 2026-04-20_Budama/
│   │       └── foto_001.jpg
│   └── ...
└── metadata/
    ├── kategoriler.json
    ├── arsiv.json
    └── export_info.json
```

### 6.2. `manifest.json`

| Alan | Tip | Açıklama |
|---|---|---|
| `format` | string | `izleer-backup` |
| `formatVersion` | number | 1 |
| `archiveId` | string | UUID; yinelenen yüklemeyi ayırt eder |
| `appVersion` | string | Örn. `0.1.0` |
| `label` | string? | Kullanıcı etiketi |
| `createdAt` | string | ISO 8601 |
| `counts.assets` | number | |
| `counts.entries` | number | |
| `counts.media` | number | |
| `counts.types` | number | |
| `bytes.database` | number | |
| `bytes.media` | number | |
| `bytes.total` | number | |
| `files` | object | Arşiv yolu → `{ bytes, sha256 }` |
| `mediaRoot` | string | `assets` |
| `device.platform` | string | `android`, `ios`, `web` |
| `device.databaseSchema` | number | SQLite şema sürümü |

`metadata/kategoriler.json`: varlık türü ağacının taşınabilir kopyası.
`metadata/arsiv.json`: `database.sqlite` ile aynı anlık görüntüden üretilen,
camelCase alanlı JSON kopyası (`izleer-archive`, sürüm 1). Web görüntüleyici
SQLite çalıştırmadan bu dosyayı okur; geri yükleme bu dosyayı kullanmaz.
`metadata/export_info.json`: arşiv kimliği, seçenekler ve insan okunur açıklama.

### 6.3. Tutarlı anlık görüntü

Yedek, SQLite dosyasını doğrudan kopyalamaz. `PRAGMA wal_checkpoint` sonrası
`serializeAsync()` ile **tutarlı bir anlık görüntü** alınır; yazma işlemleriyle
çakışma önlenir. Medya dosyaları STORE, JSON ve veritabanı DEFLATE ile sıkıştırılır.

### 6.4. Geri yükleme algoritması

1. Kullanıcı `.izleer` dosyasını seçer (`expo-document-picker`).
2. `manifest.json` okunur; format ve sürüm doğrulanır.
3. `database.sqlite` çıkarılır; SHA-256 manifest ile karşılaştırılır.
4. Geçici veritabanı `useNewConnection` ile açılır; tablo/şema kontrolü yapılır.
5. Manifestteki her `assets/…` dosyası için:
   - yol güvenliği (`..`, mutlak yol) kontrol edilir,
   - SHA-256 doğrulanır,
   - eksik dosya varsa geri yükleme **engellenir**.
6. Önizleme gösterilir: varlık/kayıt/medya sayıları, boyut, eksik dosyalar.
7. Kullanıcı onaylarsa **önce mevcut arşivin güvenlik yedeği** alınır.
8. Tek işlemde (`withTransactionAsync`):
   - kaynak veritabanı `ATTACH` edilir,
   - `asset_types`, `assets`, `entries`, `media` sırayla birleştirilir,
   - `PRAGMA foreign_key_check` çalıştırılır,
   - hata varsa tüm işlem geri alınır.
9. Medya dosyaları `media/` altına kopyalanır; var olan dosya atlanır.
10. `markRestoreCompleted(archiveId, archiveName)` ile meta kaydı yazılır.
11. Geçici dosyalar temizlenir.

### 6.5. Güvenlik kuralları

- Yedekleme **orijinal veriyi değiştirmez veya silmez**.
- Geri yükleme öncesi güvenlik yedeği zorunludur.
- Aynı arşiv iki kez yüklenirse UUID sayesinde **çift kayıt oluşmaz**.
- Bozuk/eksik arşiv geri yüklenmez.
- Yol geçişi (`../../`) ve mutlak yollar reddedilir.
- Ham ödeme bilgisi veya kredi kartı verisi hiçbir zaman saklanmaz.
- **Parola koruması bu sürümde yoktur.** JSZip şifreleme desteklemediği için
  arayüz bunu dürüstçe belirtir; AES parola koruması Aşama 5'tedir.

### 6.6. Web `.izleer` görüntüleyici (Aşama 4)

Web uygulamasında `/ice-aktar` sayfası yedeği **hesap açmadan** ve dosyayı
**sunucuya yüklemeden** açar. Dosya tarayıcıda `jszip` ile çözülür; veri
`metadata/arsiv.json` dosyasından okunur, fotoğraflar ZIP içinden blob URL
olarak üretilir. Sayfa kapanınca URL'ler serbest bırakılır.

| Bileşen | Yol | Not |
|---|---|---|
| Sayfa | `web/app/ice-aktar/page.tsx` | Herkese açık, `(app)` kabuğu dışında |
| Arayüz | `web/components/ArchiveImporter.tsx` | Dosya seçimi, özet, varlık listesi, fotoğraf, ölçüm grafiği ve zaman çizelgesi |
| Doğrulama | `web/lib/izleer-import.ts` | Manifest/JSON şema doğrulaması, yol güvenliği, filtreler, `measurementSeries` |
| CSV | `web/lib/izleer-csv.ts` | Tüm arşiv ve tek varlık için istemci tarafı CSV |
| Bağlantı | `web/components/AuthForm.tsx` | Giriş/kayıt ekranından “Yedeğimi görüntüle” |

Ölçüm grafiği: bir varlığın ölçüm kayıtları birime göre gruplanır ve eskiden
yeniye sıralanır; en az iki nokta olan her birim için SVG çizgi grafiği ve en
düşük/en yüksek değerler gösterilir. Tek ölçümlü birimler yalnızca zaman
çizelgesinde kalır.

Yazdırma: “Tüm arşivi yazdır” tarayıcıda bir rapor önizlemesi açar. Rapor tüm
varlıkları, açıklamaları, ölçüm grafiklerini, zaman çizelgelerini ve
fotoğrafları içerir; her varlık yeni sayfada başlar. Fotoğraf bütçesi varlık
sayısına göre paylaştırılır (varlık başına en fazla 6, toplam en fazla 120).
Önizleme fotoğrafları hazırlanana kadar yazdırma düğmesi kilitlidir. Rapor
tarayıcının yazdır/PDF akışıyla kâğıda veya PDF'e alınır; ayrı bir sunucu
PDF üretimi yoktur.

Fotoğraf karşılaştırma: varlık detayındaki “Fotoğrafları karşılaştır”
düğmesi iki fotoğrafı yan yana açar. Varsayılan olarak en eski ve en yeni
fotoğraf seçilir; iki açılır listeden başka fotoğraflar seçilebilir, “Yer
değiştir” ile taraflar değiştirilebilir ve “En eski ve en yeni” ile başlangıç
seçimine dönülebilir. Her panelde tarih ve dosya boyutu gösterilir.
Karşılaştırma yalnızca tarayıcıda çalışır ve yazdırma raporuna girmez.

Düzen seçenekleri: yazdırma önizlemesindeki “Düzen” paneli bölümleri
(açıklamalar, fotoğraflar, ölçüm grafiği, zaman çizelgesi), fotoğraf boyutunu
(küçük/orta/büyük) ve her varlığın yeni sayfada başlamasını açar/kapatır.
“Varsayılan düzen” seçenekleri ilk hâline döndürür. Seçimler yalnızca o oturum
için geçerlidir, yazdırılan çıktıya uygulanır ve ayarlar yazdırmada görünmez.

Sınırlar: yalnızca salt okunur görüntüleme, yazdırma, ölçüm grafiği, fotoğraf
karşılaştırma ve CSV
indirme vardır; düzenleme, geri yükleme ve PDF dışa aktarma mobil uygulamada
yapılır. Tarayıcı
görüntüleyici en fazla 1 GB'lık yedeği açar; daha büyük arşivler için mobil
uygulamadaki fotoğraf ZIP'i kullanılmalıdır. Görüntüleyici
`metadata/arsiv.json` içeren yedekleri okur; bu dosyayı içermeyen eski
yedekler için güncel uygulamayla yeni yedek alınması istenir.

Sayfa arayüzü sitenin dört dilini (`tr`, `en`, `de`, `fr`, `es`) izler; dil
`vh_locale` çerezinden gelir. Doğrulama hataları, tarih/sayı/bayt biçimleri,
ölçüm grafiği etiketleri ve CSV başlıkları da seçilen dilde üretilir. Yedekteki
kullanıcı verisi (varlık adları, notlar, yedek etiketi) doğal olarak olduğu
gibi kalır ve çevrilmez.

---

## 7. Abonelik modeli (Aşama 3)

### 7.1. Planlar

| Plan | Yıllık fiyat (örnek) | Temel özellikler |
|---|---|---|
| **Free** | $0 | Sınırsız yerel varlık/kayıt/fotoğraf, temel raporlar, fotoğraf arşivi, tam yedek, geri yükleme |
| **Premium** | $10 | Gelişmiş fotoğraf karşılaştırma, ölçüm/gelişim grafikleri, gelişmiş raporlar, gelişmiş arşiv özellikleri, reklamsız |
| **Premium Plus** | $20 | Premium + ileri analiz, çoklu cihaz/öncelikli özellikler (paket politikasına göre) |

Mağaza bölgesel fiyatlandırması geçerlidir. **Kendi verisini dışa aktarma ve
yedekleme her planda ücretsizdir.** Yerel depolama için "sınırsız" sözü verilmez;
cihaz kapasitesi doğal sınırdır ve uygulama kullanımı gösterir.

### 7.2. Yetki matrisi

| Yetenek | Free | Premium | Plus |
|---|---|---|---|
| Yerel varlık/kayıt/ölçüm/hatırlatma | ✅ | ✅ | ✅ |
| Fotoğraf ekleme ve görüntüleme | ✅ | ✅ | ✅ |
| PDF/CSV/XLSX temel rapor | ✅ | ✅ | ✅ |
| Fotoğraf ZIP arşivi | ✅ | ✅ | ✅ |
| Tam `.izleer` yedek + geri yükleme | ✅ | ✅ | ✅ |
| Gelişmiş fotoğraf karşılaştırma | — | ✅ | ✅ |
| Ölçüm/gelişim grafikleri | — | ✅ | ✅ |
| Gelişmiş rapor şablonları | — | ✅ | ✅ |
| Reklamsız kullanım | — | ✅ | ✅ |
| İleri analiz / çoklu cihaz | — | — | ✅ |

> Not: Bu sürümde reklam yoktur ve satın alma ekranı yoktur. Yukarıdaki tablo
> Aşama 3 için hedef politikadır. Mağaza SDK'sı gelene kadar hiçbir yerel özellik
> plana göre kilitlenmez; ölçüm grafiği bu nedenle şimdilik herkese açıktır.
> Kilitler mağaza akışıyla birlikte devreye alınacaktır.

### 7.3. Bulut tabloları (yeniden oluşturuldu)

Kullanıcı verisi buluta taşınmaz; yalnızca hesap ve satın alma doğrulaması tutulur.

**`billing_accounts`**

| Alan | Tip | Kısıt |
|---|---|---|
| `id` | UUID | PK |
| `email` | TEXT | UNIQUE |
| `auth_provider` | TEXT | `supabase`, `apple`, `google` |
| `created_at` | TIMESTAMPTZ | NOT NULL |

**`store_transactions`**

| Alan | Tip | Kısıt |
|---|---|---|
| `id` | UUID | PK |
| `account_id` | UUID | FK → `billing_accounts(id)` |
| `store` | TEXT | `google`, `apple` |
| `product_id` | TEXT | Mağaza ürün kimliği |
| `transaction_ref` | TEXT | UNIQUE; purchase token / originalTransactionId |
| `purchase_at` | TIMESTAMPTZ | |
| `expires_at` | TIMESTAMPTZ | |
| `status` | TEXT | `pending`, `active`, `grace`, `expired`, `refunded`, `revoked` |
| `verification_result` | TEXT | Ham yanıtın özeti |
| `receipt_hash` | TEXT | Ham makbuzun SHA-256'sı |
| `last_checked_at` | TIMESTAMPTZ | |
| `created_at` / `updated_at` | TIMESTAMPTZ | |

**`subscription_entitlements`**

| Alan | Tip | Kısıt |
|---|---|---|
| `account_id` | UUID | PK, FK |
| `plan` | TEXT | `free`, `premium`, `premium_plus` |
| `status` | TEXT | `none`, `active`, `grace`, `expired`, `refunded` |
| `source_transaction_id` | UUID | FK |
| `expires_at` | TIMESTAMPTZ | |
| `verified_at` | TIMESTAMPTZ | |
| `offline_grace_days` | INTEGER | default 7 |
| `updated_at` | TIMESTAMPTZ | |

**`store_events`**

| Alan | Tip | Kısıt |
|---|---|---|
| `id` | UUID | PK |
| `store` | TEXT | |
| `event_type` | TEXT | |
| `transaction_ref` | TEXT | |
| `payload_hash` | TEXT | |
| `received_at` | TIMESTAMPTZ | |
| `processed_at` | TIMESTAMPTZ | |
| `result` | TEXT | |

Aynı mağaza işlemi birden fazla İzleer hesabına bağlanamaz; bu kontrol
`transaction_ref` benzersizliği ve hesap ilişkilendirmesiyle yapılır.

### 7.4. API uçları (Aşama 3)

Mevcut Fastify API'ye eklendi (`api/src/routes/billing.ts`, `api/src/lib/billing.ts`);
ASP.NET Core'a taşınmadı. Mağaza kimlik bilgileri tanımlanana kadar uçlar
`503 BILLING_NOT_CONFIGURED` döner; istemci bu durumda satın alma başlatmaz.

| Yöntem | Yol | Görev | Durum |
|---|---|---|---|
| `POST` | `/v1/billing/google/verify` | Purchase token'ı Google Play Developer API ile doğrular | ✅ |
| `POST` | `/v1/billing/apple/verify` | StoreKit imzalı işlemi doğrular | ✅ |
| `GET` | `/v1/billing/status` | Hesabın güncel plan/yetki durumunu döner | ✅ |
| `POST` | `/v1/billing/restore` | Mağaza satın alımlarını hesaba geri bağlar | ✅ |
| `POST` | `/v1/webhooks/google` | Google gerçek zamanlı bildirimleri | ✅* |
| `POST` | `/v1/webhooks/apple` | App Store Server Notifications V2 | ✅ |
| `GET` | `/v1/billing/products` | Mağaza ürün kimlikleri ve yetki meta verisi | ✅ |

\* Google Pub/Sub push ucu `GOOGLE_PLAY_WEBHOOK_AUDIENCE` ile OIDC jetonu
doğrular; bu tanımlı değilse `x-izleer-webhook-secret` header'ındaki
`GOOGLE_PLAY_WEBHOOK_SECRET` kullanılır. Üretimde OIDC önerilir. Apple
webhook'u JWS imzasını Apple kök sertifikasına kadar doğrular.

Örnek `POST /v1/billing/google/verify` gövdesi:

```json
{
  "accountId": "uuid",
  "productId": "izleer_premium_yearly",
  "purchaseToken": "…",
  "packageName": "app.izleer.mobile"
}
```

Yanıt:

```json
{
  "plan": "premium",
  "status": "active",
  "expiresAt": "2027-11-27T00:00:00Z",
  "verifiedAt": "2026-11-27T12:00:00Z",
  "offlineGraceDays": 7
}
```

### 7.5. Satın alma akışı

1. Kullanıcı Premium'a dokunur.
2. Google Play / App Store ödeme ekranı açılır.
3. Mağaza işlemi tamamlanır; uygulama **hemen Premium açmaz**.
4. Uygulama purchase token / imzalı işlemi API'ye gönderir.
5. API mağaza sunucusuyla doğrular; bekleyen ödeme yetki vermez.
6. API `subscription_entitlements` kaydını günceller.
7. Uygulama yanıtı `subscription_cache` tablosuna yazar.
8. Premium özellikleri açılır.

"Satın alımlarımı geri yükle" ve "Abonelik durumumu kontrol et" aynı uçları
kullanır. Kullanıcı hesabı cihaz kimliğine değil, İzleer hesabına bağlanır;
telefon değişikliği aboneliği kaybettirmez.

### 7.6. Çevrimdışı yetki politikası

- Daha önce doğrulanmış Premium, internet kesildi diye hemen kapanmaz.
- Önbellek `verified_at + offline_grace_days` (varsayılan 7 gün) içinde geçerlidir.
- Abonelik süresi dolmuşsa yetki kaldırılır.
- Uzun süre doğrulama alınamazsa kullanıcıya bağlantı uyarısı gösterilir.
- **Yerel veriler hiçbir zaman abonelik nedeniyle silinmez.** Temel görüntüleme
  ve dışa aktarma erişimi korunur.
- İade/iptal durumları durum tabanlı yönetilir; tek `isPremium` bayrağı kullanılmaz.

### 7.7. Durum geçişleri

```
none → pending → active → grace → expired
                  │        │
                  │        └── yenileme → active
                  ├── refunded
                  └── revoked
```

`pending` durumu Premium yetkisi vermez. `grace` döneminde mağaza politikasına
göre sınırlı erişim verilebilir; veri erişimi her durumda açıktır.

### 7.8. Sunucu uygulaması (tamamlandı)

| Bileşen | Yol | Not |
|---|---|---|
| Veritabanı | `db/migrations/019_billing.sql` | `store_transactions`, `subscription_entitlements`, `store_events` |
| Doğrulama | `api/src/lib/billing.ts` | Google Play `subscriptionsv2`, Apple App Store Server API, JWS zincir doğrulaması |
| Uçlar | `api/src/routes/billing.ts` | verify, status, restore, products, webhook |
| Ortam | `api/.env.example` | `GOOGLE_PLAY_*`, `APPLE_*`, `BILLING_*` |
| Testler | `api/tests/billing.test.ts` | Ürün eşleme, durum eşleme, JWS/OIDC reddi (16 test) |

Taze kurulum notu: `010b_asset_type_parent_seed.sql`, `011_bonsai_type.sql` için
gerekli üst türleri önceden ekler. Böylece `db:migrate` seed'den önce de hatasız
çalışır; mevcut veritabanlarında etkisizdir. Tam taze kurulum (`db:migrate` →
`db:seed`) boş bir PostgreSQL kümesinde uçtan uca doğrulanmıştır: 25 varlık türü,
`canli-bitki-bonsai` doğru üst türle (3 alan), üst türde 6 alan, 100 çeviri,
4 demo kullanıcı ve 12 demo varlık oluşur; seed ikinci kez çalıştırıldığında
sayılar değişmez (idempotent). `019_billing.sql` aynı kümede uygulanmış; satın
alma, idempotent tekrar, hesap sahipliği (409), süre dolumu ve olay tekrarının
engellenmesi gerçek veritabanında doğrulanmıştır.

Güvenlik notları:

- Aynı mağaza işlemi (`store` + `transaction_ref`) ikinci bir hesaba bağlanamaz.
- Google purchase token'ı, Apple `originalTransactionId`'si kimlik olarak kullanılır.
- Google aboneliği doğrulama sırasında onaylanır (`acknowledge`); onay hatası
  erişimi kesmez, sonraki doğrulamada yeniden denenir.
- Apple JWS'i `x5c` zinciri ve Apple Root CA - G3 üzerinden doğrulanır; imza
  geçmezse makbuz reddedilir.
- Ham makbuz saklanmaz; yalnızca durum/bitiş özeti ve SHA-256 özeti tutulur.
- Yetki, etkin işlemler arasından en yüksek plan (Plus > Premium) seçilerek
  hesaplanır; etkin işlem yoksa plan `free` olur, **veri silinmez**.

Hâlâ eksik olan: mobil uygulamada `expo-iap` / StoreKit istemcisi, development
build, mağaza ürünlerinin oluşturulması ve gerçek cihazda satın alma testi.
Bu adımlar mağaza kimlik bilgileri olmadan doğrulanamaz.

> Adlandırma notu: API planı `plus` olarak döner; mobil `subscription_cache`
> tablosu `premium_plus` adını kullanır. Eşleme `mobile/src/lib/entitlement.ts`
> içindeki `mapApiPlan` ile yapılır.

### 7.9. Mobil hesap ve yetki önbelleği (tamamlandı)

| Bileşen | Yol | Not |
|---|---|---|
| API istemcisi | `mobile/src/services/api.ts` | Oturum, `/v1/auth/*`, `/v1/billing/*`; 15 sn zaman aşımı |
| Oturum deposu | `mobile/src/lib/session-store.ts` | `expo-secure-store` (Keychain/Keystore); web'de SQLite geri dönüşü |
| Yetki önbelleği | `mobile/src/services/entitlement.ts` | `subscription_cache` okuma/yazma, sunucu yenileme |
| Saf kurallar | `mobile/src/lib/entitlement.ts` | Plan eşleme, 7 günlük tolerans, durum etiketleri |
| Ekran | `mobile/app/account.tsx` | Giriş/kayıt, plan durumu, doğrula, çıkış |
| Ayarlar | `mobile/app/(tabs)/settings.tsx` | Etkin plan kartı ve hesap bağlantısı |
| Ortam | `mobile/.env.example` | `EXPO_PUBLIC_API_URL` |
| Testler | `mobile/src/lib/__tests__/entitlement.test.ts` | Plan eşleme ve tolerans sınırları (19 test) |

Davranış:

- Giriş yapılmadan da uygulama tam çalışır; plan `Ücretsiz` görünür.
- Uygulama açılışında yetki arka planda tazelenir; çevrimdışıysa önbellek
  kullanılır ve açılış gecikmez.
- Giriş sonrası `/v1/billing/status` çağrılır ve sonuç cihaza yazılır.
- Son doğrulamadan itibaren `offlineGraceDays` (7 gün) boyunca internet olmadan
  plan geçerli sayılır; `offline_grace` durumu kullanıcıya bildirilir.
- Tolerans dolunca plan ücretsize döner; **hiçbir veri silinmez** ve dışa
  aktarma açık kalır.
- Sunucu `401` dönerse yerel oturum ve yetki temizlenir, arşiv korunur.
- Oturum jetonu iOS/Android'de `expo-secure-store` (Keychain/Keystore) ile
  saklanır; web'de SecureStore olmadığı için SQLite `meta` tablosuna geri
  düşülür. Eski sürümden kalan düz metin kayıt ilk okumada güvenli depoya
  taşınır.

---

## 8. Fonksiyonel gereksinimler

Öncelikler: **P1** ilk sürüm, **P2** sonraki geliştirme, **P3** ileri aşama.
PDF'in gereksinim tablosu boş geldiği için bu tablo anlatıdan yeniden üretilmiştir.

| ID | Gereksinim | Öncelik | Durum |
|---|---|---|---|
| FR-01 | Varlık oluşturma, düzenleme, arşivleme, yumuşak silme | P1 | ✅ |
| FR-02 | 9 türde zaman çizelgesi kaydı | P1 | ✅ |
| FR-03 | Ölçüm değeri/birimi ve hatırlatma | P1 | ✅ |
| FR-04 | Galeri/kameradan fotoğraf; orijinali koruma | P1 | ✅ |
| FR-05 | SQLite şeması ve migration | P1 | ✅ |
| FR-06 | Cihazda PDF/CSV/XLSX rapor | P1 | ✅ |
| FR-07 | Klasörlü fotoğraf ZIP + metadata | P1 | ✅ |
| FR-08 | Tutarlı SQLite anlık görüntülü `.izleer` yedeği | P1 | ✅ |
| FR-09 | Doğrulamalı, birleştiren geri yükleme + ön yedek | P1 | ✅ |
| FR-10 | İlerleme göstergesi ve güvenli yeniden başlatma | P1 | ✅ |
| FR-11 | İşletim sistemi paylaşım ekranı | P1 | ✅ |
| FR-12 | SHA-256 bütünlük doğrulaması | P1 | ✅ |
| FR-13 | Dışa aktarma/yedeklemenin ücretsiz olması | P1 | ✅ |
| FR-14 | Depolama kullanımı ve önbellek temizliği | P1 | ✅ |
| FR-15 | Hesap oluşturma/giriş (Supabase Auth) | P2 | 🟡 E-posta/şifre istemcisi ✅, Supabase Auth ⏳ |
| FR-16 | Google Play Billing + sunucu doğrulama | P2 | 🟡 Sunucu ✅, istemci ⏳ |
| FR-17 | Apple StoreKit + sunucu doğrulama | P2 | 🟡 Sunucu ✅, istemci ⏳ |
| FR-18 | Satın alımları geri yükleme | P2 | 🟡 Sunucu ✅, istemci ⏳ |
| FR-19 | 7 günlük çevrimdışı yetki önbelleği | P2 | ✅ |
| FR-20 | Premium özellik kapıları | P2 | ⏳ |
| FR-21 | Mağaza abonelik yönetimi bağlantısı | P2 | ⏳ |
| FR-22 | Web'de arşiv içe aktarma | P2 | ⏳ |
| FR-23 | Gelişmiş fotoğraf karşılaştırma | P2 | ⏳ |
| FR-24 | Gelişmiş rapor şablonları | P2 | ⏳ |
| FR-25 | QR ile yerel aktarım | P3 | ✅ |
| FR-25b | Wi-Fi/LAN ile yerel aktarım | P3 | ⏳ |
| FR-26 | AES parola korumalı yedek | P3 | ⏳ |
| FR-27 | Otomatik bulut yedekleme | P3 | ⏳ |
| FR-28 | İsteğe bağlı senkronizasyon / çoklu cihaz | P3 | ⏳ |
| FR-29 | EXIF koruma/temizleme seçeneği | P3 | ⏳ |
| FR-30 | Arka planda süren aktarım | P3 | ⏳ |

---

## 9. Güvenlik ve veri kaybı kuralları

| Risk | Kural / önlem |
|---|---|
| Yedek sırasında yazma çakışması | `serializeAsync()` tutarlı anlık görüntü |
| Geri yükleme veri kaybı | Önce otomatik güvenlik yedeği |
| Çift kayıt | UUID + `archiveId`; UPSERT/IGNORE |
| Bozuk arşiv | Manifest + SHA-256 + `foreign_key_check` |
| Yol geçişi | `isSafeArchivePath`; `..` ve mutlak yol reddi |
| Kaynak dosya kaybı | Aktarımda yalnızca okuma; silme yok |
| Geçici dosya sızıntısı | `izleer-work/` temizliği; ayarlardan elle temizleme |
| Yetkisiz Premium | Sunucu doğrulaması; istemci yanıtına güvenilmez |
| Aynı işlemin çoklu hesap | `transaction_ref` benzersizliği |
| Cihaz değişikliği | Abonelik İzleer hesabına bağlı; IMEI/donanım kimliği kullanılmaz |
| Abonelik bitişi | Veri silinmez; yalnızca Premium özellikler kısıtlanır |
| EXIF/GPS | İleride kullanıcı seçimi; şimdilik orijinal korunur |

---

## 10. Test senaryoları

### 10.1. Otomatik testler (Vitest)

`npm.cmd test` şu birimleri kapsar:

- `slug`: Türkçe karakter normalizasyonu, güvenli klasör adları, arşiv yolu kontrolü.
- `format`: tarih/saat, bayt, sayı ve hatırlatma etiketleri.
- `csv`: kaçış, ayırıcı, satır sonu.
- `xlsx`: geçerli OOXML, paylaşılan dize/numara hücreleri.
- `reporthtml`: HTML kaçışı, fotoğraf yerleşimi, rapor başlıkları.
- `geo`: koordinat biçimlendirme/okuma, geçersiz değerler, ondalık sınırları, harita bağlantısı.

### 10.2. Yedekleme ve aktarım (manuel)

1. 10 varlık, 100 kayıt ve 200 fotoğraf içeren arşiv oluştur.
2. Tam yedeği oluştur ve bilgisayara aktar.
3. Yeni bir telefona uygulamayı kur.
4. Yedeği geri yükle.
5. Varlık, kayıt, fotoğraf ve ölçüm sayılarını karşılaştır.
6. Fotoğrafların açıldığını ve doğru kayıtla eşleştiğini doğrula.
7. Büyük aktarım sırasında uygulamayı kapatıp yeniden aç.
8. Bozuk veya eksik arşivin geri yüklenmesini engellediğini doğrula.
9. Aynı arşivi ikinci kez yükle; çift kayıt oluşmadığını doğrula.
10. Geri yükleme öncesi güvenlik yedeğinin oluştuğunu doğrula.

### 10.3. Hesap ve yetki önbelleği (manuel, mağaza gerekmez)

1. Hesap ekranından giriş yap; `/v1/billing/status` yanıtının planı önbelleğe yazılır.
2. Sunucuda planı değiştir; ekranda "Aboneliği sunucudan doğrula" ile yeni plan gelir.
3. Uçak moduna geç; uygulamayı yeniden aç; son plan görünmeye devam eder.
4. Cihaz saatini 8 gün ileri al; plan ücretsize döner, arşiv ve dışa aktarma açık kalır.
5. Çıkış yap; plan ücretsiz görünür, arşiv korunur.
6. Sunucu jetonu geçersizken (401) oturum kapanır ve hata mesajı görünür.

### 10.4. Ödeme (Aşama 3, gerçek mağaza derlemesi)

1. Free kullanıcı Premium satın alır.
2. Ödeme beklemede kalır; Premium açılmaz.
3. Ödeme tamamlanır; Premium açılır.
4. Kullanıcı uygulamayı silip yeniden kurar.
5. Aynı mağaza hesabıyla satın alımı geri yükler.
6. Farklı telefona geçer; aynı İzleer hesabıyla erişir.
7. Abonelik iptal edilir, süre dolmamıştır; erişim sürer.
8. Abonelik süresi dolar; Premium kapanır, veriler kalır.
9. Ödeme iade edilir; yetki kaldırılır.
10. İnternet kesilir; yetki 7 günlük önbellekten okunur.

> Bu testler Expo Go'da yapılamaz. Google Play/App Store satın almayı destekleyen
> development build ve mağaza test hesapları gerekir.

### 10.5. Cihaz kontrol listesi

- [ ] Uçak modunda varlık/kayıt/fotoğraf/rapor çalışıyor.
- [ ] Uçak modunda GPS ile konum alınabiliyor; izin reddinde elle giriş çalışıyor.
- [ ] Koordinatlı varlıkta “Haritada aç” doğru noktayı gösteriyor; çevrimdışıyken
      uyarı veriyor ve koordinat korunuyor.
- [ ] Uygulama yeniden başlatıldığında veriler kalıcı.
- [ ] Büyük fotoğraflarda bellek taşması yok.
- [ ] Paylaşım ekranı PDF, CSV, XLSX, ZIP ve `.izleer` için açılıyor.
- [ ] Android geri tuşu ve klavye davranışı doğru.
- [ ] Türkçe karakterli klasör/dosya adları bozulmuyor.
- [ ] Depolama göstergeleri ve önbellek temizliği çalışıyor.

---

## 11. Yol haritası

| Aşama | Kapsam | Durum |
|---|---|---|
| **1 — Yerel veri altyapısı** | SQLite, medya, migration, yerel rapor, veri erişimi | ✅ Tamam |
| **2 — Bilgisayara aktarım** | PDF/CSV/XLSX, fotoğraf ZIP, `.izleer`, geri yükleme, ilerleme, SHA-256 | ✅ Tamam |
| **3 — Ödeme ve yetkilendirme** | Google Play Billing, StoreKit, Fastify doğrulama, abonelik tabloları, geri yükleme | 🟡 Sunucu ✅ · hesap/önbellek ✅ · mağaza SDK'sı ⏳ |
| **4 — Web entegrasyonu** | Arşiv içe aktarma, web raporları, gelişmiş karşılaştırma | 🟡 Salt okunur `.izleer` görüntüleyici ✅ · düzenleme/rapor dışa aktarma ⏳ |
| **5 — İleri özellikler** | QR ile aktarım ✅ · Wi-Fi/LAN, otomatik bulut yedeği, isteğe bağlı senkronizasyon, çoklu cihaz ⏳ | 🟡 QR ✅ · diğerleri planlı |

**İlk sürüm kapsamı (bu teslim):** Aşama 1 + 2. Aşama 3 için sunucu tarafı
tamamlandı: veritabanı tabloları, Google/Apple doğrulama kütüphanesi, uçlar,
webhook'lar ve testler. Mobil tarafta hesap girişi, sunucudan yetki doğrulama ve
7 günlük çevrimdışı önbellek de tamamlandı. Aşama 4'ün ilk dilimi olarak web'de
hesapsız, tarayıcıda çalışan salt okunur `.izleer` görüntüleyici eklendi.
Mağaza SDK'sı ve satın alma ekranı henüz yoktur; bu nedenle uygulama hiçbir
ücret almaz ve Premium kilidi uygulamaz.

---

## 12. Bilinen sınırlar

- **Parola korumalı yedek yok.** JSZip şifreleme sunmaz; sahte bir parola alanı
  gösterilmez. AES desteği Aşama 5'tedir.
- **QR aktarımı fotoğraf taşımaz.** Kare kapasitesi nedeniyle yalnızca metin
  verileri aktarılır; fotoğraflar, medya satırları ve kapak görselleri kapsam
  dışıdır. En fazla 240 kare ve 4 MB açılmış JSON sınırı vardır. Büyük arşivler
  için `.izleer` yedeği kullanılmalıdır.
- **Wi-Fi/LAN aktarımı yok.** Native HTTP/statik sunucu modülü ve development
  build gerektirdiği için ertelendi; QR çevrimdışı ihtiyacın ilk dilimini karşılar.
- **Otomatik kaldığı yerden devam yok.** İş yeniden başlatılabilir; yarım dosya
  güvenli biçimde atılır.
- **IAP istemcisi yok.** Sunucu doğrulaması hazır ancak mobil uygulamada mağaza
  SDK'sı, ürün tanımları ve development build olmadan gerçek satın alma
  başlatılamaz ve test edilemez.
- **Rapordaki fotoğraf sayısı sınırlı.** PDF başına 28, varlık başına 8, dosya
  başına 2,5 MB. Tam arşiv için fotoğraf ZIP'i kullanılmalı.
- **Paylaşım durumu kesin değil.** `SHARED` hedefe kaydı kanıtlamaz.
- **Web/Android ürünleri ayrıdır.** Bu uygulama mevcut web ve Kotlin uygulamasının
  yerini almaz; veri modeli bilinçli olarak ayrı tutulur.
- **Web görüntüleyici salt okunur ve yeni yedeklere bağlı.** `/ice-aktar`
  düzenleme/geri yükleme yapmaz, en fazla 1 GB yedek açar ve
  `metadata/arsiv.json` içermeyen eski yedekleri açamaz; bu durumda yeni yedek
  istenir. Görüntüleme, yazdırma ve CSV indirme vardır. Yazdırma raporu tüm
  varlıkları kapsar ancak fotoğraflar varlık başına en fazla 6, toplam en fazla
  120 tanedir; tam fotoğraf arşivi için mobil uygulamadaki fotoğraf ZIP'i
  kullanılmalıdır. Arayüz site dillerini (`tr`, `en`, `de`, `fr`, `es`) izler;
  yedek içindeki kullanıcı metinleri çevrilmez.
- **EXIF politikası yok.** Orijinal dosyalar korunur; GPS temizleme seçeneği
  ileridedir.
- **GPS yalnızca ön planda ve koordinat olarak.** Konum alıcısı veri bağlantısı
  gerektirmez; ancak ters geocode (adres) çevrimdışı yapılmaz ve arka plan konum
  takibi yoktur. Kapalı alanda ilk GPS düzeltmesi gecikebilir.
- **Harita bağlantısı çevrimdışı çalışmaz.** “Haritada aç” koordinatı harita
  uygulamasına/tarayıcıya devreder; harita karoları indirilmediği için internet
  gerekir. Koordinatın kendisi cihazda saklı kalır, veri kaybı olmaz.

---

## 13. Çalıştırma ve doğrulama

```powershell
cd C:\hakan\yapay_zeka\varlik-hafizasi\mobile
npm.cmd install
npm.cmd run typecheck
npm.cmd test
npx.cmd expo export --platform android
npm.cmd start          # Expo geliştirme sunucusu
```

Android cihaz/emülatör:

```powershell
npm.cmd run android
```

> `npm.ps1` bu ortamda engellidir; `npm.cmd` / `npx.cmd` kullanın.
> Gerçek mağaza satın alımı için `expo-dev-client` ile development build gerekir.

### Teslim doğrulaması

- [x] `tsc --noEmit` temiz.
- [x] Vitest birim testleri geçiyor (110 test, 10 dosya).
- [x] Ölçüm karşılaştırma yardımcısı ve PDF tablo üreticisi test edildi: tek
      ölçümlü birimler, yüzde değişim, sıfır ilk değer, birim birleştirme,
      kaçışlama ve boş tablo durumu.
- [x] QR kodek testleri: base64, FNV-1a, kare bölme/toplama, sırasız ve yinelenen
      kare, yeni aktarımda sıfırlama, bozuk veri/bütünlük hatası, kapasite ve
      şema doğrulama (15 test).
- [x] QR gönder/al ekranları eklendi; Android `expo export` paketi üretiliyor.
- [x] Mobil varlık detayına ölçüm gelişim grafiği eklendi; birim gruplama,
      sıralama ve değişim hesabı birim testleriyle doğrulandı, Android paketi
      üretiliyor.
- [x] Android için `expo export` paketi üretiliyor.
- [x] API `tsc --noEmit`, Vitest (94 test) ve `npm run build` temiz.
- [x] Web `tsc --noEmit` ve `next build` temiz; `/ice-aktar` sayfası derleniyor.
- [x] `/ice-aktar` sentetik bir `.izleer` yedeğiyle gerçek tarayıcıda açıldı;
      özet, fotoğraf, ölçüm ve not görüntülendi, konsol hatası yok.
- [x] Web görüntüleyiciden tüm arşiv ve tek varlık CSV indirmeleri tarayıcıda
      doğrulandı; Türkçe karakterler ve ölçüm alanları doğru.
- [x] Ölçüm grafiği gerçek tarayıcıda üç noktalı sentetik arşivle doğrulandı;
      tek grafik çizildi ve CSV ile aynı üç ölçümü gösterdi, konsol hatası yok.
- [x] `/ice-aktar` arayüzü `en`, `de`, `fr`, `es` dillerinde Chromium'da
      doğrulandı: başlıklar, düğmeler, ölçüm grafiği, zaman çizelgesi, bozuk
      yedek/eski yedek hataları ve CSV başlıkları seçilen dilde; Türkçe arayüz
      metni sızmıyor, konsol hatası yok.
- [x] Tüm arşiv yazdırma raporu iki varlıklı sentetik yedekle dört dilde
      doğrulandı: iki varlık, 6 kayıt, 3 fotoğraf ve 1 grafik rapora girdi;
      ikinci varlık yazdırmada yeni sayfada başlıyor, araç çubuğu ve site
      başlığı yazdırmada gizleniyor, `window.print` çağrısı doğrulandı.
- [x] Fotoğraf karşılaştırma üç fotoğraflı sentetik yedekle dört dilde
      doğrulandı: varsayılan en eski/en yeni seçimi, tarih etiketleri, yer
      değiştirme, sıfırlama ve kapatma çalıştı; yazdırma görünümünde
      karşılaştırma gizlendi, konsol hatası yok.
- [x] Yazdırma düzeni seçenekleri iki varlıklı sentetik yedekle dört dilde
      doğrulandı: bölüm açma/kapama, fotoğraf boyutu, sayfa kırılımı ve
      varsayılana dönme çalıştı; ayarlar yazdırmada gizlendi, konsol hatası yok.
- [x] Aşama 3 veritabanı migration'ı ve doğrulama uçları eklendi; mağaza
      anahtarları tanımlanmadan uçlar `503 BILLING_NOT_CONFIGURED` döner.
- [x] Mobil hesap ekranı, oturum istemcisi ve 7 günlük çevrimdışı yetki
      önbelleği eklendi; plan eşleme ve tolerans sınırları test edildi.
- [x] Oturum jetonu iOS/Android'de `expo-secure-store` ile saklanıyor; web'de
      SQLite geri dönüşü ve eski kaydın taşınması korunuyor.
- [x] Taze PostgreSQL kümesinde tam kurulum (`db:migrate` → `db:seed`)
      doğrulandı (`010b` dahil): 25 tür, doğru bonsai üst türü, 100 çeviri,
      4 kullanıcı, 12 varlık; seed idempotent. `019` şeması ve billing akışı
      gerçek veritabanında doğrulandı.
- [x] Eksik rota yok (`/settings`, `/account`, `/transfer/jobs` dahil).
- [x] Yedek manifesti, SHA-256 ve geri yükleme birleştirme kuralları uygulanmış.
- [x] Dışa aktarma ve yedekleme ücretsiz; abonelik kapısı yok.

---

## 14. Sonraki adımlar

1. **Aşama 3 (kalan):** `expo-iap` / StoreKit istemcisi, development build,
   mağaza ürünlerinin tanımlanması ve gerçek cihazda satın alma/geri yükleme
   testleri. Ardından Premium özellik kapıları.
2. **Aşama 5:** Wi-Fi/LAN aktarımı (native HTTP sunucusu + development build),
   AES parola koruması, arka plan işleri, isteğe bağlı bulut yedekleme.
3. Supabase Auth değerlendirmesi; oturum jetonu güvenli depoya taşındı
   (`expo-secure-store`), web için SQLite geri dönüşü korunuyor.
4. Kullanıcı geri bildirimiyle yeniden oluşturulan tabloları ve öncelikleri
   gözden geçir.
