import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Language, ProviderInfo } from '../../../shared/types.js';
export const GEMINI_MODEL = 'gemini-3.5-live-translate-preview';
export interface Config { apiPort: number; webPort: number; cap: number; geminiKey: string; groqKey: string; geminiFree: boolean; groqFree: boolean; translationModel: string; python: string; models: Partial<Record<Language, string>>; invalid: boolean; }
const number = (v: string | undefined, fallback: number, min: number, max: number) => v === undefined || v === '' ? fallback : Number.isInteger(Number(v)) && Number(v) >= min && Number(v) <= max ? Number(v) : NaN;
const key = (v = '') => /^(your|paste|replace|example)/i.test(v.trim()) ? '' : v.trim();
export function readConfig(env: Record<string, string | undefined> = process.env): Config {
  const apiPort = number(env.API_PORT, 8787, 1024, 65535); const webPort = number(env.WEB_PORT, 5173, 1024, 65535); const cap = number(env.SESSION_CAP_MINUTES, 10, 1, 30);
  const model = env.GROQ_TRANSLATION_MODEL || 'openai/gpt-oss-20b';
  const invalid = !Number.isFinite(apiPort + webPort + cap) || apiPort === webPort || !/^[a-zA-Z0-9/_.-]{1,120}$/.test(model) || [env.GEMINI_FREE_TIER_CONFIRMED, env.GROQ_FREE_TIER_CONFIRMED].some(v => v !== undefined && v !== '' && v !== 'true' && v !== 'false');
  return { apiPort: Number.isFinite(apiPort) ? apiPort : 8787, webPort: Number.isFinite(webPort) ? webPort : 5173, cap: Number.isFinite(cap) ? cap : 10, geminiKey: key(env.GEMINI_API_KEY), groqKey: key(env.GROQ_API_KEY), geminiFree: env.GEMINI_FREE_TIER_CONFIRMED === 'true', groqFree: env.GROQ_FREE_TIER_CONFIRMED === 'true', translationModel: model, python: env.PIPER_PYTHON ? resolve(env.PIPER_PYTHON) : '', models: { ...(env.PIPER_FA_MODEL ? { fa: resolve(env.PIPER_FA_MODEL) } : {}), ...(env.PIPER_EN_MODEL ? { en: resolve(env.PIPER_EN_MODEL) } : {}) }, invalid };
}
export function providers(c: Config): ProviderInfo[] {
  const base = (id: ProviderInfo['id'], present: boolean, free: boolean): ProviderInfo => ({ id, reason: c.invalid ? 'invalidConfig' : !present ? 'missingKey' : !free ? 'confirmFree' : 'ready', configured: !c.invalid && present && free, languages: ['fa', 'en'], mode: id === 'gemini' ? 'live' : 'chunked' });
  const piper = base('groq-piper', !!c.groqKey, c.groqFree);
  piper.languages = (['fa', 'en'] as const).filter(lang => { const path = c.models[lang]; if (!path || !existsSync(path)) return false; try { const meta = JSON.parse(readFileSync(`${path}.json`, 'utf8')) as { language?: { code?: string }; audio?: { sample_rate?: number } }; return meta.language?.code?.split('_')[0] === lang && !!meta.audio?.sample_rate; } catch { return false; } });
  if (piper.configured && (!c.python || !existsSync(c.python) || !piper.languages.length)) { piper.configured = false; piper.reason = 'piperMissing'; }
  return [base('gemini', !!c.geminiKey, c.geminiFree), base('groq-browser', !!c.groqKey, c.groqFree), piper];
}
