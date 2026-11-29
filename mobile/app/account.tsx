import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { router, Stack } from 'expo-router';
import {
  AppHeader,
  Badge,
  Button,
  Card,
  Divider,
  Field,
  KeyValue,
  Loading,
  Notice,
  Screen,
  SectionTitle,
} from '@/components/ui';
import { useAsyncData } from '@/src/hooks/useAsyncData';
import { formatDateTime } from '@/src/lib/format';
import {
  entitlementNotice,
  entitlementStateLabel,
  entitlementTone,
  planLabel,
  storeLabel,
} from '@/src/lib/entitlement';
import {
  apiBaseUrl,
  clearStoredSession,
  getStoredSession,
  login,
  logout,
  register,
  storeSession,
} from '@/src/services/api';
import { loadEntitlement, refreshEntitlement, resetCachedEntitlement } from '@/src/services/entitlement';
import { theme } from '@/src/theme';

type Mode = 'login' | 'register';

export default function AccountScreen() {
  const [mode, setMode] = useState<Mode>('login');
  const [identifier, setIdentifier] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const { data, loading, reload } = useAsyncData(async () => {
    const [session, entitlement] = await Promise.all([getStoredSession(), loadEntitlement()]);
    return { session, entitlement };
  }, []);

  const session = data?.session ?? null;
  const entitlement = data?.entitlement ?? null;

  const submit = async () => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const result =
        mode === 'login'
          ? await login(identifier, password)
          : await register({ email, username, displayName, password });
      await storeSession(result);
      const refreshed = await refreshEntitlement();
      setPassword('');
      await reload();
      setMessage(
        refreshed.synced
          ? 'Giriş yapıldı ve abonelik doğrulandı.'
          : (refreshed.message ?? 'Giriş yapıldı. Abonelik bilgisi daha sonra yenilenecek.'),
      );
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Giriş yapılamadı.');
    } finally {
      setBusy(false);
    }
  };

  const sync = async () => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const refreshed = await refreshEntitlement();
      await reload();
      if (refreshed.synced) {
        setMessage('Abonelik sunucudan doğrulandı.');
      } else {
        setError(refreshed.message ?? 'Abonelik doğrulanamadı.');
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Abonelik doğrulanamadı.');
    } finally {
      setBusy(false);
    }
  };

  const signOut = () => {
    Alert.alert(
      'Çıkış yap',
      'Bu cihazdaki hesap oturumu kapatılır. Arşiviniz, fotoğraflarınız ve raporlarınız silinmez; ücretli özellikler abonelik doğrulanana kadar kapanır.',
      [
        { text: 'Vazgeç', style: 'cancel' },
        {
          text: 'Çıkış yap',
          style: 'destructive',
          onPress: async () => {
            setBusy(true);
            setError(null);
            setMessage(null);
            try {
              if (session) await logout(session.token);
              await clearStoredSession();
              await resetCachedEntitlement();
              await reload();
              setMessage('Çıkış yapıldı. Yerel arşiviniz olduğu gibi duruyor.');
            } finally {
              setBusy(false);
            }
          },
        },
      ],
    );
  };

  const notice = entitlement ? entitlementNotice(entitlement) : null;

  return (
    <>
      <Stack.Screen options={{ title: 'Hesap ve abonelik' }} />
      <Screen refreshing={loading} onRefresh={reload}>
        <AppHeader
          eyebrow="Hesap"
          title="Hesap ve abonelik"
          subtitle="Hesap yalnızca aboneliği doğrulamak için kullanılır. Arşiv verisi cihazda kalır."
        />

        {loading && !data ? <Loading label="Hesap durumu okunuyor…" /> : null}
        {error ? <Notice title="İşlem tamamlanamadı" tone="danger">{error}</Notice> : null}
        {message ? <Notice title="Bilgi" tone="green">{message}</Notice> : null}

        {session ? (
          <>
            <SectionTitle title="Oturum" description="Abonelik bu hesapla eşleştirilir." />
            <Card>
              <KeyValue label="Görünen ad" value={session.user.displayName} />
              <KeyValue label="Kullanıcı adı" value={`@${session.user.username}`} />
              <KeyValue label="E-posta" value={session.user.email} />
              <KeyValue label="Sunucu planı" value={planLabel(entitlement?.plan ?? 'free')} />
              <KeyValue label="Oturum bitişi" value={formatDateTime(session.expiresAt)} />
              <Divider />
              <Button
                label={busy ? 'Doğrulanıyor…' : 'Aboneliği sunucudan doğrula'}
                onPress={sync}
                loading={busy}
              />
              <Button label="Çıkış yap" variant="secondary" onPress={signOut} disabled={busy} />
            </Card>

            <SectionTitle title="Plan" description="Ücretli özellikler yalnızca doğrulanmış abonelikle açılır." />
            <Card tone={entitlement?.paid ? 'green' : 'default'}>
              <View style={styles.rowBetween}>
                <Text style={styles.plan}>{planLabel(entitlement?.plan ?? 'free')}</Text>
                {entitlement ? (
                  <Badge
                    label={entitlementStateLabel(entitlement)}
                    tone={entitlementTone(entitlement)}
                  />
                ) : null}
              </View>
              <KeyValue label="Mağaza" value={storeLabel(entitlement?.store ?? null)} />
              <KeyValue label="Ürün" value={entitlement?.productId ?? '—'} />
              <KeyValue label="Abonelik bitişi" value={formatDateTime(entitlement?.expiresAt)} />
              <KeyValue label="Son doğrulama" value={formatDateTime(entitlement?.verifiedAt)} />
              <KeyValue
                label="Çevrimdışı tolerans"
                value={
                  entitlement?.graceDaysLeft === null || entitlement?.graceDaysLeft === undefined
                    ? '—'
                    : `${entitlement.graceDaysLeft} gün kaldı`
                }
              />
            </Card>
            {notice ? <Notice title="Dikkat" tone="warning">{notice}</Notice> : null}
          </>
        ) : (
          <>
            <Notice title="Giriş gerekli" tone="info">
              Abonelik doğrulaması ve satın alımları geri yükleme için hesap gerekir. Giriş yapmasanız
              da arşiv, rapor ve dışa aktarma tam olarak çalışır.
            </Notice>

            <SectionTitle
              title={mode === 'login' ? 'Giriş yap' : 'Hesap oluştur'}
              description={
                mode === 'login'
                  ? 'E-posta veya kullanıcı adınızla giriş yapın.'
                  : 'Hesap, aboneliği cihazlar arasında tanımak için kullanılır.'
              }
            />
            <Card>
              {mode === 'login' ? (
                <Field
                  label="E-posta veya kullanıcı adı"
                  value={identifier}
                  onChangeText={setIdentifier}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                  placeholder="ornek@eposta.com"
                />
              ) : (
                <>
                  <Field
                    label="E-posta"
                    value={email}
                    onChangeText={setEmail}
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="email-address"
                    placeholder="ornek@eposta.com"
                  />
                  <Field
                    label="Kullanıcı adı"
                    value={username}
                    onChangeText={setUsername}
                    autoCapitalize="none"
                    autoCorrect={false}
                    placeholder="yalnızca harf, rakam ve alt çizgi"
                  />
                  <Field
                    label="Görünen ad"
                    value={displayName}
                    onChangeText={setDisplayName}
                    placeholder="Adınız"
                  />
                </>
              )}
              <Field
                label="Şifre"
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
              />
              <Button
                label={busy ? 'Bağlanıyor…' : mode === 'login' ? 'Giriş yap' : 'Hesap oluştur'}
                onPress={submit}
                loading={busy}
                size="lg"
              />
              <Button
                label={mode === 'login' ? 'Hesabım yok, oluştur' : 'Zaten hesabım var'}
                variant="ghost"
                onPress={() => {
                  setMode(mode === 'login' ? 'register' : 'login');
                  setError(null);
                }}
                disabled={busy}
              />
            </Card>
          </>
        )}

        <SectionTitle title="Bağlantı" />
        <Card>
          <KeyValue label="API adresi" value={apiBaseUrl()} />
          <Text style={styles.muted}>
            Abonelik sunucuda doğrulanır. Uygulama arşiv içeriğini, fotoğrafları veya raporları
            sunucuya göndermez. Çevrimdışıyken son doğrulanan yetki 7 güne kadar geçerlidir.
          </Text>
          <Divider />
          <Button
            label="Yerel arşive dön"
            variant="secondary"
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/settings'))}
          />
        </Card>

        <Notice title="Satın alma henüz açık değil" tone="warning">
          Google Play / App Store satın alma ekranı bu sürümde bağlı değildir; hiçbir ücret alınmaz.
          Hesap ve doğrulama altyapısı, mağaza SDK'sı eklendiğinde aynı ekrandan kullanılacak.
        </Notice>
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  plan: { fontFamily: 'serif', fontSize: 20, color: theme.colors.green, fontWeight: '700' },
  muted: { fontSize: 12, color: theme.colors.muted, lineHeight: 18 },
});
