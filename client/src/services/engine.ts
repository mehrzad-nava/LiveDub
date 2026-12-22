import type { AppError } from '../../../shared/errors';
import type { AudioFrame, Language } from '../../../shared/types';
export interface EngineEvents { audio: (buffer: ArrayBuffer, rate: number, encoded?: boolean) => void; text: (input: string, output: string) => void; error: (error: AppError) => void; activity: (translating: boolean) => void; request: () => void; sentAudio: (durationMs: number) => void; drop: () => void; speechStart: () => void; }
export interface Engine { connect(signal: AbortSignal): Promise<void>; sendAudio(frame: AudioFrame): void; stop(): void; setVolume(volume: number): void; }
export interface EngineOptions { target: Language; csrf: string; minutes: number; volume: number; events: EngineEvents; }
