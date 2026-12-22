import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { AudioPlayer } from './player';
class Node { connect=vi.fn();disconnect=vi.fn(); }
class Source extends Node {buffer:unknown;onended:(()=>void)|null=null;start=vi.fn();stop=vi.fn();}
class Context {
 static sources:Source[]=[]; static contexts:Context[]=[];
 currentTime=0;sampleRate=48000;state='running';destination={};
 decodeAudioData=vi.fn(async()=>({duration:.1}));
 constructor(){Context.contexts.push(this);}
 resume=vi.fn(async()=>{});close=vi.fn(async()=>{this.state='closed';});
 createGain(){return Object.assign(new Node(),{gain:{value:0,setTargetAtTime:vi.fn()}});}
 createAnalyser(){return Object.assign(new Node(),{fftSize:256,getFloatTimeDomainData:(data:Float32Array)=>data.fill(0)});}
 createBuffer(_channels:number,length:number,rate:number){return {duration:length/rate,copyToChannel:vi.fn()};}
 createBufferSource(){const s=new Source();Context.sources.push(s);return s;}
}
beforeEach(()=>{Context.sources=[];Context.contexts=[];vi.stubGlobal('AudioContext',Context);});
afterEach(()=>vi.unstubAllGlobals());
it('flushes scheduled sources at Stop instead of letting stale translated voice play',async()=>{const player=new AudioPlayer();await player.unlock();player.playPcm(new ArrayBuffer(4800),24000);player.playPcm(new ArrayBuffer(4800),24000);expect(player.depthMs).toBeGreaterThan(190);player.stop();expect(Context.sources.every(s=>s.stop.mock.calls.length===1)).toBe(true);expect(Context.contexts[0].close).toHaveBeenCalled();expect(player.depthMs).toBe(0);});
it('resets an excessive playback queue and records a drop',async()=>{const player=new AudioPlayer();await player.unlock();for(let i=0;i<35;i++)player.playPcm(new ArrayBuffer(4800),24000);expect(player.dropped).toBe(1);expect(player.depthMs).toBeLessThan(3000);player.stop();});
it('invalidates output still being decoded when a session is replaced',async()=>{const player=new AudioPlayer();await player.unlock();let resolve!:(v:{duration:number})=>void;Context.contexts[0].decodeAudioData=vi.fn(()=>new Promise(r=>resolve=r));const pending=player.playEncoded(new ArrayBuffer(16));player.flush();resolve({duration:.1});await expect(pending).rejects.toMatchObject({code:'ABORTED'});expect(Context.sources).toHaveLength(0);player.stop();});
