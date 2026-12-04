import Constants from 'expo-constants';
import { getDatabase } from '../db';
import { setMeta } from '../db/repo';
import { newId } from '../lib/ids';
import {
  encodeQrTransfer,
  QR_TRANSFER_FORMAT,
  QR_TRANSFER_VERSION,
  type QrTransferAsset,
  type QrTransferEntry,
  type QrTransferPayload,
} from '../lib/qr-transfer';
import type { AssetStatus, AssetType, EntryType, Visibility } from '../types';

interface TypeRow {
  slug: string;
  name: string;
  parent_slug: string | null;
  sort: number;
}

interface AssetRow {
  id: string;
  name: string;
  type_slug: string | null;
  description: string | null;
  location: string | null;
  acquired_on: string | null;
  visibility: Visibility;
  status: AssetStatus;
  created_at: string;
  updated_at: string;
}

interface EntryRow {
  id: string;
  asset_id: string;
  type: EntryType;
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
}

export interface QrTransferSummary {
  types: number;
  assets: number;
  entries: number;
  frames: number;
  jsonBytes: number;
  compressedBytes: number;
}

export interface QrTransferBundle {
  payload: QrTransferPayload;
  frames: string[];
  summary: QrTransferSummary;
}

export interface QrImportResult {
  types: number;
  assets: number;
  entries: number;
  transferId: string;
}

function appVersion(): string {
  return Constants.expoConfig?.version ?? '0.1.0';
}

/**
 * Fotoğraflar hariç tüm arşivi QR aktarım yüküne çevirir.
 *
 * Veriler tek bir okuma işleminde toplanır; böylece aktarım sırasında
 * oluşan değişiklikler yükün yarısına yansımaz. Medya satırları ve kapak
 * yolları bilinçli olarak dışarıda bırakılır.
 */
