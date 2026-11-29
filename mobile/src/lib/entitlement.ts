import type {
  AppPlan,
  EffectiveEntitlement,
  EntitlementRecord,
  EntitlementStatus,
  EntitlementStore,
} from '../types';

/**
 * Abonelik yetkisinin saf (yan etkisiz) kuralları.
 *
 * Kural: sunucu doğrulaması olmadan ücretli özellik açılmaz. Doğrulama bir kez
 * yapıldıktan sonra cihaz, `offlineGraceDays` boyunca çevrimdışı çalışabilir.
 * Tolerans dolduğunda ücretli özellikler kapanır; arşiv, rapor ve dışa aktarma
 * her zaman açık kalır ve hiçbir veri silinmez.
 */

const DAY_MS = 86_400_000;
export const DEFAULT_OFFLINE_GRACE_DAYS = 7;

export const FREE_ENTITLEMENT: EntitlementRecord = {
  plan: 'free',
  status: 'none',
  store: null,
  productId: null,
  expiresAt: null,
  verifiedAt: null,
  offlineGraceDays: DEFAULT_OFFLINE_GRACE_DAYS,
};

/** API plan adını (`plus`) uygulama planına (`premium_plus`) çevirir. */
export function mapApiPlan(value: unknown): AppPlan {
  if (value === 'plus' || value === 'premium_plus') return 'premium_plus';
  if (value === 'premium') return 'premium';
  return 'free';
}

export function normalizeEntitlementStatus(value: unknown): EntitlementStatus {
  if (value === 'active') return 'active';
  if (value === 'grace') return 'grace';
  if (value === 'expired') return 'expired';
  if (value === 'refunded') return 'refunded';
  return 'none';
}

export function normalizeStore(value: unknown): EntitlementStore | null {
  return value === 'google' || value === 'apple' ? value : null;
}

export function planLabel(plan: AppPlan): string {
  if (plan === 'premium_plus') return 'Premium Plus';
  if (plan === 'premium') return 'Premium';
  return 'Ücretsiz';
}

export function storeLabel(store: EntitlementStore | null): string {
  if (store === 'google') return 'Google Play';
  if (store === 'apple') return 'App Store';
  return '—';
}

export function isPaidPlan(plan: AppPlan): boolean {
  return plan !== 'free';
}

function clampGraceDays(value: unknown): number {
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) return DEFAULT_OFFLINE_GRACE_DAYS;
  return Math.min(60, Math.max(0, Math.trunc(numeric)));
}

function timeOf(value: string | null): number | null {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : parsed;
}

/** Sunucu yanıtını yerel kayda dönüştürür. */
export function entitlementFromApi(input: {
  plan: unknown;
  status: unknown;
  expiresAt?: string | null;
  verifiedAt?: string | null;
  offlineGraceDays?: number | null;
  store?: unknown;
  productId?: string | null;
}): EntitlementRecord {
  return {
    plan: mapApiPlan(input.plan),
    status: normalizeEntitlementStatus(input.status),
    store: normalizeStore(input.store),
    productId: typeof input.productId === 'string' ? input.productId : null,
    expiresAt: typeof input.expiresAt === 'string' ? input.expiresAt : null,
    verifiedAt: typeof input.verifiedAt === 'string' ? input.verifiedAt : null,
    offlineGraceDays: clampGraceDays(input.offlineGraceDays),
  };
}

/**
 * Önbellekteki kaydı, çevrimdışı toleransı uygulayarak değerlendirir.
 * `now` test edilebilirlik için dışarıdan verilebilir.
 */
export function evaluateEntitlement(
  record: EntitlementRecord,
  now: Date = new Date(),
): EffectiveEntitlement {
  const nowMs = now.getTime();
  const verifiedMs = timeOf(record.verifiedAt);
  const graceDays = clampGraceDays(record.offlineGraceDays);
  const graceEndsMs = verifiedMs === null ? null : verifiedMs + graceDays * DAY_MS;
  const cacheAgeDays =
    verifiedMs === null ? null : Math.max(0, Math.floor((nowMs - verifiedMs) / DAY_MS));
  const graceDaysLeft =
    graceEndsMs === null ? null : Math.max(0, Math.ceil((graceEndsMs - nowMs) / DAY_MS));

  const base: EffectiveEntitlement = {
    ...record,
    offlineGraceDays: graceDays,
    state: 'free',
    paid: false,
    cacheAgeDays,
    graceDaysLeft,
  };

  if (record.plan === 'free') {
    return { ...base, state: 'free' };
  }
  if (record.status === 'refunded') {
    return { ...base, state: 'refunded' };
  }
  if (record.status !== 'active' && record.status !== 'grace') {
    return { ...base, state: 'expired' };
  }
  if (verifiedMs === null || graceEndsMs === null) {
    return { ...base, state: 'expired' };
  }
  if (nowMs >= graceEndsMs) {
    return { ...base, state: 'expired', graceDaysLeft: 0 };
  }

  // Sunucu "etkin" dediyse ama bitiş tarihi geçmişse, doğrulama önbelleği
  // dolana kadar erişim sürer; bu durum kullanıcıya açıkça bildirilir.
  const expiresMs = timeOf(record.expiresAt);
  if (expiresMs !== null && nowMs >= expiresMs) {
    return { ...base, state: 'offline_grace', paid: true };
  }

  return { ...base, state: 'verified', paid: true };
}

/** Kullanıcıya gösterilecek kısa uyarı; sorun yoksa null. */
export function entitlementNotice(entitlement: EffectiveEntitlement): string | null {
  switch (entitlement.state) {
    case 'offline_grace':
      return `Aboneliğin bitiş tarihi geçti. Çevrimdışı erişim ${entitlement.graceDaysLeft ?? 0} gün içinde kapanacak; internet bağlantısı kurup yenilemeyi doğrulayın.`;
    case 'expired':
      return 'Çevrimdışı doğrulama süresi doldu. Ücretli özellikler kapalı; arşiviniz, raporlarınız ve dışa aktarma açık.';
    case 'refunded':
      return 'Abonelik iade edildi veya iptal edildi. Verileriniz silinmedi.';
    default:
      return null;
  }
}

/** Durum rozetinin rengi için kısa anahtar. */
export function entitlementTone(
  entitlement: EffectiveEntitlement,
): 'green' | 'gold' | 'warning' | 'danger' | 'muted' {
  switch (entitlement.state) {
    case 'verified':
      return 'green';
    case 'offline_grace':
      return 'gold';
    case 'expired':
      return 'warning';
    case 'refunded':
      return 'danger';
    default:
      return 'muted';
  }
}

export function entitlementStateLabel(entitlement: EffectiveEntitlement): string {
  switch (entitlement.state) {
    case 'verified':
      return 'Doğrulandı';
    case 'offline_grace':
      return 'Çevrimdışı tolerans';
    case 'expired':
      return 'Doğrulama gerekli';
    case 'refunded':
      return 'İade edildi';
    default:
      return 'Ücretsiz';
  }
}
