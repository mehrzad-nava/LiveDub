import { AppError, asError, safeError } from '../../../../shared/errors';
import { abortableDelay, Generation, retryDelay } from '../../../../shared/retry';
import type { Capabilities, ErrorCode, Language, ProviderId, SessionMetrics, SessionSnapshot, SessionState } from '../../../../shared/types';
import { TabAudioCapture } from '../../audio/capture';
import { AudioPlayer } from '../../audio/player';
import type { Engine, EngineEvents } from '../../services/engine';
import { GeminiEngine } from '../../services/gemini';
import { GroqEngine } from '../../services/groq';
import { activeState, canTransition } from './state';
const metrics = (): SessionMetrics => ({ inputRms: 0, outputRms: 0, inputRate: null, channels: null, track: 'none', source: 'none', playbackDepthMs: 0, inputAgeMs: 0, elapsedMs: 0, firstScheduledAudioMs: null, sentAudioMs: 0, requests: 0, dropped: 0, retryAttempt: 0, silent: false, audioSuspended: false, background: false, termination: null });
export interface SessionDependencies { capture: () => TabAudioCapture; player: () => AudioPlayer; select: () => Promise<MediaStream>; engine: (id: ProviderId, options: ConstructorParameters<typeof GeminiEngine>[0]) => Engine; }
const dependencies: SessionDependencies = { capture: () => new TabAudioCapture(), player: () => new AudioPlayer(), select: () => TabAudioCapture.select(), engine: (id, options) => id === 'gemini' ? new GeminiEngine(options) : new GroqEngine(options, id === 'groq-piper' ? 'piper' : 'browser') };
export class DubbingSession {
  private snapshot: SessionSnapshot = { state: 'idle', error: null, warning: null, inputText: '', outputText: '', metrics: metrics() };
  private subscribers = new Set<(v: SessionSnapshot) => void>();
  private generation = new Generation();
  private capture?: TabAudioCapture;
  private selectedStream?: MediaStream;
  private player?: AudioPlayer;
  private engine?: Engine;
  private controller?: AbortController;
  private timer?: ReturnType<typeof setInterval>;
  private started = 0; private firstInput: number | null = null; private lastSignal = 0;
  private reconnecting = false; private attempts = 0; private volume = 0.8;
  constructor(private deps = dependencies) {}
  get current() { return this.snapshot; }
  subscribe(callback: (v: SessionSnapshot) => void) { this.subscribers.add(callback); callback(this.snapshot); return () => { this.subscribers.delete(callback); }; }
  private emit() { this.snapshot = { ...this.snapshot, metrics: { ...this.snapshot.metrics } }; for (const fn of this.subscribers) fn(this.snapshot); }
  private state(state: SessionState) { if (state === this.snapshot.state) return; if (canTransition(this.snapshot.state, state)) { this.snapshot.state = state; this.emit(); } }
  async start(id: ProviderId, target: Language, capabilities: Capabilities, minutes: number): Promise<void> {
    if (activeState(this.snapshot.state)) return;
    this.stop(); const generation = this.generation.next(); const controller = new AbortController(); this.controller = controller;
    this.snapshot = { state: 'idle', error: null, warning: null, inputText: '', outputText: '', metrics: metrics() }; this.started = performance.now(); this.lastSignal = this.started; this.firstInput = null; this.attempts = 0; this.reconnecting = false;
    this.capture = this.deps.capture(); this.player = this.deps.player(); this.player.setVolume(this.volume); this.state('selecting');
    const valid = () => this.generation.current(generation) && !controller.signal.aborted;
    let selected: Promise<MediaStream>; try { selected = this.deps.select(); } catch (e) { this.fail(asError(e)); return; }
    const unlocked = this.player.unlock(); void unlocked.catch(() => {});
    try {
      const stream = await selected; if (!valid()) { stream.getTracks().forEach(t => t.stop()); return; }
      this.selectedStream = stream; this.state('validating'); await unlocked; if (!valid()) { stream.getTracks().forEach(t => t.stop()); return; }
      await this.capture.attach(stream, frame => { if (!valid()) return; const m = this.snapshot.metrics; m.inputRms = frame.rms; m.inputAgeMs = Math.max(0, performance.now() - frame.capturedAt); if (frame.rms > 0.008) { this.lastSignal = performance.now(); this.firstInput ??= frame.capturedAt; } if (m.inputAgeMs > 500) { m.dropped++; this.snapshot.warning = 'BACKLOG'; return; } if (this.engine && ['listening','translating'].includes(this.snapshot.state)) { this.engine.sendAudio(frame); } }, () => { if (valid()) this.stop('SOURCE_ENDED'); }, () => { if (valid()) { this.snapshot.warning = 'AUDIO_OUTPUT'; this.emit(); } }, () => { if (valid()) this.fail(new AppError('AUDIO_WORKLET')); });
      if (!valid()) return;
      this.snapshot.metrics.source = 'browser';
      const events: EngineEvents = {
        audio: (buffer, rate, encoded) => { if (!valid()) return; const player = this.player; if (!player) return; const played = encoded ? player.playEncoded(buffer) : Promise.resolve(player.playPcm(buffer, rate)); void played.then(time => { if (valid() && this.firstInput !== null && this.snapshot.metrics.firstScheduledAudioMs === null) this.snapshot.metrics.firstScheduledAudioMs = Math.max(0, time - this.firstInput); }).catch(e => { if (valid() && asError(e).code !== 'ABORTED') this.fail(asError(e)); }); },
        text: (input, output) => { if (valid()) { this.snapshot.inputText = (this.snapshot.inputText + input).slice(-5000); this.snapshot.outputText = (this.snapshot.outputText + output).slice(-5000); } },
        error: error => { if (valid()) void connect(error); },
        activity: translating => { if (valid() && ['listening','translating'].includes(this.snapshot.state)) this.state(translating ? 'translating' : 'listening'); },
        request: () => { if (valid()) this.snapshot.metrics.requests++; },
        sentAudio: durationMs => { if (valid()) this.snapshot.metrics.sentAudioMs += durationMs; },
        drop: () => { if (valid()) { this.snapshot.metrics.dropped++; this.snapshot.warning = 'BACKLOG'; } },
        speechStart: () => { if (valid()) { if (this.firstInput !== null && this.snapshot.metrics.firstScheduledAudioMs === null) this.snapshot.metrics.firstScheduledAudioMs = performance.now() - this.firstInput; this.state('translating'); } }
      };
      const connect = async (failure?: AppError): Promise<void> => {
        if (this.reconnecting || !valid()) return; this.reconnecting = true;
        try {
          let error = failure;
          while (valid()) {
            this.engine?.stop(); this.engine = undefined; this.player?.flush();
            if (error) { if (!error.retryable) throw error; if (++this.attempts > 3) throw new AppError('RETRY_LIMIT'); this.snapshot.metrics.retryAttempt = this.attempts; this.snapshot.warning = error.code; this.state('reconnecting'); await abortableDelay(retryDelay(this.attempts, Math.random, error.retryAfterMs), controller.signal); }
            this.engine = this.deps.engine(id, { target, csrf: capabilities.csrf, minutes, volume: this.volume, events });
            try { await this.engine.connect(controller.signal); if (valid()) { this.snapshot.warning = null; this.state('listening'); } return; } catch (e) { error = asError(e); }
          }
        } catch (e) { if (valid()) this.fail(asError(e)); }
        finally { if (valid()) this.reconnecting = false; }
      };
      this.state('connecting');
      this.timer = setInterval(() => { if (!valid()) return; const m = this.snapshot.metrics; m.inputRate = this.capture?.inputRate || null; m.channels = this.capture?.channels || null; m.track = this.capture?.track || 'none'; m.playbackDepthMs = this.player?.depthMs || 0; m.outputRms = id === 'groq-browser' ? null : this.player?.level || 0; m.elapsedMs = performance.now() - this.started; m.silent = performance.now() - this.lastSignal > 15000; m.audioSuspended = !!this.player?.suspended; m.background = document.hidden; m.dropped += this.player?.dropped || 0; if (this.player) this.player.dropped = 0; if (m.elapsedMs >= minutes * 60000) { this.stop('SESSION_CAP'); return; } this.emit(); }, 200);
      await connect();
    } catch (e) { if (valid()) { const error = asError(e); if (error.code === 'PERMISSION') { this.stop(); this.snapshot.error = safeError(error); this.state('idle'); } else this.fail(error); } }
    finally { void unlocked.catch(() => {}); }
  }
  private fail(error: AppError) { this.stop(error.code); this.snapshot.error = safeError(error); this.state('failed'); }
  stop(reason: ErrorCode | 'user' = 'user'): void { this.generation.next(); this.controller?.abort(); this.controller = undefined; this.engine?.stop(); this.engine = undefined; this.selectedStream?.getTracks().forEach(track => track.stop()); this.selectedStream = undefined; this.capture?.stop(); this.capture = undefined; this.player?.stop(); this.player = undefined; clearInterval(this.timer); this.timer = undefined; this.snapshot.metrics.inputRms = 0; this.snapshot.metrics.outputRms = 0; this.snapshot.metrics.playbackDepthMs = 0; this.snapshot.metrics.track = 'none'; this.snapshot.metrics.termination = reason; this.snapshot.warning = reason !== 'user' ? reason : null; this.state('stopped'); }
  setVolume(volume: number) { this.volume = volume; this.player?.setVolume(volume); this.engine?.setVolume(volume); }
  async resumeAudio() { await this.player?.unlock(); await this.capture?.resume(); this.snapshot.warning = null; this.emit(); }
  dispose() { this.stop(); this.subscribers.clear(); }
}
