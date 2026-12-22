import { AppError } from '../../../shared/errors';
import type { AudioFrame } from '../../../shared/types';
import workletUrl from './capture-worklet.ts?worker&url';
interface CaptureTrack extends MediaStreamTrack { getCaptureHandle?: () => { handle?: string } | null; }
export function browserSupport(): 'UNSUPPORTED' | 'INSECURE' | null {
  if (!window.isSecureContext) return 'INSECURE';
  if (!navigator.mediaDevices?.getDisplayMedia || !window.AudioContext || !window.AudioWorkletNode || /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)) return 'UNSUPPORTED';
  return null;
}
export function markAppTab() { const devices = navigator.mediaDevices as MediaDevices & { setCaptureHandleConfig?: (c: { handle: string; exposeOrigin: boolean; permittedOrigins: string[] }) => void }; try { devices?.setCaptureHandleConfig?.({ handle: 'livedub-local', exposeOrigin: false, permittedOrigins: [location.origin] }); } catch { return; } }
export function validateStream(stream: MediaStream): void {
  const video = stream.getVideoTracks()[0] as CaptureTrack | undefined; const audio = stream.getAudioTracks()[0];
  let error: AppError | undefined;
  if (!audio || audio.readyState !== 'live') error = new AppError('NO_AUDIO', false, 'warning');
  else if (video?.getSettings().displaySurface !== 'browser') error = new AppError('WRONG_SOURCE', false, 'warning');
  else if (video.getCaptureHandle?.()?.handle === 'livedub-local') error = new AppError('SELF_CAPTURE', false, 'warning');
  if (error) { stream.getTracks().forEach(t => t.stop()); throw error; }
}
export class TabAudioCapture {
  private stream?: MediaStream;
  private context?: AudioContext;
  private source?: MediaStreamAudioSourceNode;
  private node?: AudioWorkletNode;
  private muted?: GainNode;
  private stopped = false;
  private listeners: (() => void)[] = [];
  inputRate = 0; channels = 0; track: 'live' | 'muted' | 'ended' | 'none' = 'none';
  static select(): Promise<MediaStream> {
    const support = browserSupport(); if (support) return Promise.reject(new AppError(support));
    return navigator.mediaDevices.getDisplayMedia({ video: { displaySurface: 'browser' }, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, suppressLocalAudioPlayback: true }, selfBrowserSurface: 'exclude', systemAudio: 'exclude', monitorTypeSurfaces: 'exclude', surfaceSwitching: 'exclude' } as DisplayMediaStreamOptions).catch((e: unknown) => { if (e instanceof DOMException && ['NotAllowedError', 'AbortError'].includes(e.name)) throw new AppError('PERMISSION', false, 'info'); throw new AppError('UNSUPPORTED'); });
  }
  async attach(stream: MediaStream, onFrame: (frame: AudioFrame) => void, onEnd: () => void, onSuspended: () => void, onProcessorError: () => void = onSuspended): Promise<void> {
    if (this.stopped) { stream.getTracks().forEach(t => t.stop()); throw new AppError('ABORTED'); }
    validateStream(stream); this.stream = stream; const audio = stream.getAudioTracks()[0]; this.track = audio.muted ? 'muted' : 'live';
    const listen = (target: EventTarget, event: string, fn: () => void) => { target.addEventListener(event, fn); this.listeners.push(() => target.removeEventListener(event, fn)); };
    for (const track of stream.getTracks()) listen(track, 'ended', () => { this.track = 'ended'; onEnd(); });
    listen(stream, 'inactive', onEnd); listen(audio, 'mute', () => { this.track = 'muted'; }); listen(audio, 'unmute', () => { this.track = 'live'; });
    try {
      const context = new AudioContext({ latencyHint: 'interactive' }); this.context = context;
      listen(context, 'statechange', () => { if (!this.stopped && context.state === 'suspended') onSuspended(); });
      await context.audioWorklet.addModule(workletUrl);
      if (this.stopped) throw new AppError('ABORTED');
      this.inputRate = context.sampleRate; this.channels = audio.getSettings().channelCount || 0;
      this.source = context.createMediaStreamSource(new MediaStream([audio]));
      this.node = new AudioWorkletNode(context, 'livedub-capture'); this.muted = context.createGain(); this.muted.gain.value = 0;
      this.node.port.onmessage = (e: MessageEvent<{ pcm: ArrayBuffer; rms: number; time: number; channels: number }>) => { if (this.stopped) return; this.channels = e.data.channels; onFrame({ pcm: e.data.pcm, rms: e.data.rms, capturedAt: performance.now() - Math.max(0, context.currentTime - e.data.time + 0.1) * 1000 }); };
      this.node.onprocessorerror = () => onProcessorError();
      this.source.connect(this.node); this.node.connect(this.muted); this.muted.connect(context.destination);
      await context.resume(); if (context.state !== 'running') onSuspended();
    } catch (e) { this.stop(); if (e instanceof AppError) throw e; throw new AppError('AUDIO_WORKLET'); }
  }
  resume(): Promise<void> { return this.context?.resume() || Promise.resolve(); }
  stop(): void { this.stopped = true; for (const remove of this.listeners) remove(); this.listeners = []; this.stream?.getTracks().forEach(t => t.stop()); if (this.node) { this.node.port.onmessage = null; this.node.port.close(); this.node.disconnect(); } this.source?.disconnect(); this.muted?.disconnect(); const context = this.context; this.context = undefined; if (context && context.state !== 'closed') void context.close().catch(() => {}); this.stream = undefined; this.track = 'none'; }
}
