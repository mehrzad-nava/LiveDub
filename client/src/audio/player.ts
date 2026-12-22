import { AppError } from '../../../shared/errors';
import { pcmToFloat, rms } from './pcm';
export class AudioPlayer {
  private context?: AudioContext;
  private gain?: GainNode;
  private analyser?: AnalyserNode;
  private sources = new Set<AudioBufferSourceNode>();
  private until = 0;
  private revision = 0;
  private volume = 0.8;
  dropped = 0;
  async unlock(): Promise<void> {
    if (!this.context || this.context.state === 'closed') { this.context = new AudioContext({ latencyHint: 'interactive' }); this.gain = this.context.createGain(); this.gain.gain.value = this.volume; this.analyser = this.context.createAnalyser(); this.analyser.fftSize = 256; this.gain.connect(this.analyser); this.analyser.connect(this.context.destination); }
    const context = this.context; await context.resume(); if (context !== this.context) throw new AppError('ABORTED'); if (context.state !== 'running') throw new AppError('AUDIO_OUTPUT');
  }
  setVolume(volume: number) { this.volume = Math.max(0, Math.min(1, volume)); if (this.context && this.gain) this.gain.gain.setTargetAtTime(this.volume, this.context.currentTime, 0.01); }
  get suspended() { return this.context?.state === 'suspended'; }
  get depthMs() { return this.context ? Math.max(0, this.until - this.context.currentTime) * 1000 : 0; }
  get level() { if (!this.analyser) return 0; const samples = new Float32Array(256); this.analyser.getFloatTimeDomainData(samples); return rms(samples); }
  playPcm(buffer: ArrayBuffer, rate = 24000): number { const samples = pcmToFloat(buffer); const context = this.context; if (!context || context.state !== 'running' || ![16000,22050,24000,44100,48000].includes(rate)) throw new AppError('AUDIO_OUTPUT'); const audio = context.createBuffer(1, samples.length, rate); audio.copyToChannel(samples, 0); return this.schedule(audio); }
  async playEncoded(buffer: ArrayBuffer): Promise<number> { const context = this.context; const revision = this.revision; if (!context) throw new AppError('AUDIO_OUTPUT'); try { const audio = await context.decodeAudioData(buffer); if (context !== this.context || revision !== this.revision) throw new AppError('ABORTED'); return this.schedule(audio); } catch (e) { if (e instanceof AppError) throw e; throw new AppError('PCM'); } }
  private schedule(audio: AudioBuffer): number {
    const context = this.context!; if (audio.duration > 12) throw new AppError('BACKLOG', false, 'warning');
    if (this.depthMs > 3000 || this.sources.size >= 64) { this.flush(); this.dropped++; }
    const start = Math.max(context.currentTime + 0.03, this.until); const source = context.createBufferSource(); source.buffer = audio; source.connect(this.gain!); this.sources.add(source); source.onended = () => { this.sources.delete(source); source.disconnect(); }; source.start(start); this.until = start + audio.duration;
    return performance.now() + (start - context.currentTime) * 1000;
  }
  async testTone(): Promise<void> { await this.unlock(); const context = this.context!; const osc = context.createOscillator(); const gain = context.createGain(); osc.frequency.value = 660; gain.gain.setValueAtTime(0, context.currentTime); gain.gain.linearRampToValueAtTime(0.12, context.currentTime + 0.03); gain.gain.linearRampToValueAtTime(0, context.currentTime + 0.3); osc.connect(gain); gain.connect(this.gain!); osc.start(); osc.stop(context.currentTime + 0.32); osc.onended = () => { osc.disconnect(); gain.disconnect(); }; }
  flush(): void { this.revision++; for (const source of this.sources) { source.onended = null; try { source.stop(); } catch { source.disconnect(); } source.disconnect(); } this.sources.clear(); this.until = this.context?.currentTime || 0; }
  stop(): void { this.flush(); const context = this.context; this.context = undefined; this.gain?.disconnect(); this.analyser?.disconnect(); if (context && context.state !== 'closed') void context.close().catch(() => {}); }
}
