import { gunzipSync, gzipSync, strFromU8, strToU8 } from 'fflate';
import { ENTRY_TYPES, type AssetStatus, type AssetType, type EntryType, type Visibility } from '../types';

/** QR ile aktarılan veri biçimi. Sürüm arttığında eski kareler reddedilir. */
export const QR_TRANSFER_FORMAT = 'izleer-qr' as const;
export const QR_TRANSFER_VERSION = 1;

/** Tek karede taşınan base64 parçasının uzunluğu (karakter). */
export const QR_CHUNK_SIZE = 1600;
/** Tek aktarımın üst sınırı; daha büyük arşivler .izleer dosyasıyla taşınır. */
export const QR_MAX_FRAMES = 240;
/** Açılmış JSON'un üst sınırı (güvenlik). */
export const QR_MAX_JSON_BYTES = 4 * 1024 * 1024;

const FRAME_TAG = 'IZLQ1';
const TRANSFER_ID_PATTERN = /^[a-f0-9]{8,32}$/i;
const CHECKSUM_PATTERN = /^[a-f0-9]{8}$/i;
const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;

export interface QrTransferAsset {
  id: string;
  name: string;
  typeSlug: string | null;
  description: string | null;
  location: string | null;
  acquiredOn: string | null;
  visibility: Visibility;
  status: AssetStatus;
  createdAt: string;
  updatedAt: string;
}

export interface QrTransferEntry {
  id: string;
  assetId: string;
  type: EntryType;
  title: string;
  note: string | null;
  occurredAt: string;
  measurementValue: number | null;
  measurementUnit: string | null;
  reminderAt: string | null;
  reminderDone: boolean;
  extraJson: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * Fotoğraflar bu biçimde taşınmaz: QR kapasitesi görsel dosyalar için yetersizdir.
 * Varlığın kapak yolu da gönderilmez; alıcı cihazdaki mevcut kapak korunur.
 */
export interface QrTransferPayload {
  format: typeof QR_TRANSFER_FORMAT;
  version: typeof QR_TRANSFER_VERSION;
  transferId: string;
  createdAt: string;
  appVersion: string;
  counts: { types: number; assets: number; entries: number };
  types: AssetType[];
  assets: QrTransferAsset[];
  entries: QrTransferEntry[];
}

export interface QrFrame {
  transferId: string;
  index: number;
  total: number;
  checksum: string;
  /** Açılmış JSON'un bayt cinsinden boyutu; bellek sınırı için taşınır. */
  rawBytes: number;
  data: string;
}

export interface QrEncodedTransfer {
  transferId: string;
  checksum: string;
  frames: string[];
  total: number;
  compressedBytes: number;
  jsonBytes: number;
  payloadBytes: number;
}

export class QrTransferTooLargeError extends Error {
  readonly total: number;

