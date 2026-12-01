/**
 * `.izleer` yedeğine eklenen taşınabilir JSON anlık görüntüsü.
 *
 * Yedeğin asıl kaynağı `database.sqlite`'dır. Bu JSON, web gibi SQLite
 * çalıştıramayan istemcilerin yedeği hesap açmadan ve sunucuya yüklemeden
 * görüntüleyebilmesi için aynı anlık görüntüden üretilir. Geri yükleme bu
 * dosyayı kullanmaz; yalnızca okuma/rapor amaçlıdır.
 */

export const ARCHIVE_SNAPSHOT_PATH = 'metadata/arsiv.json';
export const ARCHIVE_SNAPSHOT_FORMAT = 'izleer-archive';
export const ARCHIVE_SNAPSHOT_VERSION = 1;

export interface ArchiveTypeRow {
  slug: string;
  name: string;
  parent_slug: string | null;
  sort: number;
}

export interface ArchiveAssetRow {
  id: string;
  name: string;
  type_slug: string | null;
  description: string | null;
  location: string | null;
  acquired_on: string | null;
  cover_path: string | null;
  visibility: string;
  status: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface ArchiveEntryRow {
  id: string;
  asset_id: string;
  type: string;
  title: string;
  note: string | null;
  occurred_at: string;
  measurement_value: number | null;
  measurement_unit: string | null;
  reminder_at: string | null;
  reminder_done: number;
  extra_json: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface ArchiveMediaRow {
  id: string;
  asset_id: string;
  entry_id: string | null;
  kind: string;
  relative_path: string;
  mime: string | null;
  bytes: number;
  width: number | null;
  height: number | null;
  created_at: string;
  deleted_at: string | null;
}

export interface ArchiveSnapshotType {
  slug: string;
  name: string;
  parentSlug: string | null;
  sort: number;
}

export interface ArchiveSnapshotAsset {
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

export interface ArchiveSnapshotEntry {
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

export interface ArchiveSnapshotMedia {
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

export interface ArchiveSnapshot {
  format: typeof ARCHIVE_SNAPSHOT_FORMAT;
  formatVersion: typeof ARCHIVE_SNAPSHOT_VERSION;
  generatedAt: string;
  counts: { types: number; assets: number; entries: number; media: number };
  assetTypes: ArchiveSnapshotType[];
  assets: ArchiveSnapshotAsset[];
  entries: ArchiveSnapshotEntry[];
  media: ArchiveSnapshotMedia[];
}

function parseExtra(raw: string | null): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/** SQLite satırlarını taşınabilir, camelCase JSON anlık görüntüsüne çevirir. */
export function archiveSnapshotFromRows(input: {
  generatedAt: string;
  types: ArchiveTypeRow[];
  assets: ArchiveAssetRow[];
  entries: ArchiveEntryRow[];
  media: ArchiveMediaRow[];
}): ArchiveSnapshot {
  const assetTypes = input.types.map((row) => ({
    slug: row.slug,
    name: row.name,
    parentSlug: row.parent_slug,
    sort: row.sort,
  }));
  const assets = input.assets.map((row) => ({
    id: row.id,
    name: row.name,
    typeSlug: row.type_slug,
    description: row.description,
    location: row.location,
    acquiredOn: row.acquired_on,
    coverPath: row.cover_path,
    visibility: row.visibility,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  }));
  const entries = input.entries.map((row) => ({
    id: row.id,
    assetId: row.asset_id,
    type: row.type,
    title: row.title,
    note: row.note,
    occurredAt: row.occurred_at,
    measurementValue: row.measurement_value,
    measurementUnit: row.measurement_unit,
    reminderAt: row.reminder_at,
    reminderDone: row.reminder_done === 1,
    extra: parseExtra(row.extra_json),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  }));
  const media = input.media.map((row) => ({
    id: row.id,
    assetId: row.asset_id,
    entryId: row.entry_id,
    kind: row.kind,
    relativePath: row.relative_path,
    mime: row.mime,
    bytes: row.bytes,
    width: row.width,
    height: row.height,
    createdAt: row.created_at,
    deletedAt: row.deleted_at,
  }));

  return {
    format: ARCHIVE_SNAPSHOT_FORMAT,
    formatVersion: ARCHIVE_SNAPSHOT_VERSION,
    generatedAt: input.generatedAt,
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
