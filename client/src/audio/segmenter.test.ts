import { expect, it } from 'vitest';
import { Segmenter } from './segmenter';
const frame=(rms:number,i:number)=>({pcm:new ArrayBuffer(3200),rms,capturedAt:i*100});
it('ignores silence, keeps only bounded preroll, and flushes energetic phrases at silence',()=>{const s=new Segmenter();for(let i=0;i<500;i++)expect(s.push(frame(0,i))).toBeNull();let result;for(let i=500;i<520;i++)result=s.push(frame(.1,i));for(let i=520;i<527;i++)result=s.push(frame(0,i))||result;expect(result?.pcm.byteLength).toBeLessThanOrEqual(30*3200);expect(result?.capturedAt).toBe(49800);});
it('cuts continuous speech at six seconds and discards partial speech on reset',()=>{const s=new Segmenter();let output;for(let i=0;i<60;i++)output=s.push(frame(.1,i));expect(output?.pcm.byteLength).toBe(192000);s.push(frame(.1,61));s.reset();for(let i=0;i<60;i++)expect(s.push(frame(0,i))).toBeNull();});
