import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import * as Location from 'expo-location';
import { Button, Field } from '@/components/ui';
import { formatCoordinates, parseCoordinates } from '@/src/lib/geo';
import { openMapLink } from '@/src/services/map';

const LOCATION_TIMEOUT_MS = 20_000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('GPS konumu zaman aşımına uğradı. Açık alanda yeniden deneyin.'));
    }, ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/**
 * Konum alanı: elle yazılabildiği gibi GPS ile çevrimdışı koordinat da alınabilir.
 *
 * GPS alıcısı veri bağlantısı gerektirmez. Adres çözümlemesi yapılmadığı için
 * uçak modunda da yalnızca koordinat kaydedilir; açık alanda ilk konum biraz
 * gecikebilir.
 */
export function LocationField({
  value,
  onChangeText,
  hint,
}: {
  value: string;
  onChangeText: (value: string) => void;
  hint?: string;
}) {
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const point = parseCoordinates(value);

  const capture = async () => {
    if (locating) return;
    setLocating(true);
    setError(null);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        setError('Konum izni verilmedi. Konumu elle de girebilirsiniz.');
        return;
      }

      const servicesEnabled = await Location.hasServicesEnabledAsync();
      if (!servicesEnabled) {
        setError('Cihazın konum servisleri kapalı. Ayarlardan açıp yeniden deneyin.');
        return;
      }

      const position = await withTimeout(
        Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High,
          mayShowUserSettingsDialog: true,
        }),
        LOCATION_TIMEOUT_MS,
      );
      onChangeText(formatCoordinates(position.coords));
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : '';
      setError(
        message.includes('zaman aşımı')
          ? message
          : 'Konum alınamadı. Açık alanda yeniden deneyin.',
      );
    } finally {
      setLocating(false);
    }
  };

  return (
    <View style={styles.wrap}>
      <Field
        label="Konum"
        value={value}
        onChangeText={onChangeText}
        placeholder="Örn. Balkon, İzmir veya 41.00824, 28.97836"
        hint={hint ?? 'GPS çevrimdışı çalışır; adres çözümlemesi için internet gerekir.'}
        error={error ?? undefined}
      />
      <View style={styles.row}>
        <Button
          label="GPS ile konum al"
          size="sm"
          variant="secondary"
          onPress={capture}
          loading={locating}
          disabled={locating}
        />
        {point ? (
          <Button
            label="Haritada aç"
            size="sm"
            variant="ghost"
            onPress={() => openMapLink(point)}
          />
        ) : null}
        {value ? (
          <Button label="Temizle" size="sm" variant="ghost" onPress={() => onChangeText('')} />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
});
