'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  ARCHIVE_SNAPSHOT_PATH,
  ArchiveImportError,
  entriesForAsset,
  isSafeMediaPath,
  mediaArchivePath,
  mediaForAsset,
  measurementSeries,
  parseArchiveSnapshot,
  parseManifest,
  typeName,
  visibleAssets,
  type BackupManifestInfo,
  type ImportedArchive,
  type ImportedAsset,
  type ImportedEntry,
  type ImportedMedia,
  type LoadedArchive,
  type MeasurementSeries,
} from '@/lib/izleer-import';
import { entryTypeLabels, formatBytes, formatDate, formatNumber } from '@/lib/format';
import { assetsCsv, entriesCsv, type CsvLabels } from '@/lib/izleer-csv';
import { useI18n, useT } from '@/lib/i18n/client';
import type { Locale } from '@/lib/i18n/config';
import type { TFunction } from '@/lib/i18n/translate';
import styles from './ArchiveImporter.module.css';

const MAX_PHOTOS = 80;
const MAX_ARCHIVE_BYTES = 1024 * 1024 * 1024;
/** Yazdırma raporunda varlık başına gösterilecek en fazla fotoğraf. */
const PRINT_PHOTOS_PER_ASSET = 6;
/** Raporun belleği şişirmemesi için toplam fotoğraf bütçesi. */
const MAX_PRINT_PHOTOS = 120;

type Status = 'idle' | 'reading' | 'ready' | 'error';

type PrintPhotoSize = 'small' | 'medium' | 'large';

interface PrintOptions {
  descriptions: boolean;
  photos: boolean;
  charts: boolean;
  timeline: boolean;
  pageBreak: boolean;
  photoSize: PrintPhotoSize;
}

const DEFAULT_PRINT_OPTIONS: PrintOptions = {
  descriptions: true,
  photos: true,
  charts: true,
  timeline: true,
  pageBreak: true,
  photoSize: 'medium',
};

function describeArchiveError(error: unknown, t: TFunction): string {
  if (error instanceof ArchiveImportError) {
    switch (error.code) {
      case 'not-backup':
        return t('Bu dosya bir izleer yedeği değil.');
      case 'unsupported-backup-version':
        return t('Yedek formatı desteklenmiyor (sürüm {version}).', {
          version: error.detail ?? '?',
        });
      case 'manifest-unreadable':
        return t('Yedek manifestosu okunamadı.');
      case 'malformed-record':
        return t('Yedek bozuk veya eksik görünüyor.');
      case 'snapshot-unreadable':
        return t('Arşiv anlık görüntüsü okunamadı veya desteklenmiyor.');
    }
  }
  if (error instanceof SyntaxError) {
    return t('Yedek bozuk veya eksik görünüyor.');
  }
  if (error instanceof Error && error.message) return error.message;
  return t('Yedek okunamadı.');
}

function entryMeasurement(entry: ImportedEntry, locale: Locale): string | null {
  if (entry.measurementValue === null) return null;
  const unit = entry.measurementUnit ? ` ${entry.measurementUnit}` : '';
  return `${formatNumber(entry.measurementValue, locale)}${unit}`;
}

function entryTypeLabel(type: string, t: TFunction): string {
  return t(entryTypeLabels[type as keyof typeof entryTypeLabels] ?? type);
}

/** Rapor fotoğraf bütçesini varlık sayısına göre paylaştırır. */
function printPhotoLimit(assetCount: number): number {
  const share = Math.floor(MAX_PRINT_PHOTOS / Math.max(1, assetCount));
  return Math.max(1, Math.min(PRINT_PHOTOS_PER_ASSET, share));
}

