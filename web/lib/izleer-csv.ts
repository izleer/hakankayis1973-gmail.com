import { entryTypeLabels } from './format';
import {
  entriesForAsset,
  mediaForAsset,
  typeName,
  visibleAssets,
  type ImportedArchive,
  type ImportedAsset,
} from './izleer-import';

/**
 * İçe aktarılan arşivden istemci tarafında CSV üretir.
 *
 * Türkçe Excel varsayılan olarak noktalı virgül ayırıcı beklediği için `;`
 * kullanılır. Alanlar tırnak, satır sonu veya ayırıcı içeriyorsa kaçırılır.
 * Başlıklar çağıran katmandan çevrilmiş olarak gelebilir; verilmezse Türkçe
 * varsayılanlar kullanılır.
 */

export interface CsvLabels {
  asset: string;
  category: string;
  entryType: string;
  title: string;
  date: string;
  measurement: string;
  unit: string;
  note: string;
  location: string;
  acquired: string;
  status: string;
  entryCount: string;
  photoCount: string;
  archived: string;
  active: string;
}

export const DEFAULT_CSV_LABELS: CsvLabels = {
  asset: 'Varlık',
  category: 'Kategori',
  entryType: 'Kayıt türü',
  title: 'Başlık',
  date: 'Tarih',
  measurement: 'Ölçüm',
  unit: 'Birim',
  note: 'Not',
  location: 'Konum',
  acquired: 'Edinme tarihi',
  status: 'Durum',
  entryCount: 'Kayıt sayısı',
  photoCount: 'Fotoğraf sayısı',
  archived: 'Arşivde',
  active: 'Etkin',
};

export interface CsvOptions {
  assetId?: string;
  labels?: Partial<CsvLabels>;
  /** Kayıt türünü çeviren isteğe bağlı fonksiyon. */
  typeLabel?: (type: string) => string;
}

function cell(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value);
  return /["\n\r;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function line(values: unknown[]): string {
  return values.map(cell).join(';');
}

function resolveLabels(overrides?: Partial<CsvLabels>): CsvLabels {
  return { ...DEFAULT_CSV_LABELS, ...overrides };
}

function defaultTypeLabel(type: string): string {
  return entryTypeLabels[type as keyof typeof entryTypeLabels] ?? type;
}

function assetScope(archive: ImportedArchive, assetId?: string): ImportedAsset[] {
  const assets = visibleAssets(archive);
  return assetId ? assets.filter((asset) => asset.id === assetId) : assets;
}

/** Varlık başına kayıtları kronolojik sırada döker. */
export function entriesCsv(archive: ImportedArchive, options: CsvOptions = {}): string {
  const labels = resolveLabels(options.labels);
  const typeLabel = options.typeLabel ?? defaultTypeLabel;
  const rows = [
    line([
      labels.asset,
      labels.category,
      labels.entryType,
      labels.title,
      labels.date,
      labels.measurement,
      labels.unit,
      labels.note,
    ]),
  ];
  for (const asset of assetScope(archive, options.assetId)) {
    const category = typeName(archive, asset.typeSlug) ?? '';
    const entries = entriesForAsset(archive, asset.id).slice().reverse();
    for (const entry of entries) {
      rows.push(
        line([
          asset.name,
          category,
          typeLabel(entry.type),
          entry.title,
          entry.occurredAt.slice(0, 10),
          entry.measurementValue ?? '',
          entry.measurementUnit ?? '',
          entry.note ?? '',
        ]),
      );
    }
  }
  return rows.join('\r\n');
}

/** Varlık özeti: konum, edinme, durum ve sayılar. */
export function assetsCsv(archive: ImportedArchive, options: CsvOptions = {}): string {
  const labels = resolveLabels(options.labels);
  const rows = [
    line([
      labels.asset,
      labels.category,
      labels.location,
      labels.acquired,
      labels.status,
      labels.entryCount,
      labels.photoCount,
    ]),
  ];
  for (const asset of assetScope(archive)) {
    rows.push(
      line([
        asset.name,
        typeName(archive, asset.typeSlug) ?? '',
        asset.location ?? '',
        asset.acquiredOn ?? '',
        asset.status === 'archived' ? labels.archived : labels.active,
        entriesForAsset(archive, asset.id).length,
        mediaForAsset(archive, asset.id).length,
      ]),
    );
  }
  return rows.join('\r\n');
}
