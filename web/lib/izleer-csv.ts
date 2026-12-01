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
 */

function cell(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value);
  return /["\n\r;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function line(values: unknown[]): string {
  return values.map(cell).join(';');
}

function entryTypeLabel(type: string): string {
  return entryTypeLabels[type as keyof typeof entryTypeLabels] ?? type;
}

function assetScope(archive: ImportedArchive, assetId?: string): ImportedAsset[] {
  const assets = visibleAssets(archive);
  return assetId ? assets.filter((asset) => asset.id === assetId) : assets;
}

/** Varlık başına kayıtları kronolojik sırada döker. */
export function entriesCsv(archive: ImportedArchive, assetId?: string): string {
  const rows = [
    line(['Varlık', 'Kategori', 'Kayıt türü', 'Başlık', 'Tarih', 'Ölçüm', 'Birim', 'Not']),
  ];
  for (const asset of assetScope(archive, assetId)) {
    const category = typeName(archive, asset.typeSlug) ?? '';
    const entries = entriesForAsset(archive, asset.id).slice().reverse();
    for (const entry of entries) {
      rows.push(
        line([
          asset.name,
          category,
          entryTypeLabel(entry.type),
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
export function assetsCsv(archive: ImportedArchive): string {
  const rows = [
    line([
      'Varlık',
      'Kategori',
      'Konum',
      'Edinme tarihi',
      'Durum',
      'Kayıt sayısı',
      'Fotoğraf sayısı',
    ]),
  ];
  for (const asset of assetScope(archive)) {
    rows.push(
      line([
        asset.name,
        typeName(archive, asset.typeSlug) ?? '',
        asset.location ?? '',
        asset.acquiredOn ?? '',
        asset.status === 'archived' ? 'Arşivde' : 'Etkin',
        entriesForAsset(archive, asset.id).length,
        mediaForAsset(archive, asset.id).length,
      ]),
    );
  }
  return rows.join('\r\n');
}
