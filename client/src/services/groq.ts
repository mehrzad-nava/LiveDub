import { AppError, asError } from '../../../shared/errors';
import type { AudioFrame } from '../../../shared/types';
import { fromBase64, toBase64 } from '../audio/pcm';
import { Segmenter } from '../audio/segmenter';
import { getVoice, speak } from '../audio/voices';
import { api } from './api';
import type { Engine, EngineOptions } from './engine';
export class GroqEngine implements Engine {
  private segmenter = new Segmenter();
  private signal?: AbortSignal;
  private pending?: { pcm: ArrayBuffer; capturedAt: number };
  private busy = false;
  private stopped = false;
  private lastRequest = -Infinity;
  private speaking = false;
  private speechController?: AbortController;
  private speechPending?: { text: string; time: number };
  private abort = new AbortController();
  constructor(private options: EngineOptions, private tts: 'browser' | 'piper') {}
  async connect(signal: AbortSignal) { this.signal = AbortSignal.any([signal, this.abort.signal]); if (this.tts === 'browser' && !getVoice(this.options.target)) throw new AppError('VOICE_MISSING'); }
  setVolume(volume: number) { this.options.volume = volume; if (volume === 0) { this.speechController?.abort(); this.speechPending = undefined; } }
  sendAudio(frame: AudioFrame) { if (this.stopped) return; const segment = this.segmenter.push(frame); if (!segment) return; if (this.pending) this.options.events.drop(); this.pending = segment; if (!this.busy) void this.drain(); }
  private async drain() {
    const segment = this.pending; this.pending = undefined; if (!segment || !this.signal || this.stopped) return;
    const events = this.options.events;
    if (performance.now() - segment.capturedAt > 10000 || performance.now() - this.lastRequest < 3500) { events.drop(); return; }
    this.busy = true; this.lastRequest = performance.now(); events.activity(true); events.request(); events.sentAudio(segment.pcm.byteLength / 32);
    try {
      const response = await api<{ input: string; output: string; audio?: string }>('fallback/segment', { target: this.options.target, pcm: toBase64(segment.pcm), tts: this.tts }, this.signal, this.options.csrf);
      if (this.stopped || this.signal.aborted) return;
      if (performance.now() - segment.capturedAt > 15000) { events.drop(); return; }
      if (typeof response.input !== 'string' || typeof response.output !== 'string') throw new AppError('PROTOCOL');
      events.text(response.input, response.output);
      if (response.output) { if (this.tts === 'piper') { if (!response.audio) throw new AppError('PIPER'); events.audio(fromBase64(response.audio), 0, true); } else if (this.options.volume > 0) { if (this.speechPending) events.drop(); this.speechPending = { text: response.output, time: performance.now() }; if (!this.speaking) void this.drainSpeech(); } }
    } catch (e) { if (!this.stopped && !this.signal.aborted) events.error(asError(e)); }
    finally { this.busy = false; if (!this.stopped) { events.activity(false); if (this.pending) void this.drain(); } }
  }
  private async drainSpeech() { const item = this.speechPending; this.speechPending = undefined; if (!item || this.stopped || !this.signal) return; if (performance.now() - item.time > 10000) { this.options.events.drop(); return; } this.speaking = true; const controller = new AbortController(); this.speechController = controller; try { await speak(item.text, this.options.target, this.options.volume, AbortSignal.any([this.signal, controller.signal]), this.options.events.speechStart); } catch (e) { if (!this.stopped && !this.signal.aborted && !controller.signal.aborted) this.options.events.error(asError(e)); } finally { this.speaking = false; this.speechController = undefined; if (this.speechPending && !this.stopped) void this.drainSpeech(); } }
  stop() { this.stopped = true; this.abort.abort(); this.pending = undefined; this.speechPending = undefined; this.segmenter.reset(); }
}
