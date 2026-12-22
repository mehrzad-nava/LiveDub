import { AppError } from './errors.js';
export function retryDelay(attempt: number, random = Math.random, retryAfterMs = 0): number { return Math.max(Math.min(8000, 700 * 2 ** (attempt - 1)) * (0.8 + 0.4 * random()), retryAfterMs); }
export function abortableDelay(ms: number, signal: AbortSignal): Promise<void> { return new Promise((resolve, reject) => { if (signal.aborted) { reject(new AppError('ABORTED')); return; } const abort = () => { clearTimeout(timer); reject(new AppError('ABORTED')); }; const timer = setTimeout(() => { signal.removeEventListener('abort', abort); resolve(); }, ms); signal.addEventListener('abort', abort, { once: true }); }); }
export class Generation { private value = 0; next() { return ++this.value; } current(id: number) { return this.value === id; } }
