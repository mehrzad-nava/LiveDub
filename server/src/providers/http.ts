import { AppError, providerError } from '../../../shared/errors.js';
export async function providerJson<T>(url: string, init: RequestInit, fetcher: typeof fetch = fetch): Promise<T> {
  const response = await fetcher(url, init);
  if (!response.ok) { const body = await response.text(); throw providerError(response.status, body.slice(0, 2000), response.headers.get('retry-after')); }
  try { return await response.json() as T; } catch { throw new AppError('PROTOCOL'); }
}
