import { AppError } from '../../../shared/errors';
export function downmix(channels: Float32Array[]): Float32Array {
  if (!channels.length) return new Float32Array();
  const length = channels[0].length; if (channels.some(c => c.length !== length)) throw new AppError('PCM');
  const mono = new Float32Array(length);
  for (let i = 0; i < length; i++) { let sum = 0; for (const channel of channels) sum += Number.isFinite(channel[i]) ? channel[i] : 0; mono[i] = sum / channels.length; }
  return mono;
}
export function rms(samples: Float32Array): number { let sum = 0; for (const n of samples) sum += n * n; return samples.length ? Math.sqrt(sum / samples.length) : 0; }
export function floatToPcm(samples: Float32Array): ArrayBuffer {
  const buffer = new ArrayBuffer(samples.length * 2); const view = new DataView(buffer);
  for (let i = 0; i < samples.length; i++) { const n = Number.isFinite(samples[i]) ? Math.max(-1, Math.min(1, samples[i])) : 0; view.setInt16(i * 2, Math.round(n < 0 ? n * 32768 : n * 32767), true); }
  return buffer;
}
export function pcmToFloat(buffer: ArrayBuffer): Float32Array<ArrayBuffer> { if (!buffer.byteLength || buffer.byteLength % 2) throw new AppError('PCM'); const view = new DataView(buffer); const out = new Float32Array(buffer.byteLength / 2); for (let i = 0; i < out.length; i++) out[i] = view.getInt16(i * 2, true) / 32768; return out; }
export function toBase64(buffer: ArrayBuffer): string { const bytes = new Uint8Array(buffer); let result = ''; for (let i = 0; i < bytes.length; i += 8192) result += String.fromCharCode(...bytes.subarray(i, i + 8192)); return btoa(result); }
export function fromBase64(text: string): ArrayBuffer { if (text.length > 8 * 1024 * 1024 || text.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(text)) throw new AppError('PCM'); try { return Uint8Array.from(atob(text), c => c.charCodeAt(0)).buffer; } catch { throw new AppError('PCM'); } }
export class StreamingResampler {
  private data: number[] = Array(16).fill(0);
  private baseIndex = -16;
  private outputCount = 0;
  private kernels: Float32Array[] = [];
  private step: number;
  constructor(inputRate: number, outputRate = 16000) {
    if (!Number.isFinite(inputRate) || inputRate < 8000 || inputRate > 192000 || outputRate < 8000) throw new AppError('PCM');
    this.step = inputRate / outputRate;
    const cutoff = 0.45 * Math.min(1, outputRate / inputRate);
    for (let phase = 0; phase < 256; phase++) {
      const kernel = new Float32Array(32); let sum = 0;
      for (let tap = 0; tap < 32; tap++) { const distance = tap - 15 - phase / 256; const sinc = Math.abs(distance) < 1e-7 ? 2 * cutoff : Math.sin(2 * Math.PI * cutoff * distance) / (Math.PI * distance); const window = 0.5 + 0.5 * Math.cos(Math.PI * distance / 16); kernel[tap] = sinc * window; sum += kernel[tap]; }
      for (let tap = 0; tap < 32; tap++) kernel[tap] /= sum;
      this.kernels.push(kernel);
    }
  }
  push(samples: Float32Array): Float32Array {
    for (const s of samples) this.data.push(s);
    const result: number[] = [];
    while (true) { const position = this.outputCount * this.step - this.baseIndex; if (position + 16 >= this.data.length) break; const center = Math.floor(position); const fraction = this.outputCount * this.step - Math.floor(this.outputCount * this.step); const kernel = this.kernels[Math.min(255, Math.floor(fraction * 256))]; let value = 0; for (let k = 0; k < 32; k++) value += this.data[center - 15 + k] * kernel[k]; result.push(value); this.outputCount++; }
    const remove = Math.max(0, Math.floor(this.outputCount * this.step - this.baseIndex) - 16); this.data.splice(0, remove); this.baseIndex += remove;
    return Float32Array.from(result);
  }
}
export class PcmFramer {
  private frame: Float32Array;
  private count = 0;
  constructor(private size = 1600) { this.frame = new Float32Array(size); }
  push(samples: Float32Array): { pcm: ArrayBuffer; rms: number }[] {
    const result: { pcm: ArrayBuffer; rms: number }[] = [];
    let offset = 0;
    while (offset < samples.length) { const take = Math.min(this.size - this.count, samples.length - offset); this.frame.set(samples.subarray(offset, offset + take), this.count); offset += take; this.count += take; if (this.count === this.size) { result.push({ pcm: floatToPcm(this.frame), rms: rms(this.frame) }); this.count = 0; } }
    return result;
  }
}