export async function createQrTransfer(): Promise<QrTransferBundle> {
  const db = await getDatabase();
  let types: AssetType[] = [];
  let assets: QrTransferAsset[] = [];
  let entries: QrTransferEntry[] = [];

  await db.withTransactionAsync(async () => {
    const typeRows = await db.getAllAsync<TypeRow>(
      'SELECT slug, name, parent_slug, sort FROM asset_types ORDER BY sort, slug',
    );
    const assetRows = await db.getAllAsync<AssetRow>(
      `SELECT id, name, type_slug, description, location, acquired_on, visibility, status,
              created_at, updated_at
       FROM assets
       WHERE deleted_at IS NULL
       ORDER BY created_at, id`,
    );
    const entryRows = await db.getAllAsync<EntryRow>(
      `SELECT e.id, e.asset_id, e.type, e.title, e.note, e.occurred_at, e.measurement_value,
              e.measurement_unit, e.reminder_at, e.reminder_done, e.extra_json,
              e.created_at, e.updated_at
       FROM entries e
       JOIN assets a ON a.id = e.asset_id
       WHERE e.deleted_at IS NULL AND a.deleted_at IS NULL
       ORDER BY e.occurred_at, e.id`,
    );

    types = typeRows.map((row) => ({
      slug: row.slug,
      name: row.name,
      parentSlug: row.parent_slug,
      sort: row.sort,
    }));
    assets = assetRows.map((row) => ({
      id: row.id,
      name: row.name,
      typeSlug: row.type_slug,
      description: row.description,
      location: row.location,
      acquiredOn: row.acquired_on,
      visibility: row.visibility,
      status: row.status,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
    entries = entryRows.map((row) => ({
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
      extraJson: row.extra_json,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  });

  const transferId = newId().replace(/-/g, '');
  const payload: QrTransferPayload = {
    format: QR_TRANSFER_FORMAT,
    version: QR_TRANSFER_VERSION,
    transferId,
    createdAt: new Date().toISOString(),
    appVersion: appVersion(),
    counts: { types: types.length, assets: assets.length, entries: entries.length },
    types,
    assets,
    entries,
  };

  const encoded = encodeQrTransfer(payload);
  return {
    payload,
    frames: encoded.frames,
    summary: {
      types: types.length,
      assets: assets.length,
      entries: entries.length,
      frames: encoded.total,
      jsonBytes: encoded.jsonBytes,
      compressedBytes: encoded.compressedBytes,
    },
  };
}

/**
 * QR yükünü mevcut arşivle birleştirir.
 *
 * Yedek geri yüklemedeki kurallar geçerlidir: aynı UUID güncellenir, yeni
 * kayıt eklenir, hiçbir şey silinmez. Kapak fotoğrafı ve medya satırları
 * kaynağa ait olmadığı için yerel değerler korunur. Kaynak kayıt daha eskiyse
 * (`updated_at` küçükse) yerel değişiklik ezilmez.
 */
export async function importQrTransfer(payload: QrTransferPayload): Promise<QrImportResult> {
  const db = await getDatabase();
  await db.withTransactionAsync(async () => {
    for (const type of payload.types) {
      await db.runAsync(
        `INSERT INTO asset_types (slug, name, parent_slug, sort)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(slug) DO UPDATE SET
           name = excluded.name,
           parent_slug = excluded.parent_slug,
           sort = excluded.sort`,
        [type.slug, type.name, type.parentSlug, type.sort],
      );
    }

    for (const asset of payload.assets) {
      await db.runAsync(
        `INSERT INTO assets
           (id, name, type_slug, description, location, acquired_on, cover_path,
            visibility, status, created_at, updated_at, deleted_at)
         VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, NULL)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           type_slug = excluded.type_slug,
           description = excluded.description,
           location = excluded.location,
           acquired_on = excluded.acquired_on,
           visibility = excluded.visibility,
           status = excluded.status,
           updated_at = excluded.updated_at,
           deleted_at = NULL
         WHERE excluded.updated_at > assets.updated_at`,
        [
          asset.id,
          asset.name,
          asset.typeSlug,
          asset.description,
          asset.location,
          asset.acquiredOn,
          asset.visibility,
          asset.status,
          asset.createdAt,
          asset.updatedAt,
        ],
      );
    }

    for (const entry of payload.entries) {
      await db.runAsync(
        `INSERT INTO entries
           (id, asset_id, type, title, note, occurred_at, measurement_value, measurement_unit,
            reminder_at, reminder_done, extra_json, created_at, updated_at, deleted_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
         ON CONFLICT(id) DO UPDATE SET
           asset_id = excluded.asset_id,
           type = excluded.type,
           title = excluded.title,
           note = excluded.note,
           occurred_at = excluded.occurred_at,
           measurement_value = excluded.measurement_value,
           measurement_unit = excluded.measurement_unit,
           reminder_at = excluded.reminder_at,
           reminder_done = excluded.reminder_done,
           extra_json = excluded.extra_json,
           updated_at = excluded.updated_at,
           deleted_at = NULL
         WHERE excluded.updated_at > entries.updated_at`,
        [
          entry.id,
          entry.assetId,
          entry.type,
          entry.title,
          entry.note,
          entry.occurredAt,
          entry.measurementValue,
          entry.measurementUnit,
          entry.reminderAt,
          entry.reminderDone ? 1 : 0,
          entry.extraJson,
          entry.createdAt,
          entry.updatedAt,
        ],
      );
    }

    const violations = await db.getAllAsync<Record<string, unknown>>('PRAGMA foreign_key_check');
    if (violations.length > 0) {
      throw new Error('QR aktarımı sonrası ilişki kontrolü başarısız; işlem geri alındı.');
    }
  });

  await setMeta('qr.last_transfer_id', payload.transferId);
  await setMeta('qr.last_import_at', new Date().toISOString());

  return {
    types: payload.counts.types,
    assets: payload.counts.assets,
    entries: payload.counts.entries,
    transferId: payload.transferId,
  };
}
