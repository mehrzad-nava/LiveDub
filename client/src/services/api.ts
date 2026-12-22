import { AppError, parseSafeError } from '../../../shared/errors';
import type { Capabilities } from '../../../shared/types';
export async function api<T>(path: string, body?: unknown, signal?: AbortSignal, csrf?: string, timeoutMs = 25000): Promise<T> {
  const timeout = AbortSignal.timeout(timeoutMs);
  try {
    const response = await fetch(`/api/${path}`, { method: body === undefined ? 'GET' : 'POST', headers: body === undefined ? {} : { 'content-type': 'application/json', 'x-livedub-csrf': csrf || '' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: signal ? AbortSignal.any([signal, timeout]) : timeout, credentials: 'same-origin', cache: 'no-store' });
    const data: unknown = await response.json(); if (!response.ok) throw parseSafeError((data as { error?: unknown }).error); return data as T;
  } catch (e) { if (signal?.aborted) throw new AppError('ABORTED', false, 'info'); if (timeout.aborted) throw new AppError('TIMEOUT', true); if (e instanceof AppError) throw e; throw new AppError('BACKEND', true); }
}
export const getCapabilities = (signal?: AbortSignal) => api<Capabilities>('capabilities', undefined, signal);
