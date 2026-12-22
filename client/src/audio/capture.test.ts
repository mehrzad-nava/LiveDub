import { describe, expect, it, vi } from 'vitest';
import { validateStream } from './capture';
function stream(surface='browser', audio=true, self=false) {const stop=vi.fn();return {value:{getVideoTracks:()=>[{stop,getSettings:()=>({displaySurface:surface}),getCaptureHandle:()=>({handle:self?'livedub-local':'other'})}],getAudioTracks:()=>audio?[{readyState:'live',stop}]:[],getTracks:()=>[{stop},{stop}]} as unknown as MediaStream,stop};}
describe('tab capture validation (MOCK)',()=>{
 it('accepts a real audio-track shape for a browser tab',()=>{const s=stream();expect(()=>validateStream(s.value)).not.toThrow();expect(s.stop).not.toHaveBeenCalled();});
 it.each([['window',true,false,'WRONG_SOURCE'],['monitor',true,false,'WRONG_SOURCE'],['browser',false,false,'NO_AUDIO'],['browser',true,true,'SELF_CAPTURE']] as const)('cleans up unsupported capture %s', (surface,audio,self,code)=>{const s=stream(surface,audio,self);expect(()=>validateStream(s.value)).toThrow(code);expect(s.stop).toHaveBeenCalledTimes(2);});
});
