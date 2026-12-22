import type { AudioFrame } from '../../../shared/types';
export class Segmenter {
  private frames: AudioFrame[] = [];
  private preRoll: AudioFrame[] = [];
  private voiced = 0;
  private quiet = 0;
  constructor(private overlap = false) {}
  push(frame: AudioFrame): { pcm: ArrayBuffer; capturedAt: number } | null {
    const speech = frame.rms >= 0.008;
    if (!this.frames.length && !speech) { this.preRoll.push(frame); if (this.preRoll.length > 2) this.preRoll.shift(); return null; }
    if (!this.frames.length) { this.frames = this.preRoll; this.preRoll = []; }
    this.frames.push(frame); this.voiced += speech ? 100 : 0; this.quiet = speech ? 0 : this.quiet + 100;
    if (this.frames.length >= 60 || (this.frames.length >= 25 && this.quiet >= 600)) {
      const frames = this.frames; const voiced = this.voiced; this.reset();if(this.overlap)this.preRoll=frames.slice(-2);
      if (voiced < 300) return null;
      const data = new Uint8Array(frames.reduce((n, f) => n + f.pcm.byteLength, 0)); let offset = 0; for (const f of frames) { data.set(new Uint8Array(f.pcm), offset); offset += f.pcm.byteLength; }
      return { pcm: data.buffer, capturedAt: frames[0].capturedAt };
    }
    return null;
  }
  reset() { this.frames = []; this.preRoll = []; this.voiced = 0; this.quiet = 0; }
}
