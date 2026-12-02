/**
 * `.izleer` yedeğini tarayıcıda okumak için saf yardımcılar.
 *
 * Yedek bir ZIP'tir: `manifest.json`, tutarlı SQLite kopyası ve
 * `metadata/arsiv.json` (okunabilir JSON anlık görüntüsü) içerir. Bu modül
 * yalnızca JSON anlık görüntüsünü doğrular; dosya hiçbir sunucuya gönderilmez.
 */

export const ARCHIVE_SNAPSHOT_PATH = 'metadata/arsiv.json';

/**
 * Yedek doğrulama hatası.
 *
 * Mesaj yerine kod taşır; arayüz aynı hatayı kullanıcının diline çevirir.
 * Böylece doğrulama katmanı sunum metninden bağımsız kalır.
 */
export type ArchiveErrorCode =
  | 'manifest-unreadable'
  | 'not-backup'
  | 'unsupported-backup-version'
  | 'malformed-record'
  | 'snapshot-unreadable';

export class ArchiveImportError extends Error {
  constructor(
    public readonly code: ArchiveErrorCode,
    public readonly detail?: string,
  ) {
    super(detail ? `${code}: ${detail}` : code);
    this.name = 'ArchiveImportError';
  }
}

export interface BackupManifestInfo {
  format: 'izleer-backup';
  formatVersion: number;
  archiveId: string;
  appVersion: string;
  label: string | null;
  createdAt: string;
  counts: { assets: number; entries: number; media: number; types: number };
  device: { platform: string; databaseSchema: number };
}

export interface ImportedType {
  slug: string;
  name: string;
  parentSlug: string | null;
  sort: number;
}

