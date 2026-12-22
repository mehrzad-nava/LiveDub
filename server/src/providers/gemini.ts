import { AppError } from '../../../shared/errors.js';
import type { Language } from '../../../shared/types.js';
import { GEMINI_MODEL, type Config } from '../config/env.js';
import { providerJson } from './http.js';
export function tokenPayload(target: Language, cap: number, now = Date.now()) {
  return { uses: 1, expireTime: new Date(now + Math.min(30, cap + 1) * 60000).toISOString(), newSessionExpireTime: new Date(now + 60000).toISOString(), liveConnectConstraints: { model: `models/${GEMINI_MODEL}`, config: { responseModalities: ['AUDIO'], inputAudioTranscription: {}, outputAudioTranscription: {}, translationConfig: { targetLanguageCode: target, echoTargetLanguage: false } } } };
}
export async function mintToken(c: Config, target: Language, cap: number, signal: AbortSignal, fetcher: typeof fetch = fetch) {
  const token = await providerJson<{ name?: string }>('https://generativelanguage.googleapis.com/v1beta/auth_tokens', { method: 'POST', headers: { 'x-goog-api-key': c.geminiKey, 'content-type': 'application/json' }, body: JSON.stringify(tokenPayload(target, cap)), signal }, fetcher);
  if (!token.name?.startsWith('auth_tokens/')) throw new AppError('PROTOCOL');
  return { token: token.name, model: GEMINI_MODEL, target, apiVersion: 'v1beta' as const };
}
