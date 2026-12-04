import { useCallback, useRef, useState } from 'react';
import { Alert, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { router, Stack } from 'expo-router';
import { useKeepAwake } from 'expo-keep-awake';
import { CameraView, useCameraPermissions } from 'expo-camera';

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
import {
  parseQrFrame,
  QrFrameCollector,
  qrPayloadSummary,
  type QrCollectStatus,
  type QrTransferPayload,
} from '@/src/lib/qr-transfer';
import { formatBytes } from '@/src/lib/format';
import { importQrTransfer, type QrImportResult } from '@/src/services/qr-transfer';
import { theme } from '@/src/theme';

const DUPLICATE_WINDOW_MS = 400;

interface Preview {
  payload: QrTransferPayload;
  jsonBytes: number;
  compressedBytes: number;
}

export default function QrReceiveScreen() {
  useKeepAwake();

  const { width } = useWindowDimensions();
  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const [scanning, setScanning] = useState(true);
  const [progress, setProgress] = useState({ received: 0, total: 0, percent: 0 });
  const [status, setStatus] = useState<QrCollectStatus | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<QrImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const collector = useRef(new QrFrameCollector());
  const lastScan = useRef<{ data: string; at: number } | null>(null);
  const finished = useRef(false);

  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    try {
      const assembled = collector.current.assemble();
      setPreview({
        payload: assembled.payload,
        jsonBytes: assembled.jsonBytes,
        compressedBytes: assembled.compressedBytes,
      });
      setScanning(false);
      setError(null);
    } catch (caught) {
      finished.current = false;
      collector.current.reset();
      setProgress({ received: 0, total: 0, percent: 0 });
      setStatus(null);
      setError(caught instanceof Error ? caught.message : 'QR verisi okunamadı.');
    }
  }, []);

  const handleScan = useCallback(
    (scanned: { data: string }) => {
      if (!scanning || preview || result) return;
      const now = Date.now();
      if (
        lastScan.current &&
        lastScan.current.data === scanned.data &&
        now - lastScan.current.at < DUPLICATE_WINDOW_MS
      ) {
        return;
      }
      lastScan.current = { data: scanned.data, at: now };

      const frame = parseQrFrame(scanned.data);
      if (!frame) return;

      const next = collector.current.add(frame);
      if (next === 'ignored') return;

      setProgress(collector.current.progress);
      setStatus(next);
      setError(null);
      if (collector.current.isComplete) finish();
    },
    [scanning, preview, result, finish],
  );

  const reset = () => {
    collector.current.reset();
    lastScan.current = null;
    finished.current = false;
    setPreview(null);
    setResult(null);
    setError(null);
    setStatus(null);
    setProgress({ received: 0, total: 0, percent: 0 });
    setScanning(true);
    setTorch(false);
  };

  const runImport = async () => {
    if (!preview) return;
    setImporting(true);
    setError(null);
    try {
      const imported = await importQrTransfer(preview.payload);
      setResult(imported);
      setPreview(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'QR aktarımı birleştirilemedi.');
    } finally {
      setImporting(false);
    }
  };

  const confirmImport = () => {
    if (!preview) return;
    Alert.alert(
      'QR verisi birleştirilsin mi?',
      `${qrPayloadSummary(preview.payload)} mevcut arşivinize eklenecek. Aynı kayıtlar güncellenir, hiçbir veri silinmez.`,
      [
        { text: 'Vazgeç', style: 'cancel' },
        { text: 'Birleştir', onPress: () => void runImport() },
      ],
    );
  };

  const cameraSize = Math.min(Math.max(width - 64, 240), 400);
  const canScan = Boolean(permission?.granted) && scanning && !preview && !result;

  return (
    <>
      <Stack.Screen options={{ title: 'QR ile al' }} />
      <Screen>
        <SectionTitle
          title="QR ile al"
          description="Gönderen telefondaki QR karelerini kamerayla tarayın. İnternet gerekmez."
        />

        {error ? <Notice title="QR aktarımı" tone="danger">{error}</Notice> : null}

        {result ? (
          <Card tone="green">
            <View style={styles.rowBetween}>
              <Text style={styles.resultTitle}>Aktarım birleştirildi</Text>
              <Badge label="Tamam" tone="green" />
            </View>
            <KeyValue label="Varlık" value={String(result.assets)} />
            <KeyValue label="Kayıt" value={String(result.entries)} />
            <KeyValue label="Varlık türü" value={String(result.types)} />
            <KeyValue label="Aktarım kimliği" value={result.transferId} />
            <Button label="Varlıklara git" onPress={() => router.replace('/assets')} />
            <Button label="Yeni QR tara" variant="secondary" onPress={reset} />
          </Card>
        ) : null}

        {preview ? (
          <Card tone="green">
            <View style={styles.rowBetween}>
              <Text style={styles.resultTitle}>QR verisi tamamlandı</Text>
              <Badge label="Hazır" tone="green" />
            </View>
            <Text style={styles.previewSummary}>{qrPayloadSummary(preview.payload)}</Text>
            <KeyValue label="Varlık" value={String(preview.payload.counts.assets)} />
            <KeyValue label="Kayıt" value={String(preview.payload.counts.entries)} />
            <KeyValue label="Varlık türü" value={String(preview.payload.counts.types)} />
            <KeyValue label="Sıkıştırılmış boyut" value={formatBytes(preview.compressedBytes)} />
            <KeyValue label="Açılmış JSON" value={formatBytes(preview.jsonBytes)} />
            <KeyValue label="Gönderen uygulama" value={preview.payload.appVersion} />
            <Button label="Arşivimle birleştir" onPress={confirmImport} loading={importing} size="lg" />
            <Button label="Vazgeç ve yeniden tara" variant="ghost" onPress={reset} />
          </Card>
        ) : null}

        {!result && !preview ? (
          <>
            {!permission ? <Loading label="Kamera izni denetleniyor…" /> : null}

            {permission && !permission.granted ? (
              <Card>
                <Text style={styles.cardTitle}>Kamera izni gerekli</Text>
                <Text style={styles.helper}>
                  QR karelerini okuyabilmek için kameraya erişim gerekiyor. Görüntü cihazdan dışarı
                  gönderilmez.
                </Text>
                <Button
                  label={permission.canAskAgain ? 'Kamera izni ver' : 'İzin ayarlarını aç'}
                  onPress={() => void requestPermission()}
                />
                {!permission.canAskAgain ? (
                  <Text style={styles.helper}>
                    İzin kalıcı olarak reddedildi. Cihaz ayarlarından izleer için kamera iznini açın.
                  </Text>
                ) : null}
              </Card>
            ) : null}

            {permission?.granted ? (
              <View style={[styles.cameraWrap, { height: cameraSize }]}>
                <CameraView
                  style={StyleSheet.absoluteFill}
                  facing="back"
                  enableTorch={torch}
                  barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                  onBarcodeScanned={canScan ? handleScan : undefined}
                />
                <View pointerEvents="none" style={styles.overlay}>
                  <View style={styles.scanFrame} />
                  {!scanning ? (
                    <Text style={styles.overlayText}>Tarama duraklatıldı</Text>
                  ) : null}
                </View>
              </View>
            ) : null}

            {permission?.granted ? (
              <>
                <ProgressBar
                  percent={progress.percent}
                  label={
                    progress.total > 0
                      ? `Kare ${progress.received} / ${progress.total} alındı`
                      : 'QR kodu bekleniyor…'
                  }
                />
                <View style={styles.buttons}>
                  <Button
                    label={torch ? 'Işığı kapat' : 'Işığı aç'}
                    variant="secondary"
                    onPress={() => setTorch((current) => !current)}
                  />
                  <Button
                    label={scanning ? 'Duraklat' : 'Devam et'}
                    variant="ghost"
                    onPress={() => setScanning((current) => !current)}
                  />
                  <Button label="Sıfırla" variant="ghost" onPress={reset} />
                </View>
                {status === 'restarted' ? (
                  <Notice title="Yeni aktarım algılandı" tone="warning">
                    Farklı bir gönderim kimliği okundu; ilerleme baştan başlatıldı. Tek bir gönderen
                    telefondaki kareleri taramaya devam edin.
                  </Notice>
                ) : null}
              </>
            ) : null}
          </>
        ) : null}

        <View style={styles.stats}>
          <StatTile label="Alınan kare" value={String(progress.received)} />
          <StatTile label="Toplam kare" value={String(progress.total)} />
        </View>

        <Notice title="Nasıl çalışır?" tone="info">
          Gönderen telefonda “Aktarım → QR ile gönder” ekranını açın. Kareler otomatik yenilenir; alıcı
          kamera da kareleri sırasız toplayabilir. Aktarım tamamlandığında veriler UUID ile birleştirilir:
          aynı kayıt güncellenir, hiçbir şey silinmez, kaynak daha eskiyse yerel değişiklik korunur.
        </Notice>
        <Notice title="Kapsam" tone="warning">
          QR yalnızca metin verilerini taşır. Fotoğraflar ve kapak görselleri aktarılmaz; alıcı cihazdaki
          mevcut kapaklar korunur. Fotoğraflı tam aktarım için .izleer yedeğini kullanın.
        </Notice>
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  cardTitle: { fontFamily: 'serif', fontSize: 18, color: theme.colors.ink, fontWeight: '600' },
  resultTitle: { fontSize: 15, fontWeight: '700', color: theme.colors.green },
  previewSummary: { fontSize: 13, color: theme.colors.inkSoft },
  helper: { fontSize: 12, color: theme.colors.inkSoft, lineHeight: 18 },
  cameraWrap: {
    borderRadius: theme.radius.lg,
    overflow: 'hidden',
    backgroundColor: '#0E1511',
    borderWidth: 1,
    borderColor: theme.colors.lineStrong,
  },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.space.sm,
  },
  scanFrame: {
    width: '68%',
    aspectRatio: 1,
    borderRadius: theme.radius.md,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.85)',
  },
  overlayText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    backgroundColor: 'rgba(20,28,23,0.65)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: theme.radius.pill,
    overflow: 'hidden',
  },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.space.sm },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.space.sm },
});
