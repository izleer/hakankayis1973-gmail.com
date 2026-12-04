export interface GeoPoint {
  latitude: number;
  longitude: number;
}

const COORDINATE_PATTERN =
  /^\(?\s*([+-]?\d{1,3}(?:\.\d+)?)\s*(?:[,;]|\s)\s*([+-]?\d{1,3}(?:\.\d+)?)\s*\)?$/;

function isValidPoint(point: GeoPoint): boolean {
  const { latitude, longitude } = point;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return false;
  if (latitude < -90 || latitude > 90) return false;
  if (longitude < -180 || longitude > 180) return false;
  return true;
}

/**
 * GPS koordinatını konum metnine çevirir.
 *
 * Adres çözümlemesi yapmaz; bu yüzden veri bağlantısı olmadan da kullanılabilir.
 * Varsayılan beş ondalık yaklaşık 1 metre hassasiyete karşılık gelir.
 */
export function formatCoordinates(point: GeoPoint, digits = 5): string {
  const { latitude, longitude } = point;
  if (!isValidPoint(point)) return '';
  const precision = Math.min(6, Math.max(0, Math.trunc(digits)));
  return `${latitude.toFixed(precision)}, ${longitude.toFixed(precision)}`;
}

/**
 * Serbest metin konumdan koordinat okur.
 *
 * GPS ile yazılan `41.00824, 28.97836` biçimini ve noktalı ondalıkla yazılmış
 * varyantları (noktalı virgül, boşluk, parantez) kabul eder. Adres metinleri
 * için `null` döner; böylece “Balkon, İzmir” gibi değerler harita bağlantısına
 * dönüşmez. Virgüllü ondalık (41,00824) belirsiz olduğu için desteklenmez.
 */
export function parseCoordinates(text: string | null | undefined): GeoPoint | null {
  if (!text) return null;
  const match = COORDINATE_PATTERN.exec(text.trim());
  if (!match) return null;
  const point = { latitude: Number(match[1]), longitude: Number(match[2]) };
  return isValidPoint(point) ? point : null;
}

/**
 * Koordinatı harita bağlantısına çevirir.
 *
 * Google Haritalar'ın evrensel https bağlantısı kullanılır: yüklüyse harita
 * uygulamasında, değilse tarayıcıda açılır. Harita karoları için internet
 * gerekir; koordinatın kendisi cihazda saklı kalır.
 */
export function mapLink(point: GeoPoint): string {
  if (!isValidPoint(point)) return '';
  const query = encodeURIComponent(`${point.latitude},${point.longitude}`);
  return `https://www.google.com/maps/search/?api=1&query=${query}`;
}
