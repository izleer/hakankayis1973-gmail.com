import { describe, expect, it } from 'vitest';
import { formatCoordinates } from '../geo';

describe('formatCoordinates', () => {
  it('koordinatı beş ondalıkla biçimlendirir', () => {
    expect(
      formatCoordinates({ latitude: 41.0082376, longitude: 28.9783589 }),
    ).toBe('41.00824, 28.97836');
  });

  it('ondalık sayısını ayarlar', () => {
    expect(formatCoordinates({ latitude: 41.0082376, longitude: 28.9783589 }, 2)).toBe(
      '41.01, 28.98',
    );
    expect(formatCoordinates({ latitude: -33.8688, longitude: 151.2093 }, 0)).toBe(
      '-34, 151',
    );
  });

  it('ondalık sayısını 0-6 aralığına sınırlar', () => {
    expect(formatCoordinates({ latitude: 1.23456789, longitude: 2.3456789 }, 99)).toBe(
      '1.234568, 2.345679',
    );
    expect(formatCoordinates({ latitude: 1.23456789, longitude: 2.3456789 }, -3)).toBe(
      '1, 2',
    );
  });

  it('geçersiz koordinatlar için boş metin döndürür', () => {
    expect(formatCoordinates({ latitude: Number.NaN, longitude: 28 })).toBe('');
    expect(formatCoordinates({ latitude: 91, longitude: 28 })).toBe('');
    expect(formatCoordinates({ latitude: 41, longitude: -181 })).toBe('');
  });
});
