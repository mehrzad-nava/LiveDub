import { describe, expect, it, vi } from 'vitest';
import { AppError, providerError, safeError } from './errors';
import { Generation, abortableDelay, retryDelay } from './retry';
import { canTransition } from '../client/src/features/dubbing/state';
import { dictionaries, errorText, stateText } from '../client/src/i18n/dictionary';
import { errorCodes } from './types';
describe('reliability and localization',()=>{
 it('rejects stale session generations and illegal state changes',()=>{const g=new Generation();const old=g.next();expect(g.current(old)).toBe(true);g.next();expect(g.current(old)).toBe(false);expect(canTransition('selecting','translating')).toBe(false);expect(canTransition('connecting','stopped')).toBe(true);});
 it('uses bounded exponential jitter and cancellable retry waits',async()=>{vi.useFakeTimers();expect(retryDelay(1,()=>.5)).toBe(700);expect(retryDelay(100,()=>.5)).toBe(8000);expect(retryDelay(1,()=>.5,5000)).toBe(5000);const c=new AbortController();const p=abortableDelay(700,c.signal);c.abort();await expect(p).rejects.toMatchObject({code:'ABORTED'});expect(vi.getTimerCount()).toBe(0);vi.useRealTimers();});
 it.each([[401,'AUTH',false],[403,'AUTH',false],[404,'MODEL',false],[429,'QUOTA',false],[500,'TRANSIENT',true]] as const)('maps HTTP %s without leaking messages',(status,code,retryable)=>{const e=providerError(status,'SECRET_KEY PCM_DATA',status===429?'12':undefined);expect(e.code).toBe(code);expect(e.retryable).toBe(retryable);expect(JSON.stringify(safeError(e))).not.toContain('SECRET');if(status===429)expect(e.retryAfterMs).toBe(12000);});
 it('maps regional denial and strips raw causes',()=>{expect(providerError(403,'unsupported country').code).toBe('REGION');expect(safeError(new AppError('AUTH'))).toEqual({code:'AUTH',retryable:false,severity:'error'});});
 it('provides complete bilingual dictionaries, status labels and actionable errors',()=>{expect(Object.keys(dictionaries.en).sort()).toEqual(Object.keys(dictionaries.fa).sort());expect(Object.keys(stateText.en)).toEqual(Object.keys(stateText.fa));for(const lang of ['fa','en'] as const){for(const text of Object.values(dictionaries[lang]))expect(text.trim().length).toBeGreaterThan(0);expect(Object.keys(errorText[lang]).sort()).toEqual([...errorCodes].sort());for(const text of Object.values(errorText[lang]))expect(text.every(s=>s.length>0)).toBe(true);}});
});
