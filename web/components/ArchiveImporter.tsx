'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  ARCHIVE_SNAPSHOT_PATH,
  entriesForAsset,
  isSafeMediaPath,
  mediaArchivePath,
  mediaForAsset,
  measurementSeries,
  parseArchiveSnapshot,
  parseManifest,
  typeName,
  visibleAssets,
  type ImportedAsset,
  type ImportedEntry,
  type ImportedMedia,
  type LoadedArchive,
  type MeasurementSeries,
} from '@/lib/izleer-import';
import { entryTypeLabels, formatBytes, formatDate, formatNumber } from '@/lib/format';
import { assetsCsv, entriesCsv } from '@/lib/izleer-csv';
import styles from './ArchiveImporter.module.css';

const MAX_PHOTOS = 80;
const MAX_ARCHIVE_BYTES = 1024 * 1024 * 1024;

type Status = 'idle' | 'reading' | 'ready' | 'error';

function typeLabel(type: string): string {
  return entryTypeLabels[type as keyof typeof entryTypeLabels] ?? type;
}

function entryMeasurement(entry: ImportedEntry): string | null {
  if (entry.measurementValue === null) return null;
  const unit = entry.measurementUnit ? ` ${entry.measurementUnit}` : '';
  return `${formatNumber(entry.measurementValue)}${unit}`;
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
        const label = item.unit ? `${item.unit} ölçümleri` : 'Ölçümler';
        return (
          <figure key={item.unit || 'unitless'} className={styles.chartCard}>
            <figcaption className={styles.chartTitle}>
              {label} · {item.entries.length} kayıt
            </figcaption>
            <svg
              viewBox={`0 0 ${width} ${height}`}
              className={styles.chartSvg}
              role="img"
              aria-label={`${label}, en düşük ${formatNumber(min)}${unit}, en yüksek ${formatNumber(max)}${unit}`}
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
            <p className={styles.chartMeta}>
              En düşük {formatNumber(min)}
              {unit} · En yüksek {formatNumber(max)}
              {unit}
            </p>
          </figure>
        );
      })}
    </div>
  );
}

