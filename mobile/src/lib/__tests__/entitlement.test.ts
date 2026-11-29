import { describe, expect, it } from 'vitest';
import {
  entitlementFromApi,
  entitlementNotice,
  entitlementStateLabel,
  evaluateEntitlement,
  FREE_ENTITLEMENT,
  mapApiPlan,
  planLabel,
  storeLabel,
} from '../entitlement';
import type { EntitlementRecord } from '../../types';

const NOW = new Date('2026-06-15T12:00:00.000Z');
const DAY = 86_400_000;

function record(patch: Partial<EntitlementRecord>): EntitlementRecord {
  return { ...FREE_ENTITLEMENT, ...patch };
}

function daysAgo(days: number): string {
  return new Date(NOW.getTime() - days * DAY).toISOString();
}

function daysAhead(days: number): string {
  return new Date(NOW.getTime() + days * DAY).toISOString();
}

describe('plan eşleme', () => {
  it('API plus planını premium_plus olarak saklar', () => {
    expect(mapApiPlan('plus')).toBe('premium_plus');
    expect(mapApiPlan('premium_plus')).toBe('premium_plus');
  });

  it('premium ve free planlarını korur', () => {
    expect(mapApiPlan('premium')).toBe('premium');
    expect(mapApiPlan('free')).toBe('free');
  });

  it('bilinmeyen değeri free sayar', () => {
    expect(mapApiPlan(undefined)).toBe('free');
    expect(mapApiPlan('gold')).toBe('free');
    expect(mapApiPlan(42)).toBe('free');
  });

  it('etiketleri Türkçe üretir', () => {
    expect(planLabel('free')).toBe('Ücretsiz');
    expect(planLabel('premium')).toBe('Premium');
    expect(planLabel('premium_plus')).toBe('Premium Plus');
    expect(storeLabel('google')).toBe('Google Play');
    expect(storeLabel('apple')).toBe('App Store');
    expect(storeLabel(null)).toBe('—');
  });
});

describe('sunucu yanıtını yerel kayda çevirme', () => {
  it('alanları normalize eder', () => {
    const result = entitlementFromApi({
      plan: 'plus',
      status: 'active',
      expiresAt: '2027-01-01T00:00:00.000Z',
      verifiedAt: NOW.toISOString(),
      offlineGraceDays: 7,
      store: 'google',
      productId: 'izleer_plus_yearly',
    });
    expect(result.plan).toBe('premium_plus');
    expect(result.status).toBe('active');
    expect(result.store).toBe('google');
    expect(result.productId).toBe('izleer_plus_yearly');
  });

  it('geçersiz toleransı varsayılana çeker ve sınırlar', () => {
    expect(entitlementFromApi({ plan: 'free', status: 'none', offlineGraceDays: -5 }).offlineGraceDays).toBe(0);
    expect(entitlementFromApi({ plan: 'free', status: 'none', offlineGraceDays: 999 }).offlineGraceDays).toBe(60);
    expect(entitlementFromApi({ plan: 'free', status: 'none' }).offlineGraceDays).toBe(7);
  });

  it('bilinmeyen durumu none, bilinmeyen mağazayı null yapar', () => {
    const result = entitlementFromApi({ plan: 'premium', status: 'weird', store: 'web' });
    expect(result.status).toBe('none');
    expect(result.store).toBeNull();
  });
});

