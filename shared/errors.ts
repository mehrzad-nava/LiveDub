import { errorCodes, type ErrorCode, type SafeError } from './types.js';
export class AppError extends Error implements SafeError {
  constructor(public code: ErrorCode, public retryable = false, public severity: SafeError['severity'] = 'error', public status?: number, public retryAfterMs?: number) { super(code); this.name = 'AppError'; }
}
export function asError(value: unknown): AppError {
  if (value instanceof AppError) return value;
  if (value instanceof DOMException && value.name === 'AbortError') return new AppError('ABORTED', false, 'info');
  if (value instanceof TypeError) return new AppError('OFFLINE', true);
  return new AppError('TRANSIENT', true);
}
export function safeError(value: unknown): SafeError { const e = asError(value); return { code: e.code, retryable: e.retryable, severity: e.severity, ...(e.status ? { status: e.status } : {}), ...(e.retryAfterMs ? { retryAfterMs: e.retryAfterMs } : {}) }; }
export function providerError(status: number, message = '', retryAfter?: string | null): AppError {
  const text = message.toLowerCase();
  const delay = retryAfter ? Number(retryAfter) * 1000 || Math.max(0, Date.parse(retryAfter) - Date.now()) : undefined;
  if (status === 429 || /quota|resource.exhausted/.test(text)) return new AppError('QUOTA', false, 'warning', status, delay);
  if (/region|location|country/.test(text)) return new AppError('REGION', false, 'error', status);
  if (status === 404 || /model.*(not found|not supported|unavailable)/.test(text)) return new AppError('MODEL', false, 'error', status);
  if (status === 401 || status === 403 || /api.key|permission.denied|unauthenticated|token.*expired/.test(text)) return new AppError('AUTH', false, 'error', status);
  if (status >= 500) return new AppError('TRANSIENT', true, 'error', status, delay);
  return new AppError('PROTOCOL', false, 'error', status);
}
export function parseSafeError(value: unknown): AppError {
  if (typeof value !== 'object' || value === null) return new AppError('PROTOCOL');
  const e = value as Record<string, unknown>;
  if (!errorCodes.includes(e.code as ErrorCode)) return new AppError('PROTOCOL');
  return new AppError(e.code as ErrorCode, e.retryable === true, e.severity === 'warning' || e.severity === 'info' ? e.severity : 'error', typeof e.status === 'number' ? e.status : undefined, typeof e.retryAfterMs === 'number' ? e.retryAfterMs : undefined);
}
