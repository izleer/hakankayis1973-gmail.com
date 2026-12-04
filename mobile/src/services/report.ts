import * as Print from 'expo-print';
import { File } from 'expo-file-system';
import {
  createExportJob,
  getExportJob,
  listAllAssetsForExport,
  listAssetsByIds,
  listEntries,
  updateExportJob,
} from '../db/repo';
import { buildCsv } from '../lib/csv';
import { formatBytes, formatDate, formatNumber, formatShortDate } from '../lib/format';
import { measurementComparison } from '../lib/measurements';
import { compactStamp } from '../lib/slug';
import {
  buildReportHtml,
  type ReportAssetView,
  type ReportDocument,
  type ReportEntryView,
  type ReportPhotoView,
  type ReportTable,
} from '../lib/reporthtml';
import { buildXlsx } from '../lib/xlsx';
import { ensureAppDirectories, exportFile, mediaFile } from '../lib/paths';
import { entryTypeMeta } from '../theme';
import { fileToDataUri } from './media';
import type { Asset, ExportJob, ReportKind, ReportOptions } from '../types';

export interface ProgressEvent {
  percent: number;
  message: string;
}

const REPORT_LABELS: Record<ReportKind, string> = {
  'asset-history': 'Varlık geçmişi',
  'photo-growth': 'Fotoğraf gelişimi',
  measurements: 'Ölçüm raporu',
  'all-assets': 'Tüm varlıklar',
  'asset-summary': 'Varlık özeti',
  'measurement-comparison': 'Ölçüm karşılaştırma',
};

const MAX_PHOTOS_PER_ASSET = 8;
const MAX_PHOTOS_TOTAL = 28;
const MAX_PHOTO_BYTES = 2_500_000;

export function reportLabel(kind: ReportKind): string {
  return REPORT_LABELS[kind];
}

export function reportDescription(kind: ReportKind): string {
  switch (kind) {
    case 'asset-history':
      return 'Tek bir varlığın tüm kayıtlarını kronolojik olarak toplar.';
    case 'photo-growth':
      return 'Fotoğrafları kayıt tarihleriyle birlikte gelişim albümü olarak sunar.';
    case 'measurements':
      return 'Ölçüm kayıtlarını tablo halinde, birimleriyle birlikte listeler.';
    case 'all-assets':
      return 'Arşivdeki tüm varlıkları ve seçilen kayıtları tek raporda birleştirir.';
    case 'asset-summary':
      return 'Her varlık için kayıt, fotoğraf, son hareket ve bekleyen hatırlatma özeti çıkarır.';
    case 'measurement-comparison':
      return 'Varlıkları birim bazında karşılaştırır; ilk/son değer, aralık ve yüzde değişimi gösterir.';
  }
}

const ENTRY_HEADERS = [
  'Varlık',
  'Varlık türü',
  'Tarih',
  'Kayıt türü',
  'Başlık',
  'Not',
  'Ölçüm değeri',
  'Ölçüm birimi',
  'Konum',
  'Fotoğraf sayısı',
];

const SUMMARY_HEADERS = [
  'Varlık',
  'Varlık türü',
  'Durum',
  'Edinme',
  'Konum',
  'Kayıt',
  'Fotoğraf',
  'Son kayıt tarihi',
  'Son kayıt başlığı',
  'Bekleyen hatırlatma',
];

const COMPARISON_HEADERS = [
  'Varlık',
  'Varlık türü',
  'Birim',
  'Ölçüm sayısı',
  'İlk tarih',
  'İlk değer',
  'Son tarih',
  'Son değer',
  'En düşük',
  'En yüksek',
  'Değişim',
  'Değişim %',
];

function reportHeaders(kind: ReportKind): string[] {
  if (kind === 'asset-summary') return SUMMARY_HEADERS;
  if (kind === 'measurement-comparison') return COMPARISON_HEADERS;
  return ENTRY_HEADERS;
}

function reportColumnWidths(kind: ReportKind): number[] {
  if (kind === 'asset-summary') return [26, 18, 10, 14, 22, 9, 9, 15, 30, 14];
  if (kind === 'measurement-comparison') return [26, 18, 10, 12, 14, 12, 14, 12, 12, 12, 12, 12];
  return [24, 18, 12, 16, 34, 40, 12, 12, 20, 12];
}

function statusLabel(status: Asset['status']): string {
  return status === 'archived' ? 'Arşivde' : 'Aktif';
}

function signedNumber(value: number): string {
  return `${value > 0 ? '+' : ''}${formatNumber(value)}`;
}

function percentLabel(value: number | null): string {
  if (value === null) return '—';
  return `${value > 0 ? '+' : ''}${formatNumber(value)}%`;
}

function entryTypeLabel(type: string): string {
  return entryTypeMeta[type]?.label ?? type;
}

