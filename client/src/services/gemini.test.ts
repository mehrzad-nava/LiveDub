import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { GeminiEngine } from './gemini';
import { api } from './api';
import type { EngineEvents } from './engine';
vi.mock('./api',()=>({api:vi.fn(async()=>({token:'auth_tokens/ephemeral',target:'fa',model:'gemini-3.5-live-translate-preview'}))}));
class Socket {
 static OPEN=1; static instances:Socket[]=[];
 readyState=1; bufferedAmount=0; binaryType=''; messages:string[]=[];
 onopen:(()=>void)|null=null; onmessage:((e:{data:string})=>void)|null=null; onerror:(()=>void)|null=null; onclose:((e:{code:number;reason:string})=>void)|null=null;
 constructor(public url:string|URL){Socket.instances.push(this);}
 send(value:string){this.messages.push(value);}
 close=vi.fn(()=>{this.readyState=3;});
 receive(value:unknown){this.onmessage?.({data:JSON.stringify(value)});}
}
const events=():EngineEvents=>({audio:vi.fn(),text:vi.fn(),error:vi.fn(),activity:vi.fn(),request:vi.fn(),sentAudio:vi.fn(),drop:vi.fn(),speechStart:vi.fn()});
async function fixture(){const e=events();const engine=new GeminiEngine({target:'fa',csrf:'csrf',minutes:10,volume:.8,events:e});const controller=new AbortController();const connection=engine.connect(controller.signal);await Promise.resolve();await Promise.resolve();const socket=Socket.instances.at(-1)!;socket.onopen?.();return {e,engine,controller,connection,socket};}
beforeEach(()=>{Socket.instances=[];vi.stubGlobal('WebSocket',Socket);});
afterEach(()=>vi.unstubAllGlobals());
describe('Gemini transport (MOCK)',()=>{
 it('uses an ephemeral v1beta constrained connection and waits for actual setup acknowledgement',async()=>{const f=await fixture();expect(String(f.socket.url)).toContain('v1beta.GenerativeService.BidiGenerateContentConstrained');expect(String(f.socket.url)).toContain('access_token=auth_tokens');expect(String(f.socket.url)).not.toContain('?key=');let connected=false;void f.connection.then(()=>connected=true);await Promise.resolve();expect(connected).toBe(false);const setup=JSON.parse(f.socket.messages[0]);expect(setup.setup.generationConfig.translationConfig.targetLanguageCode).toBe('fa');f.socket.receive({setupComplete:{}});await f.connection;expect(connected).toBe(true);f.engine.stop();});
 it('receives only real PCM provider output and bounds websocket send backlog',async()=>{const f=await fixture();f.socket.receive({setupComplete:{}});await f.connection;f.socket.receive({serverContent:{modelTurn:{parts:[{inlineData:{mimeType:'audio/pcm;rate=24000',data:'AAA='}}]},outputTranscription:{text:'سلام'}}});expect(f.e.audio).toHaveBeenCalledWith(expect.any(ArrayBuffer),24000);expect(f.e.text).toHaveBeenCalledWith('','سلام');f.socket.bufferedAmount=65537;f.engine.sendAudio({pcm:new ArrayBuffer(3200),rms:.1,capturedAt:performance.now()});expect(f.e.error).toHaveBeenCalledWith(expect.objectContaining({code:'BACKLOG'}));expect(f.socket.close).toHaveBeenCalled();f.engine.stop();});
 it('rejects an unexpected format and reports model/quota errors without indefinite retry',async()=>{const f=await fixture();f.socket.receive({error:{code:429,message:'quota reached'}});await expect(f.connection).rejects.toMatchObject({code:'QUOTA',retryable:false});expect(f.socket.close).toHaveBeenCalled();f.engine.stop();});
 it('Stop cancels a pending connection and its timeout immediately',async()=>{vi.useFakeTimers();const f=await fixture();f.engine.stop();await expect(f.connection).rejects.toMatchObject({code:'ABORTED'});expect(f.socket.close).toHaveBeenCalled();expect(vi.getTimerCount()).toBe(0);vi.useRealTimers();expect(api).toHaveBeenCalled();});
});
