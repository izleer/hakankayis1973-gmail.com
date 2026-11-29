import { getMeta, setMeta } from '../db/repo';
import type {
  ApiSession,
  BillingProduct,
  BillingStatus,
  EntitlementStore,
} from '../types';

/**
 * Fastify API istemcisi.
 *
 * Mobil uygulama yerel önceliklidir: bu istemci yalnızca hesap, abonelik
 * doğrulama ve mağaza işlemleri için kullanılır. Arşiv verisi sunucuya
 * gönderilmez. Sunucuya ulaşılamazsa çağıran taraf önbellekteki yetkiyle
 * çalışmaya devam eder.
 */

export const DEFAULT_API_URL = 'https://izleer-api.onrender.com';
const SESSION_META_KEY = 'api.session';
const REQUEST_TIMEOUT_MS = 15_000;

export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.code = code;
  }
}

/** `EXPO_PUBLIC_API_URL` verilmişse onu, yoksa üretim adresini kullanır. */
export function apiBaseUrl(): string {
  const configured = process.env.EXPO_PUBLIC_API_URL?.trim();
  const base = configured && configured.length > 0 ? configured : DEFAULT_API_URL;
  return base.replace(/\/+$/, '');
}

type RequestOptions = {
  method?: 'GET' | 'POST';
  body?: unknown;
  token?: string | null;
};

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl()}${path}`, {
      method: options.method ?? 'GET',
      headers: {
        accept: 'application/json',
        ...(options.body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });
  } catch {
    throw new ApiRequestError(
      0,
      'NETWORK_ERROR',
      'Sunucuya ulaşılamadı. İnternet bağlantınızı kontrol edin.',
    );
  } finally {
    clearTimeout(timer);
  }

  const text = await response.text();
  let payload: unknown = null;
  if (text.length > 0) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const error = (payload as { error?: { code?: string; message?: string } } | null)?.error;
    throw new ApiRequestError(
      response.status,
      error?.code ?? 'API_ERROR',
      error?.message ?? 'İşlem tamamlanamadı.',
    );
  }

  return (payload as { data: T } | null)?.data as T;
}

// ---------------------------------------------------------------------------
// Oturum
// ---------------------------------------------------------------------------

export async function getStoredSession(): Promise<ApiSession | null> {
  const raw = await getMeta(SESSION_META_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ApiSession>;
    if (!parsed.token || !parsed.user?.id) return null;
    if (parsed.expiresAt && Date.parse(parsed.expiresAt) <= Date.now()) return null;
    return parsed as ApiSession;
  } catch {
    return null;
  }
}

export async function storeSession(session: ApiSession): Promise<void> {
  await setMeta(SESSION_META_KEY, JSON.stringify(session));
}

export async function clearStoredSession(): Promise<void> {
  await setMeta(SESSION_META_KEY, '');
}

export async function login(identifier: string, password: string): Promise<ApiSession> {
  return request<ApiSession>('/v1/auth/login', {
    method: 'POST',
    body: { identifier: identifier.trim(), password },
  });
}

export async function register(input: {
  email: string;
  username: string;
  displayName: string;
  password: string;
}): Promise<ApiSession> {
  return request<ApiSession>('/v1/auth/register', {
    method: 'POST',
    body: {
      email: input.email.trim(),
      username: input.username.trim(),
      displayName: input.displayName.trim(),
      password: input.password,
    },
  });
}

/** Oturumu sunucuda iptal eder; yerel kayıt çağıran tarafta silinir. */
export async function logout(token: string): Promise<void> {
  try {
    await request<{ ok: boolean }>('/v1/auth/logout', { method: 'POST', token });
  } catch {
    // Sunucuya ulaşılamasa da yerel oturum kapatılır.
  }
}

export async function fetchSessionUser(token: string): Promise<ApiSession['user']> {
  const data = await request<{ user: ApiSession['user'] }>('/v1/auth/session', { token });
  return data.user;
}

// ---------------------------------------------------------------------------
// Abonelik
// ---------------------------------------------------------------------------

export async function fetchBillingStatus(token: string): Promise<BillingStatus> {
  return request<BillingStatus>('/v1/billing/status', { token });
}

export async function fetchBillingProducts(): Promise<{
  products: BillingProduct[];
  stores: Record<EntitlementStore, boolean>;
  offlineGraceDays: number;
}> {
  return request('/v1/billing/products');
}

export async function verifyGooglePurchase(
  token: string,
  input: { productId: string; purchaseToken: string },
): Promise<{ entitlement: BillingStatus }> {
  return request('/v1/billing/google/verify', { method: 'POST', token, body: input });
}

export async function verifyApplePurchase(
  token: string,
  input: { productId: string; transactionId: string },
): Promise<{ entitlement: BillingStatus }> {
  return request('/v1/billing/apple/verify', { method: 'POST', token, body: input });
}

export async function restorePurchases(
  token: string,
  input: {
    store: EntitlementStore;
    purchases: Array<{ productId: string; purchaseToken?: string; transactionId?: string }>;
  },
): Promise<{
  entitlement: BillingStatus;
  restored: string[];
  failed: Array<{ productId: string; message: string }>;
}> {
  return request('/v1/billing/restore', { method: 'POST', token, body: input });
}
