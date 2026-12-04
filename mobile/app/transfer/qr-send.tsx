import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { router, Stack } from 'expo-router';
import { useKeepAwake } from 'expo-keep-awake';
import QRCode from 'react-native-qrcode-svg';

import {
  Badge,
  Button,
  Card,
  KeyValue,
  Loading,
  Notice,
  ProgressBar,
  Screen,
  SectionTitle,
  StatTile,
} from '@/components/ui';
import { formatBytes } from '@/src/lib/format';
import { QrTransferTooLargeError } from '@/src/lib/qr-transfer';
import { createQrTransfer, type QrTransferBundle } from '@/src/services/qr-transfer';
import { theme } from '@/src/theme';

/** Tek karenin ekranda kalma süresi. Alıcı kamerası bu sürede kilitleyebilmelidir. */
const FRAME_INTERVAL_MS = 600;

export default function QrSendScreen() {
  useKeepAwake();

  const { width } = useWindowDimensions();
  const [bundle, setBundle] = useState<QrTransferBundle | null>(null);
  const [frameIndex, setFrameIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tooLarge, setTooLarge] = useState(false);

  const build = useCallback(async () => {
    setLoading(true);
    setError(null);
    setTooLarge(false);
    setBundle(null);
    setFrameIndex(0);
    setPlaying(true);
    try {
      const created = await createQrTransfer();
      setBundle(created);
    } catch (caught) {
      if (caught instanceof QrTransferTooLargeError) {
        setTooLarge(true);
      }
      setError(caught instanceof Error ? caught.message : 'QR aktarımı hazırlanamadı.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void build();
  }, [build]);

  useEffect(() => {
    if (!bundle || !playing) return;
    const timer = setInterval(() => {
      setFrameIndex((current) => (current + 1) % bundle.frames.length);
    }, FRAME_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [bundle, playing]);

  /** Ekran genişliğine göre QR boyutu; küçük ekranlarda da okunabilir kalır. */
  const qrSize = useMemo(() => Math.min(Math.max(width - 120, 220), 340), [width]);
  const totalFrames = bundle?.frames.length ?? 0;
  const percent = totalFrames > 0 ? ((frameIndex + 1) / totalFrames) * 100 : 0;

  const copyHint = () => {
    Alert.alert(
      'QR aktarımı',
      'Alıcı telefonda “Aktarım → QR ile al” ekranını açın ve bu ekrandaki kareleri kamerayla tarayın. ' +
        'İki telefonu sabit tutun; kareler sırayla yenilenir.',
    );
  };

  return (
    <>
      <Stack.Screen options={{ title: 'QR ile gönder' }} />
      <Screen>
        <SectionTitle
          title="QR ile aktar"
          description="Metin verilerini internet olmadan, iki telefon arasında kamera ile taşıyın."
        />

        {loading ? <Loading label="QR aktarımı hazırlanıyor…" /> : null}

        {error ? (
          <Notice title={tooLarge ? 'QR için çok büyük' : 'Aktarım hazırlanamadı'} tone={tooLarge ? 'warning' : 'danger'}>
            {error}
            {tooLarge
              ? '  Fotoğraflar QR ile taşınmaz. Tüm arşiv için .izleer yedeğini dosya olarak paylaşın.'
              : ''}
          </Notice>
        ) : null}

        {bundle ? (
          <>
            <Card tone="green">
              <View style={styles.cardTop}>
                <Text style={styles.cardTitle}>Bu kareleri taratın</Text>
                <Badge label={playing ? 'Oynatılıyor' : 'Duraklatıldı'} tone={playing ? 'green' : 'warning'} />
              </View>

              <View style={styles.qrFrame}>
                <QRCode
                  value={bundle.frames[frameIndex] ?? bundle.frames[0]}
                  size={qrSize}
                  ecl="M"
                  quietZone={8}
                  color={theme.colors.ink}
                  backgroundColor={theme.colors.white}
                />
              </View>

              <ProgressBar
                percent={percent}
                label={`Kare ${frameIndex + 1} / ${totalFrames} · ${playing ? 'otomatik yenileniyor' : 'duraklatıldı'}`}
              />

              <View style={styles.buttons}>
                <Button
                  label={playing ? 'Duraklat' : 'Devam et'}
                  variant="secondary"
                  onPress={() => setPlaying((current) => !current)}
                />
                <Button label="Baştan başlat" variant="ghost" onPress={() => setFrameIndex(0)} />
                <Button label="Yeniden oluştur" variant="ghost" onPress={() => void build()} />
              </View>

              <Text style={styles.helper}>
                Alıcı kareleri sırasız da toplayabilir. Aktarım tamamlanana kadar iki telefonu sabit tutun ve
                QR kodunu kameranın ortasına getirin.
              </Text>
            </Card>

            <View style={styles.stats}>
              <StatTile label="Varlık" value={String(bundle.summary.assets)} />
              <StatTile label="Kayıt" value={String(bundle.summary.entries)} />
              <StatTile label="Tür" value={String(bundle.summary.types)} />
              <StatTile label="Kare" value={String(totalFrames)} />
            </View>

            <Card>
              <KeyValue label="Aktarım kimliği" value={bundle.payload.transferId} />
              <KeyValue label="Sıkıştırılmış boyut" value={formatBytes(bundle.summary.compressedBytes)} />
              <KeyValue label="Açılmış JSON" value={formatBytes(bundle.summary.jsonBytes)} />
              <KeyValue label="Kapsam" value="Varlıklar, kayıtlar, ölçümler, hatırlatmalar, türler" />
              <KeyValue label="Kapsam dışı" value="Fotoğraflar, kapak görselleri, arşiv geçmişi" />
            </Card>

            <Button label="Nasıl kullanılır?" variant="ghost" onPress={copyHint} />
          </>
        ) : null}

        <Notice title="Sınırlar" tone="warning">
          QR aktarımı yalnızca metin verilerini taşır; fotoğraflar ve kapak görselleri aktarılmaz. Çok büyük
          arşivler QR kare sınırını aşabilir. Tam yedek, geri yükleme ve fotoğraflar için “Tüm verilerimi
          yedekle” ekranındaki .izleer arşivini kullanın.
        </Notice>

        {tooLarge ? (
          <Button label="Tam yedeğe git" variant="gold" onPress={() => router.push('/transfer/backup')} />
        ) : null}
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  cardTitle: { flex: 1, fontFamily: 'serif', fontSize: 18, color: theme.colors.ink, fontWeight: '600' },
  qrFrame: {
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    backgroundColor: theme.colors.white,
    borderRadius: theme.radius.md,
    padding: theme.space.sm,
  },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.space.sm },
  helper: { fontSize: 11.5, color: theme.colors.inkSoft, lineHeight: 17 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.space.sm },
});
