import { Alert, Linking } from 'react-native';
import { mapLink, type GeoPoint } from '@/src/lib/geo';

/**
 * Koordinatı cihazdaki harita uygulamasında veya tarayıcıda açar.
 *
 * Harita karoları çevrimdışı gelmediği için internet yoksa bağlantı açılamaz;
 * bu durumda koordinatlar konum alanında olduğu gibi kalır.
 */
export async function openMapLink(point: GeoPoint): Promise<void> {
  const url = mapLink(point);
  if (!url) {
    Alert.alert('Harita açılamadı', 'Konum koordinatı geçersiz.');
    return;
  }
  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert(
      'Harita açılamadı',
      'Harita uygulaması veya internet bağlantısı gerekir. Koordinatlar konum alanında korunuyor.',
    );
  }
}
