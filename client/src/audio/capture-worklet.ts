import { downmix, PcmFramer, StreamingResampler } from './pcm';
declare const sampleRate: number;
declare const currentTime: number;
declare function registerProcessor(name: string, constructor: typeof AudioWorkletProcessor): void;
declare class AudioWorkletProcessor { port: MessagePort; process(inputs: Float32Array[][]): boolean; }
class CaptureProcessor extends AudioWorkletProcessor {
  private resampler = new StreamingResampler(sampleRate);
  private framer = new PcmFramer();
  process(inputs: Float32Array[][]): boolean {
    if (inputs[0]?.length) for (const frame of this.framer.push(this.resampler.push(downmix(inputs[0])))) this.port.postMessage({ ...frame, time: currentTime, channels: inputs[0].length }, [frame.pcm]);
    return true;
  }
}
registerProcessor('livedub-capture', CaptureProcessor);