function downloadCsv(prefix: string, text: string): void {
  const blob = new Blob(['\ufeff' + text], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${prefix}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function safeFilePart(value: string): string {
  return (
    value
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'varlik'
  );
}

function MeasurementChart({ series }: { series: MeasurementSeries[] }) {
  const t = useT();
  const { locale } = useI18n();
  if (series.length === 0) return null;

  return (
    <div className={styles.charts}>
      {series.map((item) => {
        const values = item.entries.map((entry) => entry.measurementValue as number);
        const min = Math.min(...values);
        const max = Math.max(...values);
        const span = max - min || 1;
        const width = 320;
        const height = 90;
        const pad = 8;
        const points = values.map((value, index) => ({
          x: pad + (index / Math.max(1, values.length - 1)) * (width - pad * 2),
          y: pad + (1 - (value - min) / span) * (height - pad * 2),
        }));
        const unit = item.unit ? ` ${item.unit}` : '';
        const label = item.unit
          ? t('{unit} ölçümleri', { unit: item.unit })
          : t('Ölçümler');
        const range = t('En düşük {min}{unit} · En yüksek {max}{unit}', {
          min: formatNumber(min, locale),
          max: formatNumber(max, locale),
          unit,
        });
        return (
          <figure key={item.unit || 'unitless'} className={styles.chartCard}>
            <figcaption className={styles.chartTitle}>
              {label} · {t('{count} kayıt', { count: item.entries.length })}
            </figcaption>
            <svg
              viewBox={`0 0 ${width} ${height}`}
              className={styles.chartSvg}
              role="img"
              aria-label={`${label}, ${range}`}
            >
              <polyline
                points={points.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' ')}
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              {points.map((point, index) => (
                <circle
                  key={item.entries[index]?.id ?? index}
                  cx={point.x}
                  cy={point.y}
                  r="2.6"
                  fill="currentColor"
                />
              ))}
            </svg>
            <p className={styles.chartMeta}>{range}</p>
          </figure>
        );
      })}
    </div>
  );
}

function EntryTimeline({ entries }: { entries: ImportedEntry[] }) {
  const t = useT();
  const { locale } = useI18n();

  if (entries.length === 0) {
    return <p className={styles.empty}>{t('Bu varlıkta kayıt yok.')}</p>;
  }

  return (
    <ol className={styles.timeline}>
      {entries.map((entry) => {
        const measurement = entryMeasurement(entry, locale);
        return (
          <li key={entry.id} className={styles.timelineItem}>
            <div className={styles.timelineHead}>
              <span className={styles.entryType}>{entryTypeLabel(entry.type, t)}</span>
              <time className={styles.entryDate} dateTime={entry.occurredAt}>
                {formatDate(entry.occurredAt, locale)}
              </time>
            </div>
            <p className={styles.entryTitle}>{entry.title}</p>
            {measurement ? <p className={styles.measurement}>{measurement}</p> : null}
            {entry.note ? <p className={styles.entryNote}>{entry.note}</p> : null}
            {entry.reminderAt && !entry.reminderDone ? (
              <p className={styles.reminder}>
                {t('Hatırlatma: {date}', {
                  date: formatDate(entry.reminderAt, locale),
                })}
              </p>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

function PhotoCompare({
  media,
  photoUrls,
  assetName,
  onClose,
}: {
  media: ImportedMedia[];
  photoUrls: Record<string, string>;
  assetName: string;
  onClose: () => void;
}) {
  const t = useT();
  const { locale } = useI18n();
  const [leftId, setLeftId] = useState(media[0]?.id ?? '');
  const [rightId, setRightId] = useState(media[media.length - 1]?.id ?? '');

  const left = media.find((item) => item.id === leftId) ?? media[0];
  const right = media.find((item) => item.id === rightId) ?? media[media.length - 1];
  const options = media.map((item, index) => ({
    id: item.id,
    label: `${index + 1}. ${formatDate(item.createdAt, locale)} · ${formatBytes(item.bytes, locale)}`,
  }));

  const resetPair = () => {
    setLeftId(media[0]?.id ?? '');
    setRightId(media[media.length - 1]?.id ?? '');
  };

  const swap = () => {
    setLeftId(right?.id ?? '');
    setRightId(left?.id ?? '');
  };

  return (
    <section className={styles.compare} aria-label={t('Fotoğraf karşılaştırma')}>
      <div className={styles.compareHead}>
        <div>
          <h3 className={styles.sectionTitle}>{t('Fotoğraf karşılaştırma')}</h3>
          <p className={styles.note}>
            {t(
              'Varsayılan olarak en eski ve en yeni fotoğraf seçilir; iki fotoğrafı yan yana inceleyin.',
            )}
          </p>
        </div>
        <div className={styles.compareActions}>
          <button type="button" className={styles.smallButton} onClick={resetPair}>
            {t('En eski ve en yeni')}
          </button>
          <button type="button" className={styles.smallButton} onClick={swap}>
            {t('Yer değiştir')}
          </button>
          <button type="button" className={styles.smallButton} onClick={onClose}>
            {t('Karşılaştırmayı kapat')}
          </button>
        </div>
      </div>

      <div className={styles.compareGrid}>
        <figure className={styles.comparePane}>
          <div className={styles.compareImage}>
            {left && photoUrls[left.id] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={photoUrls[left.id]}
                alt={t('Soldaki {name} fotoğrafı', { name: assetName })}
              />
            ) : (
              <div className={styles.photoPlaceholder} aria-hidden="true" />
            )}
          </div>
          <figcaption className={styles.compareMeta}>
            <span>{left ? formatDate(left.createdAt, locale) : '—'}</span>
            {left ? <span>{formatBytes(left.bytes, locale)}</span> : null}
          </figcaption>
          <label className={styles.compareLabel}>
            {t('Sol fotoğraf')}
            <select
              className={styles.compareSelect}
              aria-label={t('Sol fotoğraf')}
              value={leftId}
              onChange={(event) => setLeftId(event.target.value)}
            >
              {options.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </figure>

        <figure className={styles.comparePane}>
          <div className={styles.compareImage}>
            {right && photoUrls[right.id] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={photoUrls[right.id]}
                alt={t('Sağdaki {name} fotoğrafı', { name: assetName })}
              />
            ) : (
              <div className={styles.photoPlaceholder} aria-hidden="true" />
            )}
          </div>
          <figcaption className={styles.compareMeta}>
            <span>{right ? formatDate(right.createdAt, locale) : '—'}</span>
            {right ? <span>{formatBytes(right.bytes, locale)}</span> : null}
          </figcaption>
          <label className={styles.compareLabel}>
            {t('Sağ fotoğraf')}
            <select
              className={styles.compareSelect}
              aria-label={t('Sağ fotoğraf')}
              value={rightId}
              onChange={(event) => setRightId(event.target.value)}
            >
              {options.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </figure>
      </div>
    </section>
  );
}

function ArchivePrintReport({
  manifest,
  archive,
  fileName,
  photoUrls,
  photosLoading,
  options,
}: {
  manifest: BackupManifestInfo;
  archive: ImportedArchive;
  fileName: string | null;
  photoUrls: Record<string, string>;
  photosLoading: boolean;
  options: PrintOptions;
}) {
  const t = useT();
  const { locale } = useI18n();
  const assets = visibleAssets(archive);
  const perAssetLimit = printPhotoLimit(assets.length);
  const generatedAt = formatDate(new Date().toISOString(), locale);
  const photoGridClass =
    options.photoSize === 'small'
      ? `${styles.photoGrid} ${styles.photoGridSmall}`
      : options.photoSize === 'large'
        ? `${styles.photoGrid} ${styles.photoGridLarge}`
        : styles.photoGrid;

  return (
    <article
      className={
        options.pageBreak ? styles.printReport : `${styles.printReport} ${styles.printNoPageBreak}`
      }
      aria-labelledby="yazdirma-raporu-baslik"
    >
      <header className={styles.printReportHeader}>
        <p className={styles.eyebrow}>{t('Yazdırma raporu')}</p>
        <h1 id="yazdirma-raporu-baslik" className={styles.viewerTitle}>
          {manifest.label || t('izleer yedeği')}
        </h1>
        <p className={styles.meta}>
          {fileName ? `${fileName} · ` : ''}
          {formatDate(manifest.createdAt, locale)} ·{' '}
          {t('uygulama {version}', { version: manifest.appVersion })}
        </p>
        <div className={styles.printStats}>
          <span>
            <strong>{formatNumber(assets.length, locale)}</strong> {t('Varlık')}
          </span>
          <span>
            <strong>{formatNumber(archive.counts.entries, locale)}</strong> {t('Kayıt')}
          </span>
          <span>
            <strong>{formatNumber(archive.counts.media, locale)}</strong> {t('Fotoğraf')}
          </span>
          <span>
            <strong>{formatNumber(archive.counts.types, locale)}</strong> {t('Kategori')}
          </span>
        </div>
        {options.photos ? (
          <p className={styles.printNote}>
            {t(
              'Rapor, yedekteki tüm varlıkları ve kayıtları içerir. Fotoğraflar varlık başına en fazla {count}, toplam en fazla {total} tanedir.',
              { count: perAssetLimit, total: MAX_PRINT_PHOTOS },
            )}
          </p>
        ) : null}
      </header>

      {assets.length === 0 ? (
        <p className={styles.empty}>{t('Bu yedekte görüntülenecek varlık yok.')}</p>
      ) : (
        assets.map((asset) => {
          const entries = entriesForAsset(archive, asset.id);
          const media = mediaForAsset(archive, asset.id);
          const series = measurementSeries(entries);
          const photos = media.slice(0, perAssetLimit).filter((item) => photoUrls[item.id]);
          const meta =
            [
              asset.location,
              asset.acquiredOn
                ? t('Edinme: {date}', {
                    date: formatDate(asset.acquiredOn, locale),
                  })
                : null,
              asset.status === 'archived' ? t('Arşivde') : null,
            ]
              .filter(Boolean)
              .join(' · ') || t('Konum ve edinme tarihi yok');

          return (
            <section key={asset.id} className={styles.printAsset}>
              <header className={styles.printAssetHeader}>
                <p className={styles.detailType}>
                  {typeName(archive, asset.typeSlug) ?? t('Tür seçilmedi')}
                </p>
                <h2 className={styles.detailTitle}>{asset.name}</h2>
                <p className={styles.meta}>{meta}</p>
                {options.descriptions && asset.description ? (
                  <p className={styles.description}>{asset.description}</p>
                ) : null}
              </header>

              {options.photos ? (
                <>
                  <h3 className={styles.sectionTitle}>{t('Fotoğraflar')}</h3>
                  {media.length === 0 ? (
                    <p className={styles.empty}>{t('Bu varlıkta fotoğraf yok.')}</p>
                  ) : (
                    <>
                      {photos.length > 0 ? (
                        <div className={photoGridClass}>
                          {photos.map((item) => (
                            <figure key={item.id} className={styles.photo}>
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={photoUrls[item.id]}
                                alt={t('{name} fotoğrafı', { name: asset.name })}
                              />
                              <figcaption>{formatBytes(item.bytes, locale)}</figcaption>
                            </figure>
                          ))}
                        </div>
                      ) : photosLoading ? (
                        <p className={styles.empty}>{t('Fotoğraflar hazırlanıyor…')}</p>
                      ) : null}
                      {media.length > perAssetLimit ? (
                        <p className={styles.note}>
                          {t('İlk {shown} fotoğraf gösteriliyor ({total} toplam).', {
                            shown: perAssetLimit,
                            total: media.length,
                          })}
                        </p>
                      ) : null}
                    </>
                  )}
                </>
              ) : null}

              {options.charts && series.length > 0 ? (
                <>
                  <h3 className={styles.sectionTitle}>{t('Ölçüm grafiği')}</h3>
                  <MeasurementChart series={series} />
                </>
              ) : null}

              {options.timeline ? (
                <>
                  <h3 className={styles.sectionTitle}>{t('Zaman çizelgesi')}</h3>
                  <EntryTimeline entries={entries} />
                </>
              ) : null}
            </section>
          );
        })
      )}

      <footer className={styles.printFooter}>
        {t(
          'Rapor {date} tarihinde tarayıcıda oluşturuldu; hiçbir veri sunucuya gönderilmedi.',
          { date: generatedAt },
        )}
      </footer>
    </article>
  );
}

export function ArchiveImporter() {
  const t = useT();
  const { locale } = useI18n();
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<LoadedArchive | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});
  const [compareOpen, setCompareOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportPhotoUrls, setReportPhotoUrls] = useState<Record<string, string>>({});
  const [reportPhotosLoading, setReportPhotosLoading] = useState(false);
  const [printOptions, setPrintOptions] = useState<PrintOptions>(DEFAULT_PRINT_OPTIONS);
  const [printSettingsOpen, setPrintSettingsOpen] = useState(false);

  const zipRef = useRef<JSZip | null>(null);
  const urlsRef = useRef<string[]>([]);
  const requestRef = useRef(0);
  const reportUrlsRef = useRef<string[]>([]);
  const reportRequestRef = useRef(0);

  const revokeUrls = useCallback(() => {
    for (const url of urlsRef.current) URL.revokeObjectURL(url);
    urlsRef.current = [];
  }, []);

  const revokeReportUrls = useCallback(() => {
    for (const url of reportUrlsRef.current) URL.revokeObjectURL(url);
    reportUrlsRef.current = [];
  }, []);

  useEffect(() => {
    return () => {
      revokeUrls();
      revokeReportUrls();
      zipRef.current = null;
    };
  }, [revokeUrls, revokeReportUrls]);

  const reset = useCallback(() => {
    revokeUrls();
    revokeReportUrls();
    reportRequestRef.current += 1;
    zipRef.current = null;
    setStatus('idle');
    setError(null);
    setFileName(null);
    setLoaded(null);
    setSelectedId(null);
    setPhotoUrls({});
    setCompareOpen(false);
    setReportOpen(false);
    setReportPhotoUrls({});
    setReportPhotosLoading(false);
    setPrintOptions(DEFAULT_PRINT_OPTIONS);
    setPrintSettingsOpen(false);
  }, [revokeUrls, revokeReportUrls]);

  const assets = useMemo(
    () => (loaded ? visibleAssets(loaded.archive) : []),
    [loaded],
  );
  const selectedAsset = useMemo(
    () => assets.find((asset) => asset.id === selectedId) ?? assets[0] ?? null,
    [assets, selectedId],
  );

  const loadPhotos = useCallback(
    async (asset: ImportedAsset | null) => {
      const zip = zipRef.current;
      revokeUrls();
      setPhotoUrls({});
      if (!zip || !asset || !loaded) return;

      const token = ++requestRef.current;
      const media = mediaForAsset(loaded.archive, asset.id).slice(0, MAX_PHOTOS);
      const next: Record<string, string> = {};

      await Promise.all(
        media.map(async (item: ImportedMedia) => {
          if (!isSafeMediaPath(item.relativePath)) return;
          const entry = zip.file(mediaArchivePath(item.relativePath));
          if (!entry) return;
          try {
            const blob = await entry.async('blob');
            if (token !== requestRef.current) return;
            const url = URL.createObjectURL(blob);
            urlsRef.current.push(url);
            next[item.id] = url;
          } catch {
            // Tek bir fotoğraf okunamazsa arşiv görüntülenmeye devam eder.
          }
        }),
      );

      if (token !== requestRef.current) {
        for (const url of Object.values(next)) URL.revokeObjectURL(url);
        return;
      }
      setPhotoUrls(next);
    },
    [loaded, revokeUrls],
  );

  useEffect(() => {
    if (status === 'ready') void loadPhotos(selectedAsset);
  }, [selectedAsset, status, loadPhotos]);

  const loadReportPhotos = useCallback(async () => {
    const zip = zipRef.current;
    revokeReportUrls();
    setReportPhotoUrls({});
    if (!zip || !loaded) {
      setReportPhotosLoading(false);
      return;
    }

    const token = ++reportRequestRef.current;
    setReportPhotosLoading(true);

    const allAssets = visibleAssets(loaded.archive);
    const perAsset = printPhotoLimit(allAssets.length);
    const tasks: ImportedMedia[] = [];
    for (const asset of allAssets) {
      for (const item of mediaForAsset(loaded.archive, asset.id).slice(0, perAsset)) {
        tasks.push(item);
        if (tasks.length >= MAX_PRINT_PHOTOS) break;
      }
      if (tasks.length >= MAX_PRINT_PHOTOS) break;
    }

    const next: Record<string, string> = {};
    await Promise.all(
      tasks.map(async (item) => {
        if (!isSafeMediaPath(item.relativePath)) return;
        const entry = zip.file(mediaArchivePath(item.relativePath));
        if (!entry) return;
        try {
          const blob = await entry.async('blob');
          if (token !== reportRequestRef.current) return;
          const url = URL.createObjectURL(blob);
          reportUrlsRef.current.push(url);
          next[item.id] = url;
        } catch {
          // Eksik bir fotoğraf yazdırma raporunu engellemez.
        }
      }),
    );

    if (token !== reportRequestRef.current) {
      for (const url of Object.values(next)) URL.revokeObjectURL(url);
      return;
    }
    setReportPhotoUrls(next);
    setReportPhotosLoading(false);
  }, [loaded, revokeReportUrls]);

  const openReport = useCallback(() => {
    setReportOpen(true);
    void loadReportPhotos();
  }, [loadReportPhotos]);

  const closeReport = useCallback(() => {
    reportRequestRef.current += 1;
    revokeReportUrls();
    setReportPhotoUrls({});
    setReportPhotosLoading(false);
    setReportOpen(false);
  }, [revokeReportUrls]);

  const openFile = useCallback(
    async (file: File) => {
      revokeUrls();
      revokeReportUrls();
      reportRequestRef.current += 1;
      zipRef.current = null;
      setStatus('reading');
      setError(null);
      setLoaded(null);
      setSelectedId(null);
      setFileName(file.name);
      setCompareOpen(false);
      setReportOpen(false);
      setReportPhotoUrls({});
      setReportPhotosLoading(false);
      setPrintOptions(DEFAULT_PRINT_OPTIONS);
      setPrintSettingsOpen(false);

      try {
        if (file.size > MAX_ARCHIVE_BYTES) {
          throw new Error(
            t(
              'Bu yedek tarayıcı görüntüleyici için çok büyük (en fazla 1 GB). Fotoğraf arşivini bilgisayara aktarmak için mobil uygulamadaki fotoğraf ZIP’ini kullanın.',
            ),
          );
        }
        const buffer = await file.arrayBuffer();
        const zip = await JSZip.loadAsync(buffer);

        const manifestFile = zip.file('manifest.json');
        if (!manifestFile) {
          throw new Error(t('Yedek manifestosu (manifest.json) bulunamadı.'));
        }
        const manifest = parseManifest(JSON.parse(await manifestFile.async('string')));

        const snapshotFile = zip.file(ARCHIVE_SNAPSHOT_PATH);
        if (!snapshotFile) {
          throw new Error(
            t(
              'Bu yedek, web görüntüleyicinin okuduğu arşiv anlık görüntüsünü içermiyor. Lütfen izleer mobil uygulamasının güncel sürümüyle yeni bir yedek alın.',
            ),
          );
        }
        const archive = parseArchiveSnapshot(JSON.parse(await snapshotFile.async('string')));

        zipRef.current = zip;
        setLoaded({ manifest, archive });
        setStatus('ready');
      } catch (caught) {
        revokeUrls();
        zipRef.current = null;
        setStatus('error');
        setError(describeArchiveError(caught, t));
      }
    },
    [revokeUrls, revokeReportUrls, t],
  );

  const onInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) void openFile(file);
    event.target.value = '';
  };

  if (!loaded) {
    return (
      <section className={styles.uploadCard} aria-labelledby="ice-aktar-baslik">
        <p className={styles.eyebrow}>{t('Yerel görüntüleyici')}</p>
        <h1 id="ice-aktar-baslik" className={styles.title}>
          {t('Yedeğinizi tarayıcıda açın')}
        </h1>
        <p className={styles.lead}>
          {t(
            '`.izleer` dosyanızı seçin; varlıklarınızı, kayıtlarınızı ve fotoğraflarınızı salt okunur olarak görüntüleyin. Dosya cihazınızdan çıkmaz, hiçbir sunucuya yüklenmez ve hesap açmanız gerekmez.',
          )}
        </p>

        <label className={styles.fileLabel}>
          <input
            type="file"
            accept=".izleer,application/zip,application/octet-stream"
            onChange={onInputChange}
            className={styles.fileInput}
            disabled={status === 'reading'}
          />
          {status === 'reading' ? t('Yedek okunuyor…') : t('Yedek dosyası seç')}
        </label>

        {error ? (
          <div className={styles.error} role="alert">
            <strong>{t('Yedek açılamadı.')}</strong>
            <span>{error}</span>
          </div>
        ) : null}

        <ul className={styles.hints}>
          <li>
            {t(
              'Yedek, izleer mobil uygulamasının “Veri ve Aktarım Merkezi” bölümünden alınır.',
            )}
          </li>
          <li>
            {t('Görüntüleme için internet gerekmez; sayfa tamamen cihazınızda çalışır.')}
          </li>
          <li>
            {t(
              'Bu ekran verinizi değiştirmez; düzenleme ve geri yükleme mobil uygulamada yapılır.',
            )}
          </li>
        </ul>
      </section>
    );
  }

  const { manifest, archive } = loaded;

  if (reportOpen) {
    const updatePrintOptions = (patch: Partial<PrintOptions>) =>
      setPrintOptions((current) => ({ ...current, ...patch }));
    const photoSizes: { value: PrintPhotoSize; label: string }[] = [
      { value: 'small', label: t('Küçük') },
      { value: 'medium', label: t('Orta') },
      { value: 'large', label: t('Büyük') },
    ];

    return (
      <div className={styles.reportPage}>
        <div className={styles.reportToolbar}>
          <div>
            <p className={styles.eyebrow}>{t('Yazdırma raporu')}</p>
            {reportPhotosLoading ? (
              <p className={styles.meta}>{t('Fotoğraflar hazırlanıyor…')}</p>
            ) : fileName ? (
              <p className={styles.meta}>{fileName}</p>
            ) : null}
          </div>
          <div className={styles.headerActions}>
            <button
              type="button"
              className={styles.secondaryButton}
              aria-expanded={printSettingsOpen}
              aria-controls="yazdirma-duzeni"
              onClick={() => setPrintSettingsOpen((open) => !open)}
            >
              {printSettingsOpen ? t('Düzeni gizle') : t('Düzen')}
            </button>
            <button type="button" className={styles.secondaryButton} onClick={closeReport}>
              {t('Kapat')}
            </button>
            <button
              type="button"
              className={styles.primaryButton}
              onClick={() => window.print()}
              disabled={reportPhotosLoading}
              aria-busy={reportPhotosLoading}
            >
              {t('Yazdır')}
            </button>
          </div>
        </div>

        {printSettingsOpen ? (
          <div
            id="yazdirma-duzeni"
            className={styles.printSettings}
            role="group"
            aria-label={t('Yazdırma düzeni')}
          >
            <fieldset className={styles.printSettingGroup}>
              <legend>{t('Bölümler')}</legend>
              <label className={styles.printCheck}>
                <input
                  type="checkbox"
                  checked={printOptions.descriptions}
                  onChange={(event) => updatePrintOptions({ descriptions: event.target.checked })}
                />
                {t('Açıklamalar')}
              </label>
              <label className={styles.printCheck}>
                <input
                  type="checkbox"
                  checked={printOptions.photos}
                  onChange={(event) => updatePrintOptions({ photos: event.target.checked })}
                />
                {t('Fotoğraflar')}
              </label>
              <label className={styles.printCheck}>
                <input
                  type="checkbox"
                  checked={printOptions.charts}
                  onChange={(event) => updatePrintOptions({ charts: event.target.checked })}
                />
                {t('Ölçüm grafiği')}
              </label>
              <label className={styles.printCheck}>
                <input
                  type="checkbox"
                  checked={printOptions.timeline}
                  onChange={(event) => updatePrintOptions({ timeline: event.target.checked })}
                />
                {t('Zaman çizelgesi')}
              </label>
            </fieldset>

            <fieldset className={styles.printSettingGroup}>
              <legend>{t('Fotoğraf boyutu')}</legend>
              {photoSizes.map((size) => (
                <label key={size.value} className={styles.printCheck}>
                  <input
                    type="radio"
                    name="print-photo-size"
                    checked={printOptions.photoSize === size.value}
                    onChange={() => updatePrintOptions({ photoSize: size.value })}
                  />
                  {size.label}
                </label>
              ))}
            </fieldset>

            <fieldset className={styles.printSettingGroup}>
              <legend>{t('Sayfa düzeni')}</legend>
              <label className={styles.printCheck}>
                <input
                  type="checkbox"
                  checked={printOptions.pageBreak}
                  onChange={(event) => updatePrintOptions({ pageBreak: event.target.checked })}
                />
                {t('Her varlık yeni sayfada başlasın')}
              </label>
            </fieldset>

            <div className={styles.printSettingsActions}>
              <button
                type="button"
                className={styles.smallButton}
                onClick={() => setPrintOptions(DEFAULT_PRINT_OPTIONS)}
              >
                {t('Varsayılan düzen')}
              </button>
            </div>
          </div>
        ) : null}

        <ArchivePrintReport
          manifest={manifest}
          archive={archive}
          fileName={fileName}
          photoUrls={reportPhotoUrls}
          photosLoading={reportPhotosLoading}
          options={printOptions}
        />
      </div>
    );
  }
  const selectedEntries = selectedAsset ? entriesForAsset(archive, selectedAsset.id) : [];
  const selectedMedia = selectedAsset ? mediaForAsset(archive, selectedAsset.id) : [];
  const series = measurementSeries(selectedEntries);
  const photos = selectedAsset ? selectedMedia.slice(0, MAX_PHOTOS) : [];

  const typeLabel = (type: string) =>
    t(entryTypeLabels[type as keyof typeof entryTypeLabels] ?? type);
  const csvLabels: CsvLabels = {
    asset: t('Varlık'),
    category: t('Kategori'),
    entryType: t('Kayıt türü'),
    title: t('Başlık'),
    date: t('Tarih'),
    measurement: t('Ölçüm'),
    unit: t('Birim'),
    note: t('Not'),
    location: t('Konum'),
    acquired: t('Edinme tarihi'),
    status: t('Durum'),
    entryCount: t('Kayıt sayısı'),
    photoCount: t('Fotoğraf sayısı'),
    archived: t('Arşivde'),
    active: t('Etkin'),
  };

  return (
    <div className={styles.viewer}>
      <header className={styles.viewerHeader}>
        <div>
          <p className={styles.eyebrow}>{t('Salt okunur görüntüleme')}</p>
          <h1 className={styles.viewerTitle}>{manifest.label || t('izleer yedeği')}</h1>
          <p className={styles.meta}>
            {fileName} · {formatDate(manifest.createdAt, locale)} ·{' '}
            {t('uygulama {version}', { version: manifest.appVersion })}
          </p>
        </div>
        <div className={styles.headerActions}>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => downloadCsv('izleer-kayitlar', entriesCsv(archive, { labels: csvLabels, typeLabel }))}
          >
            {t('Kayıtlar (CSV)')}
          </button>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => downloadCsv('izleer-varliklar', assetsCsv(archive, { labels: csvLabels }))}
          >
            {t('Varlıklar (CSV)')}
          </button>
          <button type="button" className={styles.secondaryButton} onClick={openReport}>
            {t('Tüm arşivi yazdır')}
          </button>
          <button type="button" className={styles.secondaryButton} onClick={reset}>
            {t('Başka yedek aç')}
          </button>
        </div>
      </header>

      <p className={styles.privacy}>
        {t('Bu sayfa yedeği yalnızca cihazınızda çözer. Hiçbir dosya yüklenmez, hesap gerekmez.')}
      </p>

      <section className={styles.summary} aria-label={t('Yedek özeti')}>
        <div className={styles.stat}>
          <span className={styles.statValue}>{formatNumber(assets.length, locale)}</span>
          <span className={styles.statLabel}>{t('Varlık')}</span>
        </div>
        <div className={styles.stat}>
          <span className={styles.statValue}>{formatNumber(archive.counts.entries, locale)}</span>
          <span className={styles.statLabel}>{t('Kayıt')}</span>
        </div>
        <div className={styles.stat}>
          <span className={styles.statValue}>{formatNumber(archive.counts.media, locale)}</span>
          <span className={styles.statLabel}>{t('Fotoğraf')}</span>
        </div>
        <div className={styles.stat}>
          <span className={styles.statValue}>{formatNumber(archive.counts.types, locale)}</span>
          <span className={styles.statLabel}>{t('Kategori')}</span>
        </div>
      </section>

      {assets.length === 0 ? (
        <p className={styles.empty}>{t('Bu yedekte görüntülenecek varlık yok.')}</p>
      ) : (
        <div className={styles.layout}>
          <nav className={styles.assetList} aria-label={t('Varlıklar')}>
            {assets.map((asset) => {
              const count = entriesForAsset(archive, asset.id).length;
              const active = selectedAsset?.id === asset.id;
              return (
                <button
                  key={asset.id}
                  type="button"
                  className={active ? styles.assetButtonActive : styles.assetButton}
                  onClick={() => {
                    setSelectedId(asset.id);
                    setCompareOpen(false);
                  }}
                  aria-pressed={active}
                >
                  <span className={styles.assetName}>{asset.name}</span>
                  <span className={styles.assetMeta}>
                    {typeName(archive, asset.typeSlug) ?? t('Tür yok')} ·{' '}
                    {t('{count} kayıt', { count })}
                  </span>
                </button>
              );
            })}
          </nav>

          {selectedAsset ? (
            <article className={styles.detail}>
              <header className={styles.detailHeader}>
                <div>
                  <p className={styles.detailType}>
                    {typeName(archive, selectedAsset.typeSlug) ?? t('Tür seçilmedi')}
                  </p>
                  <h2 className={styles.detailTitle}>{selectedAsset.name}</h2>
                  <p className={styles.meta}>
                    {[
                      selectedAsset.location,
                      selectedAsset.acquiredOn
                        ? t('Edinme: {date}', {
                            date: formatDate(selectedAsset.acquiredOn, locale),
                          })
                        : null,
                      selectedAsset.status === 'archived' ? t('Arşivde') : null,
                    ]
                      .filter(Boolean)
                      .join(' · ') || t('Konum ve edinme tarihi yok')}
                  </p>
                  {selectedAsset.description ? (
                    <p className={styles.description}>{selectedAsset.description}</p>
                  ) : null}
                </div>
              </header>

              <div className={styles.sectionHead}>
                <h3 className={styles.sectionTitle}>{t('Fotoğraflar')}</h3>
                {photos.length >= 2 ? (
                  <button
                    type="button"
                    className={styles.smallButton}
                    aria-expanded={compareOpen}
                    onClick={() => setCompareOpen((open) => !open)}
                  >
                    {compareOpen ? t('Karşılaştırmayı gizle') : t('Fotoğrafları karşılaştır')}
                  </button>
                ) : null}
              </div>
              {compareOpen && photos.length >= 2 ? (
                <PhotoCompare
                  key={selectedAsset.id}
                  media={photos}
                  photoUrls={photoUrls}
                  assetName={selectedAsset.name}
                  onClose={() => setCompareOpen(false)}
                />
              ) : null}
              {photos.length === 0 ? (
                <p className={styles.empty}>{t('Bu varlıkta fotoğraf yok.')}</p>
              ) : (
                <>
                  <div className={styles.photoGrid}>
                    {photos.map((item) => {
                      const url = photoUrls[item.id];
                      return (
                        <figure key={item.id} className={styles.photo}>
                          {url ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={url}
                              alt={t('{name} fotoğrafı', { name: selectedAsset.name })}
                              loading="lazy"
                            />
                          ) : (
                            <div className={styles.photoPlaceholder} aria-hidden="true" />
                          )}
                          <figcaption>{formatBytes(item.bytes, locale)}</figcaption>
                        </figure>
                      );
                    })}
                  </div>
                  {selectedMedia.length > MAX_PHOTOS ? (
                    <p className={styles.note}>
                      {t('İlk {shown} fotoğraf gösteriliyor ({total} toplam).', {
                        shown: MAX_PHOTOS,
                        total: selectedMedia.length,
                      })}
                    </p>
                  ) : null}
                </>
              )}

              {series.length > 0 ? (
                <>
                  <h3 className={styles.sectionTitle}>{t('Ölçüm grafiği')}</h3>
                  <MeasurementChart series={series} />
                </>
              ) : null}

              <div className={styles.sectionHead}>
                <h3 className={styles.sectionTitle}>{t('Zaman çizelgesi')}</h3>
                <button
                  type="button"
                  className={styles.smallButton}
                  onClick={() =>
                    downloadCsv(
                      `izleer-${safeFilePart(selectedAsset.name)}-kayitlar`,
                      entriesCsv(archive, {
                        assetId: selectedAsset.id,
                        labels: csvLabels,
                        typeLabel,
                      }),
                    )
                  }
                >
                  {t('CSV indir')}
                </button>
              </div>
              <EntryTimeline entries={selectedEntries} />
            </article>
          ) : null}
        </div>
      )}
    </div>
  );
}
