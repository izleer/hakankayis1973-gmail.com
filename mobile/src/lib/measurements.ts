import type { Entry } from '../types';

/**
 * Ölçüm kayıtlarını grafik için hazırlayan saf yardımcılar.
 *
 * Grafik, varlık detayında ve raporlarda aynı kuralları kullanır: yalnızca
 * değeri olan `measurement` kayıtları birime göre gruplanır, eskiden yeniye
 * sıralanır ve en az iki nokta olan seriler çizilir.
 */

export interface MeasurementPoint {
  id: string;
  title: string;
  value: number;
  occurredAt: string;
}

export interface MeasurementSeries {
  /** Görüntülenen birim; birimsiz ölçümlerde boş dize. */
  unit: string;
  points: MeasurementPoint[];
  min: number;
  max: number;
  /** Son ölçüm eksi ilk ölçüm. */
  delta: number;
}

/**
 * Karşılaştırma raporu için tek bir birimin özeti. `measurementSeries`'ten
 * farklı olarak tek ölçümlü serileri de kapsar; rapor tüm ölçümleri göstermeli.
 */
export interface MeasurementComparison {
  unit: string;
  count: number;
  first: MeasurementPoint;
  last: MeasurementPoint;
  min: number;
  max: number;
  delta: number;
  /** İlk değere göre yüzde değişim; ilk değer 0 ise hesaplanamaz. */
  percent: number | null;
}

function unitKey(unit: string | null): string {
  return (unit ?? '').trim().toLocaleLowerCase('tr-TR');
}

/**
 * Ölçümleri birime göre gruplar. Tek ölçümlü birimler grafikte yer almaz,
 * çünkü bir gelişimi göstermez.
 */
export function measurementSeries(entries: Entry[]): MeasurementSeries[] {
  const groups = new Map<string, { unit: string; points: MeasurementPoint[] }>();

  for (const entry of entries) {
    if (entry.type !== 'measurement' || entry.measurementValue === null) continue;
    if (!Number.isFinite(entry.measurementValue)) continue;

    const key = unitKey(entry.measurementUnit);
    const group = groups.get(key) ?? {
      unit: (entry.measurementUnit ?? '').trim(),
      points: [],
    };
    group.points.push({
      id: entry.id,
      title: entry.title,
      value: entry.measurementValue,
      occurredAt: entry.occurredAt,
    });
    groups.set(key, group);
  }

  const series: MeasurementSeries[] = [];
  for (const group of groups.values()) {
    if (group.points.length < 2) continue;
    const points = [...group.points].sort((a, b) => {
      const byDate = a.occurredAt.localeCompare(b.occurredAt);
      return byDate !== 0 ? byDate : a.id.localeCompare(b.id);
    });
    const values = points.map((point) => point.value);
    const first = points[0]?.value ?? 0;
    const last = points[points.length - 1]?.value ?? 0;
    series.push({
      unit: group.unit,
      points,
      min: Math.min(...values),
      max: Math.max(...values),
      delta: last - first,
    });
  }

  return series.sort((a, b) => a.unit.localeCompare(b.unit, 'tr-TR'));
}

/**
 * Bir ölçümün çubuk yüksekliği için 0–1 arası oran.
 * Serideki en düşük değer taban alınır; tüm değerler eşitse orta yükseklik.
 */
export function barRatio(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return 0;
  if (max <= min) return 0.5;
  return Math.max(0, Math.min(1, (value - min) / (max - min)));
}

/**
 * Varlık bazında ölçümleri birime göre özetler. Karşılaştırma raporunda her
 * varlık için bir satır üretilir; tek ölçümlü birimler atlanmaz.
 */
export function measurementComparison(entries: Entry[]): MeasurementComparison[] {
  const groups = new Map<string, { unit: string; points: MeasurementPoint[] }>();

  for (const entry of entries) {
    if (entry.type !== 'measurement' || entry.measurementValue === null) continue;
    if (!Number.isFinite(entry.measurementValue)) continue;

    const key = unitKey(entry.measurementUnit);
    const group = groups.get(key) ?? {
      unit: (entry.measurementUnit ?? '').trim(),
      points: [],
    };
    group.points.push({
      id: entry.id,
      title: entry.title,
      value: entry.measurementValue,
      occurredAt: entry.occurredAt,
    });
    groups.set(key, group);
  }

  const rows: MeasurementComparison[] = [];
  for (const group of groups.values()) {
    const points = [...group.points].sort((a, b) => {
      const byDate = a.occurredAt.localeCompare(b.occurredAt);
      return byDate !== 0 ? byDate : a.id.localeCompare(b.id);
    });
    const first = points[0];
    const last = points[points.length - 1];
    if (!first || !last) continue;
    const values = points.map((point) => point.value);
    const delta = last.value - first.value;
    rows.push({
      unit: group.unit,
      count: points.length,
      first,
      last,
      min: Math.min(...values),
      max: Math.max(...values),
      delta,
      percent: first.value === 0 ? null : (delta / Math.abs(first.value)) * 100,
    });
  }

  return rows.sort((a, b) => a.unit.localeCompare(b.unit, 'tr-TR'));
}
