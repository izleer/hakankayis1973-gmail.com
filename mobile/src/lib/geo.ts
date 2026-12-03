export interface GeoPoint {
  latitude: number;
  longitude: number;
}

/**
 * GPS koordinatını konum metnine çevirir.
 *
 * Adres çözümlemesi yapmaz; bu yüzden veri bağlantısı olmadan da kullanılabilir.
 * Varsayılan beş ondalık yaklaşık 1 metre hassasiyete karşılık gelir.
 */
export function formatCoordinates(point: GeoPoint, digits = 5): string {
  const { latitude, longitude } = point;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return '';
  if (latitude < -90 || latitude > 90) return '';
  if (longitude < -180 || longitude > 180) return '';
  const precision = Math.min(6, Math.max(0, Math.trunc(digits)));
  return `${latitude.toFixed(precision)}, ${longitude.toFixed(precision)}`;
}
