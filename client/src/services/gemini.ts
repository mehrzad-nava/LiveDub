import { AppError, providerError } from '../../../shared/errors';
import type { AudioFrame } from '../../../shared/types';
import { fromBase64, toBase64 } from '../audio/pcm';
import { api } from './api';
import type { Engine, EngineOptions } from './engine';
interface Message { setupComplete?: object; error?: { code?: number; message?: string }; goAway?: object; serverContent?: { interrupted?: boolean; turnComplete?: boolean; inputTranscription?: { text?: string }; outputTranscription?: { text?: string }; modelTurn?: { parts?: { inlineData?: { mimeType?: string; data?: string } }[] } }; }
export class GeminiEngine implements Engine {
  private socket?: WebSocket;
  private stopped = false;
  private ready = false;
  private rejectConnect?: (e: AppError) => void;
  private cancelConnect?: () => void;
  constructor(private options: EngineOptions) {}
  async connect(signal: AbortSignal): Promise<void> {
    const { target, csrf, minutes, events } = this.options; events.request();
    const result = await api<{ token: string; model: string; target: string }>('gemini/token', { target, minutes }, signal, csrf);
    if (signal.aborted || this.stopped) throw new AppError('ABORTED');
    if (!result.token?.startsWith('auth_tokens/') || result.target !== target) throw new AppError('PROTOCOL');
    const url = new URL('wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained'); url.searchParams.set('access_token', result.token);
    await new Promise<void>((resolve, reject) => {
      const socket = new WebSocket(url); this.socket = socket; socket.binaryType = 'arraybuffer';
      const timeout = setTimeout(() => fail(new AppError('TIMEOUT', true)), 15000);
      const abort = () => { this.stop(); };
      signal.addEventListener('abort', abort, { once: true });
      const settle = () => { clearTimeout(timeout); this.rejectConnect = undefined; };
      this.cancelConnect = () => { clearTimeout(timeout); signal.removeEventListener('abort', abort); };
      const fail = (error: AppError) => { settle(); reject(error); if (this.ready && !this.stopped) events.error(error); this.closeSocket(); };
      this.rejectConnect = reject;
      socket.onopen = () => { if (this.stopped) return; socket.send(JSON.stringify({ setup: { model: `models/${result.model}`, generationConfig: { responseModalities: ['AUDIO'], inputAudioTranscription: {}, outputAudioTranscription: {}, translationConfig: { targetLanguageCode: target, echoTargetLanguage: false } } } })); };
      socket.onmessage = (e: MessageEvent<string | ArrayBuffer>) => {
        if (this.stopped) return;
        try {
          const raw = typeof e.data === 'string' ? e.data : new TextDecoder().decode(e.data); if (raw.length > 1024 * 1024) throw new AppError('PROTOCOL');
          const message = JSON.parse(raw) as Message;
          if (!message || typeof message !== 'object') throw new AppError('PROTOCOL');
          if (message.error) throw providerError(message.error.code || 400, message.error.message);
          if (message.setupComplete) { this.ready = true; settle(); resolve(); }
          if (message.goAway) throw new AppError('TRANSIENT', true, 'warning');
          const content = message.serverContent;
          if (content) {
            events.text(content.inputTranscription?.text || '', content.outputTranscription?.text || '');
            if (content.modelTurn?.parts) for (const part of content.modelTurn.parts) { const inline = part.inlineData; if (inline?.data) { const match = inline.mimeType?.match(/^audio\/pcm(?:;rate=(\d+))?$/); if (!match) throw new AppError('PROTOCOL'); events.activity(true); events.audio(fromBase64(inline.data), Number(match[1] || 24000)); } }
            if (content.turnComplete) events.activity(false);
          }
        } catch (error) { fail(error instanceof AppError ? error : new AppError('PROTOCOL')); }
      };
      socket.onerror = () => fail(new AppError(navigator.onLine ? 'TRANSIENT' : 'OFFLINE', true));
      socket.onclose = e => { signal.removeEventListener('abort', abort); if (!this.stopped) fail(e.code === 1008 ? providerError(403, e.reason) : e.code === 1002 || e.code === 1003 ? new AppError('PROTOCOL') : new AppError('TRANSIENT', true)); };
    });
  }
  sendAudio(frame: AudioFrame): void {
    const socket = this.socket; if (!this.ready || this.stopped || socket?.readyState !== WebSocket.OPEN) return;
    if (performance.now() - frame.capturedAt > 500) { this.options.events.drop(); return; }
    if (socket.bufferedAmount > 64 * 1024) { this.options.events.drop(); this.options.events.error(new AppError('BACKLOG', true, 'warning')); this.closeSocket(); return; }
    try { socket.send(JSON.stringify({ realtimeInput: { audio: { data: toBase64(frame.pcm), mimeType: 'audio/pcm;rate=16000' } } })); this.options.events.sentAudio(frame.pcm.byteLength / 32); } catch { this.options.events.error(new AppError('TRANSIENT', true)); }
  }
  setVolume(_volume: number) {}
  private closeSocket() { this.cancelConnect?.(); this.cancelConnect = undefined; this.ready = false; const socket = this.socket; this.socket = undefined; if (socket) { socket.onmessage = null; socket.onerror = null; socket.onclose = null; socket.onopen = null; socket.close(); } }
  stop() { this.stopped = true; this.cancelConnect?.(); this.cancelConnect = undefined; this.rejectConnect?.(new AppError('ABORTED')); this.rejectConnect = undefined; this.closeSocket(); }
}
