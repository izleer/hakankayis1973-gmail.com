import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { getMeta, setMeta } from '../db/repo';

/**
 * Oturum saklama katmanı.
 *
 * Yerel platformlarda (iOS/Android) oturum jetonu işletim sisteminin güvenli
 * deposunda (Keychain / Keystore) tutulur. Web'de SecureStore bulunmadığı için
 * SQLite `meta` tablosuna geri düşülür. Eski sürümlerden kalan SQLite kaydı
 * ilk okumada güvenli depoya taşınır ve düz metin kopya silinir.
 */

const SECURE_KEY = 'izleer.api.session';
const META_KEY = 'api.session';

const nativeSecure = Platform.OS === 'ios' || Platform.OS === 'android';

async function readMeta(): Promise<string | null> {
  const raw = await getMeta(META_KEY);
  return raw && raw.length > 0 ? raw : null;
}

export async function readSessionRaw(): Promise<string | null> {
  if (!nativeSecure) return readMeta();

  try {
    const secure = await SecureStore.getItemAsync(SECURE_KEY);
    if (secure) return secure;
  } catch {
    // Güvenli depo okunamazsa mevcut SQLite kaydıyla devam edilir.
    return readMeta();
  }

  const legacy = await readMeta();
  if (!legacy) return null;

  try {
    await SecureStore.setItemAsync(SECURE_KEY, legacy);
    await setMeta(META_KEY, '');
  } catch {
    // Taşıma başarısız olsa da oturum okunabilir kalır.
  }
  return legacy;
}

export async function writeSessionRaw(raw: string): Promise<void> {
  if (!nativeSecure) {
    await setMeta(META_KEY, raw);
    return;
  }

  try {
    await SecureStore.setItemAsync(SECURE_KEY, raw);
    // Önceki sürümden kalan düz metin kopyayı temizle.
    if (await readMeta()) await setMeta(META_KEY, '');
  } catch {
    // Güvenli depo yazılamazsa uygulama çalışmaya devam etsin.
    await setMeta(META_KEY, raw);
  }
}

export async function deleteSessionRaw(): Promise<void> {
  if (nativeSecure) {
    try {
      await SecureStore.deleteItemAsync(SECURE_KEY);
    } catch {
      // Kayıt yoksa veya silinemezse yok sayılır.
    }
  }
  await setMeta(META_KEY, '');
}
