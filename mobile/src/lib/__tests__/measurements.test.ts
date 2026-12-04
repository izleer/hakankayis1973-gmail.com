import { describe, expect, it } from 'vitest';
import { barRatio, measurementComparison, measurementSeries } from '../measurements';
import type { Entry } from '../../types';

function measurement(patch: Partial<Entry> & Pick<Entry, 'id' | 'measurementValue'>): Entry {
  return {
    id: patch.id,
    assetId: 'a1',
    type: 'measurement',
    title: patch.title ?? 'Ölçüm',
    note: null,
    occurredAt: patch.occurredAt ?? '2026-01-01T00:00:00.000Z',
    measurementValue: patch.measurementValue,
    measurementUnit: patch.measurementUnit ?? null,
    reminderAt: null,
    reminderDone: false,
    extraJson: null,
    createdAt: patch.occurredAt ?? '2026-01-01T00:00:00.000Z',
    updatedAt: patch.occurredAt ?? '2026-01-01T00:00:00.000Z',
    deletedAt: null,
  };
}

describe('measurementSeries', () => {
  it('ölçümleri birime göre gruplar ve eskiden yeniye sıralar', () => {
    const series = measurementSeries([
      measurement({ id: 'b', measurementValue: 45, measurementUnit: 'cm', occurredAt: '2026-03-01T00:00:00.000Z' }),
      measurement({ id: 'a', measurementValue: 40, measurementUnit: 'cm', occurredAt: '2026-01-01T00:00:00.000Z' }),
      measurement({ id: 'c', measurementValue: 42.5, measurementUnit: 'cm', occurredAt: '2026-02-01T00:00:00.000Z' }),
      measurement({ id: 'd', measurementValue: 1.2, measurementUnit: 'kg', occurredAt: '2026-01-15T00:00:00.000Z' }),
      measurement({ id: 'e', measurementValue: 1.4, measurementUnit: 'kg', occurredAt: '2026-03-15T00:00:00.000Z' }),
    ]);

    expect(series).toHaveLength(2);
    expect(series[0]?.unit).toBe('cm');
    expect(series[0]?.points.map((point) => point.id)).toEqual(['a', 'c', 'b']);
    expect(series[0]?.min).toBe(40);
    expect(series[0]?.max).toBe(45);
    expect(series[0]?.delta).toBe(5);
    expect(series[1]?.unit).toBe('kg');
    expect(series[1]?.delta).toBeCloseTo(0.2);
  });

  it('tek ölçümlü birimi, ölçüm olmayan kayıtları ve boş değerleri atlar', () => {
    const series = measurementSeries([
      measurement({ id: 'tek', measurementValue: 10, measurementUnit: 'cm' }),
      { ...measurement({ id: 'not', measurementValue: 3 }), type: 'note' },
      { ...measurement({ id: 'bos', measurementValue: 0 }), measurementValue: null },
      { ...measurement({ id: 'nan', measurementValue: 0 }), measurementValue: Number.NaN },
    ]);
    expect(series).toEqual([]);
  });

  it('birim büyük/küçük harf ve boşluk farkını aynı grupta toplar', () => {
    const series = measurementSeries([
      measurement({ id: 'a', measurementValue: 1, measurementUnit: 'cm' }),
      measurement({ id: 'b', measurementValue: 2, measurementUnit: ' CM ', occurredAt: '2026-02-01T00:00:00.000Z' }),
    ]);
    expect(series).toHaveLength(1);
    expect(series[0]?.points).toHaveLength(2);
    expect(series[0]?.unit).toBe('cm');
  });

  it('birimsiz ölçümleri tek seride birleştirir', () => {
    const series = measurementSeries([
      measurement({ id: 'a', measurementValue: 5 }),
      measurement({ id: 'b', measurementValue: 7, occurredAt: '2026-02-01T00:00:00.000Z' }),
    ]);
    expect(series).toHaveLength(1);
    expect(series[0]?.unit).toBe('');
    expect(series[0]?.delta).toBe(2);
  });
});

describe('barRatio', () => {
  it('en düşük ve en yüksek değerleri 0 ve 1 aralığına oturtur', () => {
    expect(barRatio(40, 40, 50)).toBe(0);
    expect(barRatio(45, 40, 50)).toBe(0.5);
    expect(barRatio(50, 40, 50)).toBe(1);
  });

  it('eşit değerlerde orta yükseklik, aralık dışında sınırlar', () => {
    expect(barRatio(5, 5, 5)).toBe(0.5);
    expect(barRatio(4, 5, 10)).toBe(0);
    expect(barRatio(99, 5, 10)).toBe(1);
    expect(barRatio(Number.NaN, 5, 10)).toBe(0);
  });
});

describe('measurementComparison', () => {
  it('tek ölçümlü birimleri de özetler ve yüzde değişimi hesaplar', () => {
    const rows = measurementComparison([
      measurement({ id: 'a', measurementValue: 40, measurementUnit: 'cm', occurredAt: '2026-01-01T00:00:00.000Z' }),
      measurement({ id: 'b', measurementValue: 50, measurementUnit: 'cm', occurredAt: '2026-03-01T00:00:00.000Z' }),
      measurement({ id: 'c', measurementValue: 7, measurementUnit: 'kg', occurredAt: '2026-02-01T00:00:00.000Z' }),
    ]);

    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      unit: 'cm',
      count: 2,
      min: 40,
      max: 50,
      delta: 10,
      percent: 25,
    });
    expect(rows[0]?.first.id).toBe('a');
    expect(rows[0]?.last.id).toBe('b');
    expect(rows[1]).toMatchObject({ unit: 'kg', count: 1, delta: 0, percent: 0 });
  });

  it('ilk değer sıfırsa yüzde değişimi hesaplamaz', () => {
    const rows = measurementComparison([
      measurement({ id: 'a', measurementValue: 0, measurementUnit: 'cm' }),
      measurement({ id: 'b', measurementValue: 5, measurementUnit: 'cm', occurredAt: '2026-02-01T00:00:00.000Z' }),
    ]);
    expect(rows[0]?.delta).toBe(5);
    expect(rows[0]?.percent).toBeNull();
  });

  it('ölçüm olmayan kayıtları, boş ve geçersiz değerleri atlar', () => {
    const rows = measurementComparison([
      { ...measurement({ id: 'not', measurementValue: 3 }), type: 'note' },
      { ...measurement({ id: 'bos', measurementValue: 0 }), measurementValue: null },
      { ...measurement({ id: 'nan', measurementValue: 0 }), measurementValue: Number.NaN },
    ]);
    expect(rows).toEqual([]);
  });

  it('birimleri Türkçe sıraya göre dizer ve büyük/küçük harf farkını birleştirir', () => {
    const rows = measurementComparison([
      measurement({ id: 'a', measurementValue: 1, measurementUnit: 'kg' }),
      measurement({ id: 'b', measurementValue: 2, measurementUnit: 'cm' }),
      measurement({ id: 'c', measurementValue: 3, measurementUnit: ' CM ', occurredAt: '2026-02-01T00:00:00.000Z' }),
    ]);
    expect(rows.map((row) => row.unit)).toEqual(['cm', 'kg']);
    expect(rows[0]?.count).toBe(2);
  });
});
