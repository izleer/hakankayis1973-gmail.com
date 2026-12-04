import { describe, expect, it } from 'vitest';
import {
  base64ToBytes,
  bytesToBase64,
  encodeQrTransfer,
  parseQrFrame,
  payloadChecksum,
  QR_CHUNK_SIZE,
  QR_MAX_FRAMES,
  QrFrameCollector,
  QrTransferTooLargeError,
  qrPayloadSummary,
  validateQrPayload,
  type QrTransferPayload,
} from '../qr-transfer';

const TRANSFER_ID = 'a1b2c3d4e5f60718';

function payload(patch: Partial<QrTransferPayload> = {}): QrTransferPayload {
  const base: QrTransferPayload = {
    format: 'izleer-qr',
    version: 1,
    transferId: TRANSFER_ID,
    createdAt: '2026-12-04T10:00:00.000Z',
    appVersion: '0.1.0',
    counts: { types: 1, assets: 1, entries: 2 },
    types: [{ slug: 'canli-bitki-bonsai', name: 'Bonsai', parentSlug: 'canli-bitki', sort: 111 }],
    assets: [
      {
        id: 'asset-1',
        name: 'Pencere Bonsaisi',
        typeSlug: 'canli-bitki-bonsai',
        description: 'Pencere kenarında büyüyen küçük bir bonsai. İlk sürgünler görünür.',
        location: '41.00824, 28.97836',
        acquiredOn: '2024-05-12',
        visibility: 'private',
        status: 'active',
        createdAt: '2024-05-12T10:00:00.000Z',
        updatedAt: '2026-11-20T09:00:00.000Z',
      },
    ],
    entries: [
      {
        id: 'entry-1',
        assetId: 'asset-1',
        type: 'measurement',
        title: 'Boy ölçümü',
        note: 'Yeni sürgünler görünür.',
        occurredAt: '2026-06-01T09:00:00.000Z',
        measurementValue: 18.5,
        measurementUnit: 'cm',
        reminderAt: null,
        reminderDone: false,
        extraJson: null,
        createdAt: '2026-06-01T09:00:00.000Z',
        updatedAt: '2026-06-01T09:00:00.000Z',
      },
      {
        id: 'entry-2',
        assetId: 'asset-1',
        type: 'reminder',
        title: 'Sulama',
        note: null,
        occurredAt: '2026-11-01T09:00:00.000Z',
        measurementValue: null,
        measurementUnit: null,
        reminderAt: '2026-12-10T06:00:00.000Z',
        reminderDone: false,
        extraJson: '{"source":"qr"}',
        createdAt: '2026-11-01T09:00:00.000Z',
        updatedAt: '2026-11-01T09:00:00.000Z',
      },
    ],
  };
  return { ...base, ...patch };
}

function collectAll(frames: string[]): QrFrameCollector {
  const collector = new QrFrameCollector();
  for (const text of frames) {
    const frame = parseQrFrame(text);
    if (!frame) throw new Error(`Kare okunamadı: ${text.slice(0, 40)}`);
    collector.add(frame);
  }
  return collector;
}

describe('base64', () => {
  it('bilinen değerleri kodlar ve çözer', () => {
    expect(bytesToBase64(new Uint8Array([]))).toBe('');
    expect(bytesToBase64(new Uint8Array([104, 101, 108, 108, 111]))).toBe('aGVsbG8=');
    expect(bytesToBase64(new Uint8Array([0, 255, 128]))).toBe('AP+A');
    expect(Array.from(base64ToBytes('aGVsbG8='))).toEqual([104, 101, 108, 108, 111]);
    expect(Array.from(base64ToBytes('AP+A'))).toEqual([0, 255, 128]);
  });

  it('rastgele baytları kayıpsız çevirir', () => {
    const bytes = new Uint8Array(257);
    for (let index = 0; index < bytes.length; index += 1) bytes[index] = (index * 37) % 256;
    expect(Array.from(base64ToBytes(bytesToBase64(bytes)))).toEqual(Array.from(bytes));
  });

  it('geçersiz base64 metnini reddeder', () => {
    expect(() => base64ToBytes('abc')).toThrow();
    expect(() => base64ToBytes('ab$c')).toThrow();
  });
});

describe('payloadChecksum', () => {
  it('FNV-1a 32 bit sonucu üretir', () => {
    expect(payloadChecksum('hello')).toBe('4f9f2cab');
    expect(payloadChecksum('')).toBe('811c9dc5');
  });
});