  constructor(total: number) {
    super(
      `Bu aktarım QR için çok büyük (${total} kare). Fotoğraflar ve büyük arşivler için ` +
        '.izleer yedeğini dosya olarak paylaşın.',
    );
    this.name = 'QrTransferTooLargeError';
    this.total = total;
  }
}

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function bytesToBase64(bytes: Uint8Array): string {
  let output = '';
  for (let index = 0; index < bytes.length; index += 3) {
    const first = bytes[index];
    const second = index + 1 < bytes.length ? bytes[index + 1] : undefined;
    const third = index + 2 < bytes.length ? bytes[index + 2] : undefined;
    const triple = (first << 16) | ((second ?? 0) << 8) | (third ?? 0);
    output += BASE64_ALPHABET[(triple >> 18) & 63];
    output += BASE64_ALPHABET[(triple >> 12) & 63];
    output += second === undefined ? '=' : BASE64_ALPHABET[(triple >> 6) & 63];
    output += third === undefined ? '=' : BASE64_ALPHABET[triple & 63];
  }
  return output;
}

export function base64ToBytes(text: string): Uint8Array {
  if (!BASE64_PATTERN.test(text) || text.length % 4 !== 0) {
    throw new Error('QR verisi bozuk: geçersiz base64.');
  }
  const padding = text.endsWith('==') ? 2 : text.endsWith('=') ? 1 : 0;
  const output = new Uint8Array((text.length / 4) * 3 - padding);
  let offset = 0;
  for (let index = 0; index < text.length; index += 4) {
    const values = [0, 1, 2, 3].map((position) => {
      const char = text[index + position];
      if (char === '=') return 0;
      return BASE64_ALPHABET.indexOf(char);
    });
    const triple = (values[0] << 18) | (values[1] << 12) | (values[2] << 6) | values[3];
    if (offset < output.length) output[offset++] = (triple >> 16) & 255;
    if (offset < output.length) output[offset++] = (triple >> 8) & 255;
    if (offset < output.length) output[offset++] = triple & 255;
  }
  return output;
}

/** FNV-1a 32 bit; taşınan verinin bütünlüğünü hızlıca doğrular. */
export function payloadChecksum(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/**
 * Yükü gzip + base64'e çevirip QR karelerine böler.
 *
 * Kare biçimi: `IZLQ1|<transferId>|<index>/<total>|<checksum>|<rawBytes>|<chunk>`.
 * Alıcı kareleri sırasız toplayabilir ve döngüde tekrar tarayabilir.
 */
export function encodeQrTransfer(payload: QrTransferPayload): QrEncodedTransfer {
  const jsonBytes = strToU8(JSON.stringify(payload));
  const compressed = gzipSync(jsonBytes);
  const base64 = bytesToBase64(compressed);
  const total = Math.ceil(base64.length / QR_CHUNK_SIZE);
  if (total > QR_MAX_FRAMES) throw new QrTransferTooLargeError(total);

  const checksum = payloadChecksum(base64);
  const frames: string[] = [];
  for (let index = 0; index < total; index += 1) {
    const chunk = base64.slice(index * QR_CHUNK_SIZE, (index + 1) * QR_CHUNK_SIZE);
    frames.push(
      `${FRAME_TAG}|${payload.transferId}|${index}/${total}|${checksum}|${jsonBytes.length}|${chunk}`,
    );
  }
  return {
    transferId: payload.transferId,
    checksum,
    frames,
    total,
    compressedBytes: compressed.length,
    jsonBytes: jsonBytes.length,
    payloadBytes: base64.length,
  };
}

export function parseQrFrame(text: string): QrFrame | null {
  const trimmed = text.trim();
  if (!trimmed.startsWith(`${FRAME_TAG}|`)) return null;
  const parts = trimmed.split('|');
  if (parts.length !== 6) return null;
  const [, transferId, counter, checksum, rawText, data] = parts;
  if (!TRANSFER_ID_PATTERN.test(transferId)) return null;
  if (!CHECKSUM_PATTERN.test(checksum)) return null;
  if (!BASE64_PATTERN.test(data)) return null;

  const counterMatch = /^(\d{1,4})\/(\d{1,4})$/.exec(counter);
  if (!counterMatch) return null;
  const index = Number(counterMatch[1]);
  const total = Number(counterMatch[2]);
  if (!Number.isInteger(index) || !Number.isInteger(total)) return null;
  if (total < 1 || total > QR_MAX_FRAMES) return null;
  if (index < 0 || index >= total) return null;

  const rawBytes = Number(rawText);
  if (!Number.isInteger(rawBytes) || rawBytes < 2 || rawBytes > QR_MAX_JSON_BYTES) return null;

  return { transferId, index, total, checksum, rawBytes, data };
}

export type QrCollectStatus = 'accepted' | 'duplicate' | 'ignored' | 'restarted';

/**
 * Kareleri sırasız toplar. Aynı aktarım kimliği tekrar görülürse yinelenen
 * kare yok sayılır; yeni bir kimlik gelirse önceki ilerleme sıfırlanır.
 */
export class QrFrameCollector {
  private transferId: string | null = null;
  private total = 0;
  private checksum = '';
  private rawBytes = 0;
  private chunks = new Map<number, string>();

  add(frame: QrFrame): QrCollectStatus {
    if (this.transferId !== frame.transferId) {
      const hadProgress = this.transferId !== null && this.chunks.size > 0;
      this.transferId = frame.transferId;
      this.total = frame.total;
      this.checksum = frame.checksum;
      this.rawBytes = frame.rawBytes;
      this.chunks.clear();
      this.chunks.set(frame.index, frame.data);
      return hadProgress ? 'restarted' : 'accepted';
    }

    if (frame.total !== this.total || frame.checksum !== this.checksum) return 'ignored';
    if (this.chunks.has(frame.index)) return 'duplicate';
    this.chunks.set(frame.index, frame.data);
    return 'accepted';
  }

  get progress(): { received: number; total: number; percent: number } {
    const received = this.chunks.size;
    const total = this.total;
    return {
      received,
      total,
      percent: total > 0 ? Math.min(100, Math.round((received / total) * 100)) : 0,
    };
  }

  get isComplete(): boolean {
    if (this.total < 1 || this.chunks.size !== this.total) return false;
    for (let index = 0; index < this.total; index += 1) {
      if (!this.chunks.has(index)) return false;
    }
    return true;
  }

  reset(): void {
    this.transferId = null;
    this.total = 0;
    this.checksum = '';
    this.rawBytes = 0;
    this.chunks.clear();
  }

  /** Tüm kareler geldiğinde yükü çözer; eksik veya bozuk veride hata atar. */
  assemble(): { payload: QrTransferPayload; jsonBytes: number; compressedBytes: number } {
    if (!this.isComplete) throw new Error('QR aktarımı henüz tamamlanmadı.');
    const base64 = Array.from({ length: this.total }, (_, index) => this.chunks.get(index) ?? '').join('');
    if (payloadChecksum(base64) !== this.checksum) {
      throw new Error('QR verisi bütünlük kontrolünden geçemedi. Lütfen yeniden tarayın.');
    }
    let compressed: Uint8Array;
    try {
      compressed = base64ToBytes(base64);
    } catch {
      throw new Error('QR verisi bozuk. Lütfen yeniden tarayın.');
    }
    if (compressed.length < 2) throw new Error('QR verisi boş.');

    let json: Uint8Array;
    try {
      json = gunzipSync(compressed, { out: new Uint8Array(this.rawBytes) });
    } catch {
      throw new Error('QR verisi açılamadı. Lütfen yeniden tarayın.');
    }
    if (json.length !== this.rawBytes) {
      throw new Error('QR verisi eksik veya bozuk. Lütfen yeniden tarayın.');
    }

    let raw: unknown;
    try {
      raw = JSON.parse(strFromU8(json));
    } catch {
      throw new Error('QR içeriği okunamadı. Lütfen yeniden tarayın.');
    }
    return {
      payload: validateQrPayload(raw),
      jsonBytes: json.length,
      compressedBytes: compressed.length,
    };
  }
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function isStringOrNull(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function isNumberOrNull(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isFinite(value));
}

function asRecord(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`QR içeriğinde ${label} bölümü geçersiz.`);
  }
  return value as Record<string, unknown>;
}

function asArray(value: unknown, label: string): unknown[] {
  if (!Array.isArray(value)) throw new Error(`QR içeriğinde ${label} listesi geçersiz.`);
  return value;
}

const VISIBILITIES: Visibility[] = ['private', 'selected', 'friends', 'public'];
const ASSET_STATUSES: AssetStatus[] = ['active', 'archived'];

/**
 * Dışarıdan gelen yükü doğrular. Alanlar tanıdık değilse aktarım reddedilir;
 * böylece bozuk bir QR veritabanına yarım kayıt yazmaz.
 */
export function validateQrPayload(raw: unknown): QrTransferPayload {
  const payload = asRecord(raw, 'kök');
  if (payload.format !== QR_TRANSFER_FORMAT) throw new Error('Bu bir izleer QR aktarımı değil.');
  if (payload.version !== QR_TRANSFER_VERSION) {
    throw new Error('QR aktarım sürümü desteklenmiyor. Uygulamayı güncelleyin.');
  }
  if (!isString(payload.transferId) || !TRANSFER_ID_PATTERN.test(payload.transferId)) {
    throw new Error('QR aktarım kimliği geçersiz.');
  }
  if (!isString(payload.createdAt) || !isString(payload.appVersion)) {
    throw new Error('QR aktarım bilgileri eksik.');
  }

  const counts = asRecord(payload.counts, 'sayım');
  const types = asArray(payload.types, 'tür').map((item, index) => {
    const type = asRecord(item, `tür #${index + 1}`);
    if (!isString(type.slug) || !isString(type.name)) {
      throw new Error(`QR içeriğinde tür #${index + 1} geçersiz.`);
    }
    if (!isStringOrNull(type.parentSlug)) {
      throw new Error(`QR içeriğinde tür #${index + 1} üst türü geçersiz.`);
    }
    if (typeof type.sort !== 'number' || !Number.isFinite(type.sort)) {
      throw new Error(`QR içeriğinde tür #${index + 1} sırası geçersiz.`);
    }
    return {
      slug: type.slug,
      name: type.name,
      parentSlug: type.parentSlug,
      sort: type.sort,
    };
  });

  const assets = asArray(payload.assets, 'varlık').map((item, index) => {
    const asset = asRecord(item, `varlık #${index + 1}`);
    if (!isString(asset.id) || !isString(asset.name)) {
      throw new Error(`QR içeriğinde varlık #${index + 1} geçersiz.`);
    }
    if (!isStringOrNull(asset.typeSlug) || !isStringOrNull(asset.description)) {
      throw new Error(`QR içeriğinde varlık #${index + 1} alanları geçersiz.`);
    }
    if (!isStringOrNull(asset.location) || !isStringOrNull(asset.acquiredOn)) {
      throw new Error(`QR içeriğinde varlık #${index + 1} alanları geçersiz.`);
    }
    if (!VISIBILITIES.includes(asset.visibility as Visibility)) {
      throw new Error(`QR içeriğinde varlık #${index + 1} görünürlüğü geçersiz.`);
    }
    if (!ASSET_STATUSES.includes(asset.status as AssetStatus)) {
      throw new Error(`QR içeriğinde varlık #${index + 1} durumu geçersiz.`);
    }
    if (!isString(asset.createdAt) || !isString(asset.updatedAt)) {
      throw new Error(`QR içeriğinde varlık #${index + 1} tarihleri geçersiz.`);
    }
    return {
      id: asset.id,
      name: asset.name,
      typeSlug: asset.typeSlug,
      description: asset.description,
      location: asset.location,
      acquiredOn: asset.acquiredOn,
      visibility: asset.visibility as Visibility,
      status: asset.status as AssetStatus,
      createdAt: asset.createdAt,
      updatedAt: asset.updatedAt,
    };
  });

  const assetIds = new Set(assets.map((asset) => asset.id));
  const entries = asArray(payload.entries, 'kayıt').map((item, index) => {
    const entry = asRecord(item, `kayıt #${index + 1}`);
    if (!isString(entry.id) || !isString(entry.assetId) || !isString(entry.title)) {
      throw new Error(`QR içeriğinde kayıt #${index + 1} geçersiz.`);
    }
    if (!assetIds.has(entry.assetId)) {
      throw new Error(`QR içeriğinde kayıt #${index + 1} bilinmeyen bir varlığa bağlı.`);
    }
    if (!ENTRY_TYPES.includes(entry.type as EntryType)) {
      throw new Error(`QR içeriğinde kayıt #${index + 1} türü geçersiz.`);
    }
    if (!isStringOrNull(entry.note) || !isStringOrNull(entry.measurementUnit)) {
      throw new Error(`QR içeriğinde kayıt #${index + 1} alanları geçersiz.`);
    }
    if (!isNumberOrNull(entry.measurementValue)) {
      throw new Error(`QR içeriğinde kayıt #${index + 1} ölçüm değeri geçersiz.`);
    }
    if (!isStringOrNull(entry.reminderAt) || !isStringOrNull(entry.extraJson)) {
      throw new Error(`QR içeriğinde kayıt #${index + 1} alanları geçersiz.`);
    }
    if (typeof entry.reminderDone !== 'boolean') {
      throw new Error(`QR içeriğinde kayıt #${index + 1} hatırlatma durumu geçersiz.`);
    }
    if (!isString(entry.occurredAt) || !isString(entry.createdAt) || !isString(entry.updatedAt)) {
      throw new Error(`QR içeriğinde kayıt #${index + 1} tarihleri geçersiz.`);
    }
    return {
      id: entry.id,
      assetId: entry.assetId,
      type: entry.type as EntryType,
      title: entry.title,
      note: entry.note,
      occurredAt: entry.occurredAt,
      measurementValue: entry.measurementValue,
      measurementUnit: entry.measurementUnit,
      reminderAt: entry.reminderAt,
      reminderDone: entry.reminderDone,
      extraJson: entry.extraJson,
      createdAt: entry.createdAt,
      updatedAt: entry.updatedAt,
    };
  });

  if (
    counts.types !== types.length ||
    counts.assets !== assets.length ||
    counts.entries !== entries.length
  ) {
    throw new Error('QR içeriğindeki kayıt sayıları tutarsız.');
  }

  return {
    format: QR_TRANSFER_FORMAT,
    version: QR_TRANSFER_VERSION,
    transferId: payload.transferId,
    createdAt: payload.createdAt,
    appVersion: payload.appVersion,
    counts: { types: types.length, assets: assets.length, entries: entries.length },
    types,
    assets,
    entries,
  };
}

/** Arayüzde göstermek için kısa, tekrar kullanılabilir özet. */
export function qrPayloadSummary(payload: QrTransferPayload): string {
  return `${payload.counts.assets} varlık · ${payload.counts.entries} kayıt`;
}
