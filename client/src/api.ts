import { handleMockApi } from './mockBackend';

export const IS_STATIC_DEMO = import.meta.env.VITE_STATIC_DEMO === 'true';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export function buildQrScanUrl(baseUrl: string, qrCode: string): string {
  const cleanBase = (baseUrl || window.location.origin).replace(/\/+$/, '');
  const encoded = encodeURIComponent(qrCode);
  if (cleanBase.endsWith('/#')) {
    return `${cleanBase}/scan/${encoded}`;
  }
  if (IS_STATIC_DEMO) {
    return `${cleanBase}/#/scan/${encoded}`;
  }
  return `${cleanBase}/scan/${encoded}`;
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  if (IS_STATIC_DEMO) {
    try {
      return await handleMockApi<T>(path, options);
    } catch (err) {
      const e = err as Error & { status?: number };
      throw new ApiError(e.message || 'Request failed', e.status || 500);
    }
  }

  const isFormData = options.body instanceof FormData;
  const headers: Record<string, string> = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(options.headers as Record<string, string> | undefined),
  };

  const response = await fetch(path, {
    ...options,
    headers,
    credentials: 'include',
  });

  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await response.json() : null;

  if (!response.ok) {
    const message = data?.error || `Request failed (${response.status})`;
    throw new ApiError(message, response.status);
  }

  return data as T;
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount || 0);
}

export function formatTimestamp(ts: string | null | undefined): string {
  if (!ts) return '—';
  const normalized = ts.includes('T') ? ts : `${ts.replace(' ', 'T')}Z`;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return ts;
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatDateOnly(ts: string | null | undefined): string {
  if (!ts) return '—';
  const d = new Date(ts.length === 10 ? `${ts}T12:00:00` : ts);
  if (Number.isNaN(d.getTime())) return ts;
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}