describe('QR kareleri', () => {
  it('yükü karelere böler ve eksiksiz geri toplar', () => {
    const original = payload();
    const encoded = encodeQrTransfer(original);
    expect(encoded.total).toBeGreaterThan(0);
    expect(encoded.frames).toHaveLength(encoded.total);
    expect(encoded.frames.every((frame) => frame.length < 2100)).toBe(true);

    const frame = parseQrFrame(encoded.frames[0]);
    expect(frame).not.toBeNull();
    expect(frame?.transferId).toBe(TRANSFER_ID);
    expect(frame?.total).toBe(encoded.total);

    const collector = collectAll(encoded.frames);
    expect(collector.isComplete).toBe(true);
    expect(collector.progress).toEqual({ received: encoded.total, total: encoded.total, percent: 100 });

    const decoded = collector.assemble();
    expect(decoded.payload).toEqual(original);
    expect(decoded.jsonBytes).toBe(encoded.jsonBytes);
    expect(decoded.compressedBytes).toBe(encoded.compressedBytes);
  });

  it('kareleri sırasız ve yinelenen biçimde kabul eder', () => {
    const encoded = encodeQrTransfer(payload());
    const collector = new QrFrameCollector();
    const texts = [...encoded.frames].reverse();
    const statuses: string[] = [];

    for (const text of texts) {
      const frame = parseQrFrame(text);
      if (!frame) throw new Error('Kare okunamadı');
      statuses.push(collector.add(frame));
      statuses.push(collector.add(frame));
    }

    expect(statuses.filter((status) => status === 'accepted')).toHaveLength(encoded.total);
    expect(statuses.filter((status) => status === 'duplicate')).toHaveLength(encoded.total);
    expect(collector.isComplete).toBe(true);
    expect(collector.assemble().payload).toEqual(payload());
  });

  it('yeni aktarım kimliği geldiğinde ilerlemeyi sıfırlar', () => {
    const encoded = encodeQrTransfer(payload());
    const collector = new QrFrameCollector();
    if (encoded.total > 1) {
      const first = parseQrFrame(encoded.frames[0]);
      if (first) collector.add(first);
      expect(collector.progress.received).toBe(1);
    }

    const other = encodeQrTransfer(payload({ transferId: 'ffffffffffffffff' }));
    const otherFrame = parseQrFrame(other.frames[0]);
    if (!otherFrame) throw new Error('Kare okunamadı');
    expect(collector.add(otherFrame)).toBe(encoded.total > 1 ? 'restarted' : 'accepted');
    expect(collector.progress.received).toBe(1);
  });

  it('eksik kareyle birleştirmeyi reddeder', () => {
    const encoded = encodeQrTransfer(payload());
    const collector = new QrFrameCollector();
    const frame = parseQrFrame(encoded.frames[0]);
    if (!frame) throw new Error('Kare okunamadı');
    collector.add(frame);
    if (encoded.total > 1) {
      expect(collector.isComplete).toBe(false);
      expect(() => collector.assemble()).toThrow(/tamamlanmadı/);
    }
  });

  it('bozulan veride bütünlük hatası verir', () => {
    const original = payload();
    const encoded = encodeQrTransfer(original);
    const frame = parseQrFrame(encoded.frames[0]);
    if (!frame) throw new Error('Kare okunamadı');
    const corrupted = `${frame.data.slice(0, -1)}${frame.data.endsWith('A') ? 'B' : 'A'}`;
    const collector = new QrFrameCollector();
    collector.add({ ...frame, data: corrupted });
    for (const text of encoded.frames.slice(1)) {
      const next = parseQrFrame(text);
      if (next) collector.add(next);
    }
    expect(() => collector.assemble()).toThrow(/bütünlük/);
  });

  it('geçersiz kareleri reddeder', () => {
    expect(parseQrFrame('hello')).toBeNull();
    expect(parseQrFrame('IZLQ1|id|0/1|abcd|10|AAAA')).toBeNull();
    expect(parseQrFrame(`IZLQ1|${TRANSFER_ID}|5/1|4f9f2cab|10|AAAA`)).toBeNull();
    expect(parseQrFrame(`IZLQ1|${TRANSFER_ID}|0/1|zzzzzzzz|10|AAAA`)).toBeNull();
    expect(parseQrFrame(`IZLQ1|${TRANSFER_ID}|0/1|4f9f2cab|10|AA$A`)).toBeNull();
    expect(parseQrFrame(`IZLQ1|${TRANSFER_ID}|0/1|4f9f2cab|99999999|AAAA`)).toBeNull();
    expect(parseQrFrame(`IZLQ1|${TRANSFER_ID}|0/${QR_MAX_FRAMES + 1}|4f9f2cab|10|AAAA`)).toBeNull();
  });

  it('QR kapasitesini aşan yükü reddeder', () => {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let seed = 987654321;
    let noise = '';
    for (let index = 0; index < 1_200_000; index += 1) {
      seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
      noise += alphabet[seed % alphabet.length];
    }
    const huge = payload({
      assets: [
        {
          ...payload().assets[0],
          description: noise,
          name: 'Büyük açıklama',
        },
      ],
    });
    expect(() => encodeQrTransfer(huge)).toThrow(QrTransferTooLargeError);
  });

  it('kare boyutu sabit sınırın altında kalır', () => {
    const encoded = encodeQrTransfer(payload());
    const frame = parseQrFrame(encoded.frames[0]);
    expect(frame?.data.length).toBeLessThanOrEqual(QR_CHUNK_SIZE);
  });
});

describe('validateQrPayload', () => {
  it('geçerli yükü kabul eder ve sayıları doğrular', () => {
    const original = payload();
    const validated = validateQrPayload(JSON.parse(JSON.stringify(original)));
    expect(validated).toEqual(original);
    expect(qrPayloadSummary(validated)).toBe('1 varlık · 2 kayıt');
  });

  it('yanlış biçim, sürüm ve sayıları reddeder', () => {
    expect(() => validateQrPayload(null)).toThrow();
    expect(() => validateQrPayload({ ...payload(), format: 'baska' })).toThrow(/izleer/);
    expect(() => validateQrPayload({ ...payload(), version: 2 })).toThrow(/sürüm/);
    expect(() =>
      validateQrPayload({ ...payload(), counts: { types: 1, assets: 2, entries: 2 } }),
    ).toThrow(/sayıları/);
  });

  it('bilinmeyen varlığa bağlı kaydı reddeder', () => {
    const broken = payload();
    broken.entries = [{ ...broken.entries[0], assetId: 'yok' }];
    broken.counts = { ...broken.counts, entries: 1 };
    expect(() => validateQrPayload(broken)).toThrow(/bilinmeyen/);
  });
});