function withinRange(iso: string, from: string | null, to: string | null): boolean {
  if (from && iso < from) return false;
  if (to && iso > to) return false;
  return true;
}

function fileStamp(): string {
  return compactStamp(new Date());
}

interface BuiltReport {
  document: ReportDocument;
  assets: Asset[];
  rows: unknown[][];
  entryCount: number;
  photoCount: number;
  totalBytes: number;
}

async function buildReportData(
  options: ReportOptions,
  onProgress?: (event: ProgressEvent) => void,
): Promise<BuiltReport> {
  const kind = options.kind;
  const summaryKind = kind === 'asset-summary';
  const comparisonKind = kind === 'measurement-comparison';
  const withPhotos = options.includePhotos && !summaryKind && !comparisonKind;

  let assets: Asset[];
  if (kind === 'all-assets' || summaryKind || comparisonKind) {
    assets = await listAllAssetsForExport();
    if (options.assetIds.length > 0) {
      const selected = new Set(options.assetIds);
      assets = assets.filter((asset) => selected.has(asset.id));
    }
  } else if (options.assetIds.length > 0) {
    assets = await listAssetsByIds(options.assetIds);
  } else {
    assets = await listAllAssetsForExport();
  }

  assets = assets.filter((asset) => asset.deletedAt === null);

  let photoBudget = MAX_PHOTOS_TOTAL;
  const rows: unknown[][] = [];
  const assetViews: ReportAssetView[] = [];
  const summaryTableRows: string[][] = [];
  const comparisonTableRows: string[][] = [];
  const unitStats = new Map<
    string,
    { count: number; min: number; max: number; assets: Set<string> }
  >();
  let entryCount = 0;
  let photoCount = 0;
  let totalBytes = 0;
  let pendingReminders = 0;
  let measuredAssets = 0;

  for (let index = 0; index < assets.length; index += 1) {
    const asset = assets[index];
    onProgress?.({
      percent: Math.round((index / Math.max(1, assets.length)) * 70),
      message: `${asset.name} hazırlanıyor`,
    });

    const timeline = await listEntries(asset.id);
    const inRange = timeline.filter((entry) =>
      withinRange(entry.occurredAt, options.from, options.to),
    );

    if (summaryKind) {
      const pending = timeline.filter((entry) => entry.reminderAt && !entry.reminderDone).length;
      const last = inRange[0] ?? null;
      pendingReminders += pending;
      entryCount += inRange.length;

      const row = [
        asset.name,
        asset.typeName ?? '',
        statusLabel(asset.status),
        asset.acquiredOn ? formatShortDate(asset.acquiredOn) : '—',
        asset.location ?? '',
        inRange.length,
        asset.mediaCount ?? 0,
        last ? formatShortDate(last.occurredAt) : '—',
        last ? last.title : '—',
        pending,
      ];
      rows.push(row);
      summaryTableRows.push(row.map((cell) => String(cell)));
      continue;
    }

    if (comparisonKind) {
      const measurements = inRange.filter(
        (entry) => entry.type === 'measurement' && entry.measurementValue !== null,
      );
      entryCount += measurements.length;
      const comparison = measurementComparison(measurements);
      if (comparison.length > 0) measuredAssets += 1;

      for (const item of comparison) {
        const unit = item.unit || 'Birimsiz';
        rows.push([
          asset.name,
          asset.typeName ?? '',
          unit,
          item.count,
          formatShortDate(item.first.occurredAt),
          item.first.value,
          formatShortDate(item.last.occurredAt),
          item.last.value,
          item.min,
          item.max,
          item.delta,
          item.percent ?? '',
        ]);
        comparisonTableRows.push([
          asset.name,
          asset.typeName ?? '',
          unit,
          String(item.count),
          formatShortDate(item.first.occurredAt),
          formatNumber(item.first.value),
          formatShortDate(item.last.occurredAt),
          formatNumber(item.last.value),
          formatNumber(item.min),
          formatNumber(item.max),
          signedNumber(item.delta),
          percentLabel(item.percent),
        ]);

        const stat = unitStats.get(unit) ?? {
          count: 0,
          min: item.min,
          max: item.max,
          assets: new Set<string>(),
        };
        stat.count += item.count;
        stat.min = Math.min(stat.min, item.min);
        stat.max = Math.max(stat.max, item.max);
        stat.assets.add(asset.id);
        unitStats.set(unit, stat);
      }
      continue;
    }

    const filtered = timeline.filter((entry) => {
      if (!withinRange(entry.occurredAt, options.from, options.to)) return false;
      if (kind === 'measurements') {
        return entry.type === 'measurement' && entry.measurementValue !== null;
      }
      return true;
    });

    const entryViews: ReportEntryView[] = [];
    let assetPhotos = 0;

    for (const entry of filtered) {
      entryCount += 1;
      const photos: ReportPhotoView[] = [];
      if (withPhotos && photoBudget > 0) {
        for (const media of entry.media) {
          if (photos.length >= 4) break;
          if (photoBudget <= 0 || assetPhotos >= MAX_PHOTOS_PER_ASSET) break;
          if (media.bytes > MAX_PHOTO_BYTES) continue;
          const dataUri = await fileToDataUri(media.relativePath);
          if (!dataUri) continue;
          photos.push({
            dataUri,
            caption: `${formatShortDate(entry.occurredAt)} · ${entry.title}`,
          });
          photoBudget -= 1;
          assetPhotos += 1;
          photoCount += 1;
          totalBytes += media.bytes;
        }
      }

      const measurement =
        entry.measurementValue !== null
          ? `${formatNumber(entry.measurementValue)}${entry.measurementUnit ? ` ${entry.measurementUnit}` : ''}`
          : null;

      entryViews.push({
        dateLabel: formatShortDate(entry.occurredAt),
        typeLabel: entryTypeLabel(entry.type),
        title: entry.title,
        note: options.includeNotes ? entry.note : null,
        measurement: options.includeMeasurements ? measurement : null,
        photos: withPhotos ? photos : [],
      });

      rows.push([
        asset.name,
        asset.typeName ?? '',
        formatShortDate(entry.occurredAt),
        entryTypeLabel(entry.type),
        entry.title,
        options.includeNotes ? entry.note ?? '' : '',
        options.includeMeasurements ? entry.measurementValue ?? '' : '',
        options.includeMeasurements ? entry.measurementUnit ?? '' : '',
        asset.location ?? '',
        entry.media.length,
      ]);
    }

    let coverDataUri: string | null = null;
    if (withPhotos && asset.coverPath) {
      const cover = mediaFile(asset.coverPath);
      if (cover.exists && cover.size <= MAX_PHOTO_BYTES) {
        coverDataUri = await fileToDataUri(asset.coverPath);
      }
    }

    assetViews.push({
      name: asset.name,
      typeName: asset.typeName ?? null,
      location: asset.location,
      description: asset.description,
      acquiredLabel: asset.acquiredOn ? formatDate(asset.acquiredOn) : null,
      coverDataUri,
      entryCount: filtered.length,
      mediaCount: asset.mediaCount ?? 0,
      entries: entryViews,
    });
  }

  const tables: ReportTable[] = [];
  if (summaryKind) {
    tables.push({
      title: 'Varlık özeti',
      description:
        'Kayıt ve fotoğraf sayıları seçilen tarih aralığına göredir; bekleyen hatırlatmalar tüm arşivi kapsar.',
      columns: SUMMARY_HEADERS,
      rows: summaryTableRows,
      rightAlign: [5, 6, 9],
    });
  }
  if (comparisonKind) {
    const unitRows = [...unitStats.entries()]
      .sort(([a], [b]) => a.localeCompare(b, 'tr-TR'))
      .map(([unit, stat]) => [
        unit,
        String(stat.assets.size),
        String(stat.count),
        formatNumber(stat.min),
        formatNumber(stat.max),
      ]);
    tables.push(
      {
        title: 'Birim özeti',
        description: 'Her birim için ölçümlü varlık sayısı ve genel aralık.',
        columns: ['Birim', 'Ölçümlü varlık', 'Ölçüm', 'En düşük', 'En yüksek'],
        rows: unitRows,
        rightAlign: [1, 2, 3, 4],
      },
      {
        title: 'Varlık bazında karşılaştırma',
        description:
          'Değişim, son değer eksi ilk değerdir; yüzde değişim ilk değere göre hesaplanır.',
        columns: COMPARISON_HEADERS,
        rows: comparisonTableRows,
        rightAlign: [3, 5, 7, 8, 9, 10, 11],
      },
    );
  }

  const rangeLabel =
    options.from || options.to
      ? `${options.from ? formatDate(options.from) : 'Başlangıç'} – ${
          options.to ? formatDate(options.to) : 'Bugün'
        }`
      : null;

  let summary: Array<{ label: string; value: string }>;
  if (summaryKind) {
    summary = [
      { label: 'Varlık', value: formatNumber(assets.length) },
      { label: 'Kayıt', value: formatNumber(entryCount) },
      { label: 'Bekleyen hatırlatma', value: formatNumber(pendingReminders) },
      {
        label: 'Arşivde',
        value: formatNumber(assets.filter((asset) => asset.status === 'archived').length),
      },
    ];
  } else if (comparisonKind) {
    summary = [
      { label: 'Ölçümlü varlık', value: formatNumber(measuredAssets) },
      { label: 'Ölçüm', value: formatNumber(entryCount) },
      { label: 'Birim', value: formatNumber(unitStats.size) },
      { label: 'Karşılaştırma satırı', value: formatNumber(comparisonTableRows.length) },
    ];
  } else {
    summary = [
      { label: 'Varlık', value: formatNumber(assets.length) },
      { label: 'Kayıt', value: formatNumber(entryCount) },
      { label: 'Rapordaki fotoğraf', value: formatNumber(photoCount) },
      { label: 'Fotoğraf boyutu', value: formatBytes(totalBytes) },
    ];
  }

  const notes = ['Rapor cihaz üzerinde üretildi; verileriniz sunucuya yüklenmedi.'];
  if (summaryKind) {
    notes.push(
      'Varlık özeti fotoğraf içermez; tam fotoğraf arşivi için “Fotoğrafları aktar” kullanılabilir.',
    );
  } else if (comparisonKind) {
    notes.push('Ölçümler birim bazında gruplandı; tek ölçümlü birimler de listelenir.');
    notes.push('Yüzde değişim ilk değere göre hesaplanır; ilk değer 0 ise gösterilmez.');
  } else {
    notes.push(
      withPhotos
        ? `Rapora en fazla ${MAX_PHOTOS_TOTAL} fotoğraf eklendi. Tam arşiv için “Fotoğrafları aktar” kullanılabilir.`
        : 'Fotoğraflar bu rapora dahil edilmedi.',
    );
  }

  const document: ReportDocument = {
    title: REPORT_LABELS[kind],
    subtitle: reportDescription(kind),
    generatedLabel: `Oluşturma: ${formatDate(new Date().toISOString())}`,
    rangeLabel,
    summary,
    notes,
    tables,
    assets: assetViews,
    includePhotos: withPhotos,
  };

  return { document, assets, rows, entryCount, photoCount, totalBytes };
}