export interface ImportedAsset {
  id: string;
  name: string;
  typeSlug: string | null;
  description: string | null;
  location: string | null;
  acquiredOn: string | null;
  coverPath: string | null;
  visibility: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface ImportedEntry {
  id: string;
  assetId: string;
  type: string;
  title: string;
  note: string | null;
  occurredAt: string;
  measurementValue: number | null;
  measurementUnit: string | null;
  reminderAt: string | null;
  reminderDone: boolean;
  extra: unknown;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface ImportedMedia {
  id: string;
  assetId: string;
  entryId: string | null;
  kind: string;
  relativePath: string;
  mime: string | null;
  bytes: number;
  width: number | null;
  height: number | null;
  createdAt: string;
  deletedAt: string | null;
}

export interface ImportedArchive {
  format: 'izleer-archive';
  formatVersion: number;
  generatedAt: string;
  counts: { types: number; assets: number; entries: number; media: number };
  assetTypes: ImportedType[];
  assets: ImportedAsset[];
  entries: ImportedEntry[];
  media: ImportedMedia[];
}

export interface LoadedArchive {
  manifest: BackupManifestInfo;
  archive: ImportedArchive;
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function text(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function requiredText(value: unknown, field: string): string {
  const result = text(value);
  if (!result) throw new ArchiveImportError('malformed-record', field);
  return result;
}

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function numberOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function array(value: unknown, field: string): unknown[] {
  if (!Array.isArray(value)) throw new ArchiveImportError('malformed-record', field);
  return value;
}

/** Yedeğin manifestosunu doğrular. */
export function parseManifest(raw: unknown): BackupManifestInfo {
  const data = record(raw);
  if (!data) throw new ArchiveImportError('manifest-unreadable');
  if (data.format !== 'izleer-backup') {
    throw new ArchiveImportError('not-backup');
  }
  const formatVersion = numberOr(data.formatVersion, 0);
  if (formatVersion < 1 || formatVersion > 1) {
    throw new ArchiveImportError('unsupported-backup-version', String(data.formatVersion));
  }
  const counts = record(data.counts) ?? {};
  const device = record(data.device) ?? {};
  return {
    format: 'izleer-backup',
    formatVersion,
    archiveId: requiredText(data.archiveId, 'archiveId'),
    appVersion: text(data.appVersion) ?? 'bilinmiyor',
    label: text(data.label),
    createdAt: requiredText(data.createdAt, 'createdAt'),
    counts: {
      assets: numberOr(counts.assets, 0),
      entries: numberOr(counts.entries, 0),
      media: numberOr(counts.media, 0),
      types: numberOr(counts.types, 0),
    },
    device: {
      platform: text(device.platform) ?? 'bilinmiyor',
      databaseSchema: numberOr(device.databaseSchema, 0),
    },
  };
}

function parseType(raw: unknown): ImportedType {
  const data = record(raw);
  if (!data) throw new ArchiveImportError('malformed-record', 'assetTypes');
  return {
    slug: requiredText(data.slug, 'assetTypes.slug'),
    name: requiredText(data.name, 'assetTypes.name'),
    parentSlug: text(data.parentSlug),
    sort: numberOr(data.sort, 0),
  };
}

function parseAsset(raw: unknown): ImportedAsset {
  const data = record(raw);
  if (!data) throw new ArchiveImportError('malformed-record', 'assets');
  return {
    id: requiredText(data.id, 'assets.id'),
    name: requiredText(data.name, 'assets.name'),
    typeSlug: text(data.typeSlug),
    description: text(data.description),
    location: text(data.location),
    acquiredOn: text(data.acquiredOn),
    coverPath: text(data.coverPath),
    visibility: text(data.visibility) ?? 'private',
    status: text(data.status) ?? 'active',
    createdAt: text(data.createdAt) ?? '',
    updatedAt: text(data.updatedAt) ?? '',
    deletedAt: text(data.deletedAt),
  };
}

function parseEntry(raw: unknown): ImportedEntry {
  const data = record(raw);
  if (!data) throw new ArchiveImportError('malformed-record', 'entries');
  return {
    id: requiredText(data.id, 'entries.id'),
    assetId: requiredText(data.assetId, 'entries.assetId'),
    type: text(data.type) ?? 'note',
    title: requiredText(data.title, 'entries.title'),
    note: text(data.note),
    occurredAt: text(data.occurredAt) ?? '',
    measurementValue: numberOrNull(data.measurementValue),
    measurementUnit: text(data.measurementUnit),
    reminderAt: text(data.reminderAt),
    reminderDone: data.reminderDone === true,
    extra: data.extra ?? null,
    createdAt: text(data.createdAt) ?? '',
    updatedAt: text(data.updatedAt) ?? '',
    deletedAt: text(data.deletedAt),
  };
}

function parseMedia(raw: unknown): ImportedMedia {
  const data = record(raw);
  if (!data) throw new ArchiveImportError('malformed-record', 'media');
  return {
    id: requiredText(data.id, 'media.id'),
    assetId: requiredText(data.assetId, 'media.assetId'),
    entryId: text(data.entryId),
    kind: text(data.kind) ?? 'image',
    relativePath: requiredText(data.relativePath, 'media.relativePath'),
    mime: text(data.mime),
    bytes: numberOr(data.bytes, 0),
    width: numberOrNull(data.width),
    height: numberOrNull(data.height),
    createdAt: text(data.createdAt) ?? '',
    deletedAt: text(data.deletedAt),
  };
}

/** `metadata/arsiv.json` içeriğini doğrular. */
export function parseArchiveSnapshot(raw: unknown): ImportedArchive {
  const data = record(raw);
  if (!data) throw new ArchiveImportError('snapshot-unreadable');
  if (data.format !== 'izleer-archive') {
    throw new ArchiveImportError('snapshot-unreadable', 'format');
  }
  const formatVersion = numberOr(data.formatVersion, 0);
  if (formatVersion !== 1) {
    throw new ArchiveImportError('snapshot-unreadable', 'version');
  }
  const assetTypes = array(data.assetTypes, 'assetTypes').map(parseType);
  const assets = array(data.assets, 'assets').map(parseAsset);
  const entries = array(data.entries, 'entries').map(parseEntry);
  const media = array(data.media, 'media').map(parseMedia);
  return {
    format: 'izleer-archive',
    formatVersion,
    generatedAt: text(data.generatedAt) ?? '',
    counts: {
      types: assetTypes.length,
      assets: assets.length,
      entries: entries.length,
      media: media.length,
    },
    assetTypes,
    assets,
    entries,
    media,
  };
}

/** Medya yolu arşiv içinde güvenli mi? (dizin dışına çıkışı engeller) */
export function isSafeMediaPath(relativePath: string): boolean {
  if (!relativePath || relativePath.includes('\0')) return false;
  if (relativePath.startsWith('/') || relativePath.startsWith('\\')) return false;
  if (/^[a-zA-Z]:/.test(relativePath)) return false;
  return relativePath
    .split(/[\\/]+/)
    .every((part) => part !== '' && part !== '.' && part !== '..');
}

export function mediaArchivePath(relativePath: string): string {
  return `assets/${relativePath}`;
}

/** Silinmiş varlıkları dışarıda bırakır; arşivdekiler görünür kalır. */
export function visibleAssets(archive: ImportedArchive): ImportedAsset[] {
  return archive.assets
    .filter((asset) => !asset.deletedAt)
    .sort((a, b) => a.name.localeCompare(b.name, 'tr'));
}

export function entriesForAsset(archive: ImportedArchive, assetId: string): ImportedEntry[] {
  return archive.entries
    .filter((entry) => entry.assetId === assetId && !entry.deletedAt)
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
}

export function mediaForAsset(archive: ImportedArchive, assetId: string): ImportedMedia[] {
  return archive.media
    .filter((item) => item.assetId === assetId && !item.deletedAt)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function typeName(archive: ImportedArchive, slug: string | null): string | null {
  if (!slug) return null;
  return archive.assetTypes.find((type) => type.slug === slug)?.name ?? slug;
}

export interface MeasurementSeries {
  unit: string;
  entries: ImportedEntry[];
}

/**
 * Ölçüm kayıtlarını birime göre gruplar ve eskiden yeniye sıralar.
 * Grafik için en az iki nokta gerekir; tek ölçüm seri sayılmaz.
 */
export function measurementSeries(entries: ImportedEntry[]): MeasurementSeries[] {
  const groups = new Map<string, ImportedEntry[]>();
  for (const entry of entries) {
    if (entry.measurementValue === null) continue;
    const unit = entry.measurementUnit ?? '';
    const list = groups.get(unit) ?? [];
    list.push(entry);
    groups.set(unit, list);
  }
  return [...groups.entries()]
    .map(([unit, list]) => ({
      unit,
      entries: [...list].sort((a, b) => a.occurredAt.localeCompare(b.occurredAt)),
    }))
    .filter((series) => series.entries.length >= 2)
    .sort((a, b) => a.unit.localeCompare(b.unit, 'tr'));
}
