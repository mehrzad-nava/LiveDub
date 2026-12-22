export type Language = 'fa' | 'en';
export type ProviderId = 'gemini' | 'groq-browser' | 'groq-piper';
export type ProviderReason = 'ready' | 'missingKey' | 'confirmFree' | 'piperMissing' | 'invalidConfig';
export interface ProviderInfo { id: ProviderId; reason: ProviderReason; configured: boolean; languages: Language[]; mode: 'live' | 'chunked'; }
export interface Capabilities { providers: ProviderInfo[]; sessionCapMinutes: number; csrf: string; model: string; quotaRemaining: null; }
export type SessionState = 'idle' | 'selecting' | 'validating' | 'connecting' | 'listening' | 'translating' | 'reconnecting' | 'stopped' | 'failed';
export const errorCodes = ['UNSUPPORTED', 'INSECURE', 'PERMISSION', 'NO_AUDIO', 'WRONG_SOURCE', 'SELF_CAPTURE', 'SOURCE_ENDED', 'BACKEND', 'SETUP', 'FREE_CONFIRM', 'INVALID_CONFIG', 'AUTH', 'REGION', 'MODEL', 'QUOTA', 'TRANSIENT', 'OFFLINE', 'PROTOCOL', 'AUDIO_WORKLET', 'AUDIO_OUTPUT', 'PCM', 'BACKLOG', 'VOICE_MISSING', 'VOICE_TEST', 'PIPER', 'SESSION_CAP', 'RETRY_LIMIT', 'RENDER', 'TIMEOUT', 'ABORTED'] as const;
export type ErrorCode = typeof errorCodes[number];
export interface SafeError { code: ErrorCode; retryable: boolean; severity: 'info' | 'warning' | 'error'; status?: number; retryAfterMs?: number; }
export interface AudioFrame { pcm: ArrayBuffer; capturedAt: number; rms: number; }
export interface SessionMetrics { inputRms: number; outputRms: number | null; inputRate: number | null; channels: number | null; track: 'none' | 'live' | 'muted' | 'ended'; source: 'none' | 'browser'; playbackDepthMs: number; inputAgeMs: number; elapsedMs: number; firstScheduledAudioMs: number | null; sentAudioMs: number; requests: number; dropped: number; retryAttempt: number; silent: boolean; audioSuspended: boolean; background: boolean; termination: ErrorCode | 'user' | null; }
export interface SessionSnapshot { state: SessionState; error: SafeError | null; warning: ErrorCode | null; inputText: string; outputText: string; metrics: SessionMetrics; }