export interface ReportResult {
  job: ExportJob;
  entryCount: number;
  assetCount: number;
  photoCount: number;
}

/**
 * Raporu cihaz üzerinde üretir ve dışa aktarım klasörüne yazar.
 * PDF, CSV ve gerçek XLSX desteklenir. İşlem kesilirse export_jobs satırı
 * FAILED olarak kalır; yeni deneme yeni bir iş oluşturur.
 */
export async function createReport(
  options: ReportOptions,
  onProgress?: (event: ProgressEvent) => void,
): Promise<ReportResult> {
  await ensureAppDirectories();
  const job = await createExportJob('report', 'PREPARING', options);
  try {
    await updateExportJob(job.id, { status: 'PROCESSING' });
    const built = await buildReportData(options, onProgress);
    if (built.assets.length === 0) {
      throw new Error('Rapor kapsamında varlık bulunamadı.');
    }
    if (options.kind === 'measurement-comparison' && built.rows.length === 0) {
      throw new Error('Seçilen aralıkta ölçüm kaydı bulunamadı.');
    }

    onProgress?.({ percent: 80, message: 'Dosya oluşturuluyor' });
    const stamp = fileStamp();
    let target: File;
    let fileName: string;

    if (options.format === 'pdf') {
      const html = buildReportHtml(built.document);
      const printed = await Print.printToFileAsync({ html, width: 595, height: 842 });
      fileName = `izleer-rapor-${options.kind}-${stamp}.pdf`;
      target = exportFile(fileName);
      await new File(printed.uri).copy(target, { overwrite: true });
    } else if (options.format === 'csv') {
      fileName = `izleer-rapor-${options.kind}-${stamp}.csv`;
      target = exportFile(fileName);
      const csv = buildCsv(reportHeaders(options.kind), built.rows);
      target.create({ overwrite: true, intermediates: true });
      await target.write(csv);
    } else {
      fileName = `izleer-rapor-${options.kind}-${stamp}.xlsx`;
      target = exportFile(fileName);
      const bytes = await buildXlsx(reportHeaders(options.kind), built.rows, {
        sheetName: REPORT_LABELS[options.kind],
        columnWidths: reportColumnWidths(options.kind),
      });
      target.create({ overwrite: true, intermediates: true });
      await target.write(bytes);
    }

    const size = target.exists ? target.size : 0;
    await updateExportJob(job.id, {
      status: 'READY',
      filePath: target.uri,
      fileName,
      completedAt: new Date().toISOString(),
      totalFiles: 1,
      processedFiles: 1,
      totalBytes: size,
      processedBytes: size,
    });
    const readyJob = await getExportJob(job.id);

    onProgress?.({ percent: 100, message: 'Rapor hazır' });
    return {
      job: readyJob ?? job,
      entryCount: built.entryCount,
      assetCount: built.assets.length,
      photoCount: built.photoCount,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Rapor oluşturulamadı.';
    await updateExportJob(job.id, {
      status: 'FAILED',
      errorMessage: message,
      completedAt: new Date().toISOString(),
    });
    throw error;
  }
}