export function ArchiveImporter() {
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<LoadedArchive | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});

  const zipRef = useRef<JSZip | null>(null);
  const urlsRef = useRef<string[]>([]);
  const requestRef = useRef(0);

  const revokeUrls = useCallback(() => {
    for (const url of urlsRef.current) URL.revokeObjectURL(url);
    urlsRef.current = [];
  }, []);

  useEffect(() => {
    return () => {
      revokeUrls();
      zipRef.current = null;
    };
  }, [revokeUrls]);

  const reset = useCallback(() => {
    revokeUrls();
    zipRef.current = null;
    setStatus('idle');
    setError(null);
    setFileName(null);
    setLoaded(null);
    setSelectedId(null);
    setPhotoUrls({});
  }, [revokeUrls]);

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

  const openFile = useCallback(
    async (file: File) => {
      revokeUrls();
      zipRef.current = null;
      setStatus('reading');
      setError(null);
      setLoaded(null);
      setSelectedId(null);
      setFileName(file.name);

      try {
        if (file.size > MAX_ARCHIVE_BYTES) {
          throw new Error(
            'Bu yedek tarayıcı görüntüleyici için çok büyük (en fazla 1 GB). ' +
              'Fotoğraf arşivini bilgisayara aktarmak için mobil uygulamadaki fotoğraf ZIP’ini kullanın.',
          );
        }
        const buffer = await file.arrayBuffer();
        const zip = await JSZip.loadAsync(buffer);

        const manifestFile = zip.file('manifest.json');
        if (!manifestFile) throw new Error('Yedek manifestosu (manifest.json) bulunamadı.');
        const manifest = parseManifest(JSON.parse(await manifestFile.async('string')));

        const snapshotFile = zip.file(ARCHIVE_SNAPSHOT_PATH);
        if (!snapshotFile) {
          throw new Error(
            'Bu yedek, web görüntüleyicinin okuduğu arşiv anlık görüntüsünü içermiyor. ' +
              'Lütfen izleer mobil uygulamasının güncel sürümüyle yeni bir yedek alın.',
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
        setError(caught instanceof Error ? caught.message : 'Yedek okunamadı.');
      }
    },
    [revokeUrls],
  );

  const onInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) void openFile(file);
    event.target.value = '';
  };

  if (!loaded) {
    return (
      <section className={styles.uploadCard} aria-labelledby="ice-aktar-baslik">
        <p className={styles.eyebrow}>Yerel görüntüleyici</p>
        <h1 id="ice-aktar-baslik" className={styles.title}>
          Yedeğinizi tarayıcıda açın
        </h1>
        <p className={styles.lead}>
          `.izleer` dosyanızı seçin; varlıklarınızı, kayıtlarınızı ve fotoğraflarınızı
          salt okunur olarak görüntüleyin. Dosya cihazınızdan çıkmaz, hiçbir sunucuya
          yüklenmez ve hesap açmanız gerekmez.
        </p>

        <label className={styles.fileLabel}>
          <input
            type="file"
            accept=".izleer,application/zip,application/octet-stream"
            onChange={onInputChange}
            className={styles.fileInput}
            disabled={status === 'reading'}
          />
          {status === 'reading' ? 'Yedek okunuyor…' : 'Yedek dosyası seç'}
        </label>

        {error ? (
          <div className={styles.error} role="alert">
            <strong>Yedek açılamadı.</strong>
            <span>{error}</span>
          </div>
        ) : null}

        <ul className={styles.hints}>
          <li>Yedek, izleer mobil uygulamasının “Veri ve Aktarım Merkezi” bölümünden alınır.</li>
          <li>Görüntüleme için internet gerekmez; sayfa tamamen cihazınızda çalışır.</li>
          <li>Bu ekran verinizi değiştirmez; düzenleme ve geri yükleme mobil uygulamada yapılır.</li>
        </ul>
      </section>
    );
  }

  const { manifest, archive } = loaded;
  const selectedEntries = selectedAsset ? entriesForAsset(archive, selectedAsset.id) : [];
  const selectedMedia = selectedAsset ? mediaForAsset(archive, selectedAsset.id) : [];
  const series = measurementSeries(selectedEntries);
  const photos = selectedAsset ? selectedMedia.slice(0, MAX_PHOTOS) : [];

  return (
    <div className={styles.viewer}>
      <header className={styles.viewerHeader}>
        <div>
          <p className={styles.eyebrow}>Salt okunur görüntüleme</p>
          <h1 className={styles.viewerTitle}>{manifest.label || 'izleer yedeği'}</h1>
          <p className={styles.meta}>
            {fileName} · {formatDate(manifest.createdAt)} · uygulama {manifest.appVersion}
          </p>
        </div>
        <div className={styles.headerActions}>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => downloadCsv('izleer-kayitlar', entriesCsv(archive))}
          >
            Kayıtlar (CSV)
          </button>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => downloadCsv('izleer-varliklar', assetsCsv(archive))}
          >
            Varlıklar (CSV)
          </button>
          <button type="button" className={styles.secondaryButton} onClick={() => window.print()}>
            Yazdır
          </button>
          <button type="button" className={styles.secondaryButton} onClick={reset}>
            Başka yedek aç
          </button>
        </div>
      </header>

      <p className={styles.privacy}>
        Bu sayfa yedeği yalnızca cihazınızda çözer. Hiçbir dosya yüklenmez, hesap gerekmez.
      </p>

      <section className={styles.summary} aria-label="Yedek özeti">
        <div className={styles.stat}>
          <span className={styles.statValue}>{formatNumber(assets.length)}</span>
          <span className={styles.statLabel}>Varlık</span>
        </div>
        <div className={styles.stat}>
          <span className={styles.statValue}>{formatNumber(archive.counts.entries)}</span>
          <span className={styles.statLabel}>Kayıt</span>
        </div>
        <div className={styles.stat}>
          <span className={styles.statValue}>{formatNumber(archive.counts.media)}</span>
          <span className={styles.statLabel}>Fotoğraf</span>
        </div>
        <div className={styles.stat}>
          <span className={styles.statValue}>{formatNumber(archive.counts.types)}</span>
          <span className={styles.statLabel}>Kategori</span>
        </div>
      </section>

      {assets.length === 0 ? (
        <p className={styles.empty}>Bu yedekte görüntülenecek varlık yok.</p>
      ) : (
        <div className={styles.layout}>
          <nav className={styles.assetList} aria-label="Varlıklar">
            {assets.map((asset) => {
              const count = entriesForAsset(archive, asset.id).length;
              const active = selectedAsset?.id === asset.id;
              return (
                <button
                  key={asset.id}
                  type="button"
                  className={active ? styles.assetButtonActive : styles.assetButton}
                  onClick={() => setSelectedId(asset.id)}
                  aria-pressed={active}
                >
                  <span className={styles.assetName}>{asset.name}</span>
                  <span className={styles.assetMeta}>
                    {typeName(archive, asset.typeSlug) ?? 'Tür yok'} · {formatNumber(count)} kayıt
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
                    {typeName(archive, selectedAsset.typeSlug) ?? 'Tür seçilmedi'}
                  </p>
                  <h2 className={styles.detailTitle}>{selectedAsset.name}</h2>
                  <p className={styles.meta}>
                    {[
                      selectedAsset.location,
                      selectedAsset.acquiredOn
                        ? `Edinme: ${formatDate(selectedAsset.acquiredOn)}`
                        : null,
                      selectedAsset.status === 'archived' ? 'Arşivde' : null,
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'Konum ve edinme tarihi yok'}
                  </p>
                  {selectedAsset.description ? (
                    <p className={styles.description}>{selectedAsset.description}</p>
                  ) : null}
                </div>
              </header>

              <h3 className={styles.sectionTitle}>Fotoğraflar</h3>
              {photos.length === 0 ? (
                <p className={styles.empty}>Bu varlıkta fotoğraf yok.</p>
              ) : (
                <>
                  <div className={styles.photoGrid}>
                    {photos.map((item) => {
                      const url = photoUrls[item.id];
                      return (
                        <figure key={item.id} className={styles.photo}>
                          {url ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={url} alt={`${selectedAsset.name} fotoğrafı`} loading="lazy" />
                          ) : (
                            <div className={styles.photoPlaceholder} aria-hidden="true" />
                          )}
                          <figcaption>{formatBytes(item.bytes)}</figcaption>
                        </figure>
                      );
                    })}
                  </div>
                  {selectedMedia.length > MAX_PHOTOS ? (
                    <p className={styles.note}>
                      İlk {MAX_PHOTOS} fotoğraf gösteriliyor ({selectedMedia.length} toplam).
                    </p>
                  ) : null}
                </>
              )}

              {series.length > 0 ? (
                <>
                  <h3 className={styles.sectionTitle}>Ölçüm grafiği</h3>
                  <MeasurementChart series={series} />
                </>
              ) : null}

              <div className={styles.sectionHead}>
                <h3 className={styles.sectionTitle}>Zaman çizelgesi</h3>
                <button
                  type="button"
                  className={styles.smallButton}
                  onClick={() =>
                    downloadCsv(
                      `izleer-${safeFilePart(selectedAsset.name)}-kayitlar`,
                      entriesCsv(archive, selectedAsset.id),
                    )
                  }
                >
                  CSV indir
                </button>
              </div>
              {selectedEntries.length === 0 ? (
                <p className={styles.empty}>Bu varlıkta kayıt yok.</p>
              ) : (
                <ol className={styles.timeline}>
                  {selectedEntries.map((entry) => {
                    const measurement = entryMeasurement(entry);
                    return (
                      <li key={entry.id} className={styles.timelineItem}>
                        <div className={styles.timelineHead}>
                          <span className={styles.entryType}>{typeLabel(entry.type)}</span>
                          <time className={styles.entryDate} dateTime={entry.occurredAt}>
                            {formatDate(entry.occurredAt)}
                          </time>
                        </div>
                        <p className={styles.entryTitle}>{entry.title}</p>
                        {measurement ? (
                          <p className={styles.measurement}>{measurement}</p>
                        ) : null}
                        {entry.note ? <p className={styles.entryNote}>{entry.note}</p> : null}
                        {entry.reminderAt && !entry.reminderDone ? (
                          <p className={styles.reminder}>
                            Hatırlatma: {formatDate(entry.reminderAt)}
                          </p>
                        ) : null}
                      </li>
                    );
                  })}
                </ol>
              )}
            </article>
          ) : null}
        </div>
      )}
    </div>
  );
}