describe('çevrimdışı yetki değerlendirmesi', () => {
  it('ücretsiz planda ücretli erişim vermez', () => {
    const result = evaluateEntitlement(FREE_ENTITLEMENT, NOW);
    expect(result.state).toBe('free');
    expect(result.paid).toBe(false);
  });

  it('yeni doğrulanmış aboneliği etkin sayar', () => {
    const result = evaluateEntitlement(
      record({
        plan: 'premium',
        status: 'active',
        verifiedAt: daysAgo(1),
        expiresAt: daysAhead(300),
      }),
      NOW,
    );
    expect(result.state).toBe('verified');
    expect(result.paid).toBe(true);
    expect(result.cacheAgeDays).toBe(1);
    expect(result.graceDaysLeft).toBe(6);
  });

  it('tolerans dolduğunda ücretli erişimi kapatır', () => {
    const result = evaluateEntitlement(
      record({
        plan: 'premium_plus',
        status: 'active',
        verifiedAt: daysAgo(8),
        expiresAt: daysAhead(300),
      }),
      NOW,
    );
    expect(result.state).toBe('expired');
    expect(result.paid).toBe(false);
    expect(result.graceDaysLeft).toBe(0);
  });

  it('tam sınırda (7 gün) erişimi kapatır', () => {
    const result = evaluateEntitlement(
      record({ plan: 'premium', status: 'active', verifiedAt: daysAgo(7) }),
      NOW,
    );
    expect(result.paid).toBe(false);
    expect(result.state).toBe('expired');
  });

  it('bitiş tarihi geçmiş ama önbellek geçerliyse toleransa düşer', () => {
    const result = evaluateEntitlement(
      record({
        plan: 'premium',
        status: 'active',
        verifiedAt: daysAgo(2),
        expiresAt: daysAgo(1),
      }),
      NOW,
    );
    expect(result.state).toBe('offline_grace');
    expect(result.paid).toBe(true);
    expect(result.graceDaysLeft).toBe(5);
  });

  it('iade edilmiş abonelikte erişim vermez', () => {
    const result = evaluateEntitlement(
      record({ plan: 'premium', status: 'refunded', verifiedAt: daysAgo(1) }),
      NOW,
    );
    expect(result.state).toBe('refunded');
    expect(result.paid).toBe(false);
  });

  it('süresi dolmuş durumda erişim vermez', () => {
    const result = evaluateEntitlement(
      record({ plan: 'premium', status: 'expired', verifiedAt: daysAgo(1) }),
      NOW,
    );
    expect(result.state).toBe('expired');
    expect(result.paid).toBe(false);
  });

  it('doğrulama tarihi olmayan ücretli kaydı kabul etmez', () => {
    const result = evaluateEntitlement(
      record({ plan: 'premium', status: 'active', verifiedAt: null }),
      NOW,
    );
    expect(result.state).toBe('expired');
    expect(result.paid).toBe(false);
    expect(result.cacheAgeDays).toBeNull();
  });

  it('ek süre (grace) durumunu etkin sayar', () => {
    const result = evaluateEntitlement(
      record({
        plan: 'premium',
        status: 'grace',
        verifiedAt: daysAgo(1),
        expiresAt: daysAhead(3),
      }),
      NOW,
    );
    expect(result.state).toBe('verified');
    expect(result.paid).toBe(true);
  });
});

describe('kullanıcı bildirimleri', () => {
  it('tolerans ve süre dolması için açıklama üretir', () => {
    const grace = evaluateEntitlement(
      record({ plan: 'premium', status: 'active', verifiedAt: daysAgo(2), expiresAt: daysAgo(1) }),
      NOW,
    );
    expect(entitlementNotice(grace)).toContain('5 gün');

    const expired = evaluateEntitlement(
      record({ plan: 'premium', status: 'active', verifiedAt: daysAgo(30) }),
      NOW,
    );
    expect(entitlementNotice(expired)).toContain('Çevrimdışı doğrulama süresi doldu');
  });

  it('sağlıklı durumda uyarı üretmez', () => {
    const healthy = evaluateEntitlement(
      record({ plan: 'premium', status: 'active', verifiedAt: daysAgo(1), expiresAt: daysAhead(30) }),
      NOW,
    );
    expect(entitlementNotice(healthy)).toBeNull();
  });

  it('durum etiketlerini Türkçe döner', () => {
    const states = [
      record({ plan: 'free' }),
      record({ plan: 'premium', status: 'active', verifiedAt: daysAgo(1), expiresAt: daysAhead(30) }),
      record({ plan: 'premium', status: 'active', verifiedAt: daysAgo(2), expiresAt: daysAgo(1) }),
      record({ plan: 'premium', status: 'refunded', verifiedAt: daysAgo(1) }),
    ].map((item) => entitlementStateLabel(evaluateEntitlement(item, NOW)));
    expect(states).toEqual([
      'Ücretsiz',
      'Doğrulandı',
      'Çevrimdışı tolerans',
      'İade edildi',
    ]);
  });
});
