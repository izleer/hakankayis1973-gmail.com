import { getDatabase } from '../db';
import {
  DEFAULT_OFFLINE_GRACE_DAYS,
  entitlementFromApi,
  evaluateEntitlement,
  FREE_ENTITLEMENT,
  normalizeEntitlementStatus,
  normalizeStore,
  mapApiPlan,
} from '../lib/entitlement';
import { nowIso } from '../lib/ids';
import type { EffectiveEntitlement, EntitlementRecord } from '../types';
import { ApiRequestError, fetchBillingStatus, getStoredSession, clearStoredSession } from './api';

/**
 * Çevrimdışı yetki önbelleği.
 *
 * Sunucu doğrulaması başarılı olduğunda sonuç `subscription_cache` tablosuna
 * yazılır. Uygulama her açılışta bu kaydı okur; internet yoksa son doğrulanan
 * plan `offlineGraceDays` boyunca geçerli sayılır. Süre dolduğunda plan
 * ücretsize düşer ama hiçbir veri silinmez.
 */

type CacheRow = {
  plan: string;
  status: string;
  store: string | null;
  product_id: string | null;
  expires_at: string | null;
  verified_at: string | null;
  offline_grace_days: number;
};

export async function readCachedEntitlement(): Promise<EntitlementRecord> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<CacheRow>('SELECT * FROM subscription_cache WHERE id = 1');
  if (!row) return FREE_ENTITLEMENT;
  return {
    plan: mapApiPlan(row.plan),
    status: normalizeEntitlementStatus(row.status),
    store: normalizeStore(row.store),
    productId: row.product_id,
    expiresAt: row.expires_at,
    verifiedAt: row.verified_at,
    offlineGraceDays: row.offline_grace_days ?? DEFAULT_OFFLINE_GRACE_DAYS,
  };
}

export async function saveCachedEntitlement(record: EntitlementRecord): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT INTO subscription_cache
       (id, plan, status, store, product_id, expires_at, verified_at, offline_grace_days)
     VALUES (1, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       plan = excluded.plan,
       status = excluded.status,
       store = excluded.store,
       product_id = excluded.product_id,
       expires_at = excluded.expires_at,
       verified_at = excluded.verified_at,
       offline_grace_days = excluded.offline_grace_days`,
    [
      record.plan,
      record.status,
      record.store,
      record.productId,
      record.expiresAt,
      record.verifiedAt,
      record.offlineGraceDays,
    ],
  );
}

/** Önbelleği ücretsiz plana döndürür (çıkışta çağrılır). */
export async function resetCachedEntitlement(): Promise<void> {
  await saveCachedEntitlement({
    ...FREE_ENTITLEMENT,
    verifiedAt: nowIso(),
    status: 'none',
  });
}

/** Cihazdaki etkin yetki; ağ beklemez. */
export async function loadEntitlement(now: Date = new Date()): Promise<EffectiveEntitlement> {
  return evaluateEntitlement(await readCachedEntitlement(), now);
}

export type EntitlementRefresh = {
  entitlement: EffectiveEntitlement;
  /** Sunucuya ulaşılıp yetki yenilendi mi? */
  synced: boolean;
  message: string | null;
};

/**
 * Sunucudan güncel yetkiyi çeker ve önbelleği günceller. Giriş yoksa veya ağ
 * hatası olursa cihazdaki kayıt döner; çağıran taraf `synced` ile ayırt eder.
 */
export async function refreshEntitlement(): Promise<EntitlementRefresh> {
  const cached = await loadEntitlement();
  const session = await getStoredSession();
  if (!session) {
    return {
      entitlement: cached,
      synced: false,
      message: 'Aboneliği doğrulamak için hesabınıza giriş yapın.',
    };
  }

  try {
    const status = await fetchBillingStatus(session.token);
    const record = entitlementFromApi(status);
    await saveCachedEntitlement(record);
    return {
      entitlement: evaluateEntitlement(record),
      synced: true,
      message: null,
    };
  } catch (caught) {
    // Oturum sunucuda geçersizse (süre doldu, iptal edildi) yerel oturumu
    // kapatır ve yetkiyi ücretsize döndürürüz. Arşiv verisi korunur.
    if (caught instanceof ApiRequestError && caught.status === 401) {
      await clearStoredSession();
      await resetCachedEntitlement();
      return {
        entitlement: await loadEntitlement(),
        synced: false,
        message: 'Oturumunuz sona erdi. Yeniden giriş yapın.',
      };
    }
    return {
      entitlement: cached,
      synced: false,
      message:
        caught instanceof Error ? caught.message : 'Sunucuya ulaşılamadı; son doğrulanan yetki kullanılıyor.',
    };
  }
}
