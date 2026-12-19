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

export const ALLOWED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export function resolveImageUrl(src: string | null | undefined): string {
  const trimmed = String(src || '').trim();
  if (!trimmed) return '';
  if (
    trimmed.startsWith('http:') ||
    trimmed.startsWith('https:') ||
    trimmed.startsWith('data:') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('/')
  ) {
    return trimmed;
  }
  const base = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');
  return `${base}/${trimmed.replace(/^\/+/, '')}`;
}

export function validateImageFile(file: File): string | null {
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    return 'Please select a PNG, JPEG, WebP, or GIF image file.';
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return 'Image file must be 5 MB or smaller.';
  }
  return null;
}

export function compressImageFileToDataUrl(
  file: File,
  maxDim = 640,
  quality = 0.82
): Promise<string> {
  const err = validateImageFile(file);
  if (err) return Promise.reject(new ApiError(err, 400));

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new ApiError('Failed to read image file.', 400));
    reader.onload = () => {
      const rawDataUrl = typeof reader.result === 'string' ? reader.result : '';
      const img = new Image();
      img.onerror = () => {
        if (rawDataUrl) resolve(rawDataUrl);
        else reject(new ApiError('Invalid image file.', 400));
      };
      img.onload = () => {
        try {
          const ratio = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
          const w = Math.max(1, Math.round(img.width * ratio));
          const h = Math.max(1, Math.round(img.height * ratio));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(rawDataUrl);
            return;
          }
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', quality));
        } catch {
          resolve(rawDataUrl);
        }
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });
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
