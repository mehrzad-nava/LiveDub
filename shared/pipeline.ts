import type { Capabilities, Language, SafeError } from "./types.js";
export type OutputMode = "subtitles" | "dub" | "both";
export type Stage = "stt" | "translation" | "tts";
export type Selection = "auto-local" | "auto-online" | "local" | "groq";
export type VoiceSelection = "none" | "browser" | "piper";
export interface CaptionCue {
  id: string;
  sourceStartMs: number;
  sourceEndMs: number;
  sourceText: string;
  translatedText: string;
  sourceLanguage: string;
  targetLanguage: Language;
  final: boolean;
  provider: string;
  generationId: number;
  createdAt: number;
  confidence?: number;
}
export interface SpeechSegment {
  startMs: number;
  endMs: number;
  text: string;
  language: string;
  confidence?: number;
}
export type CredentialState =
  | "missing"
  | "untested"
  | "authenticated"
  | "invalid"
  | "forbidden"
  | "region"
  | "model"
  | "quota"
  | "network";
export interface KeyStatus {
  provider: "gemini" | "groq";
  configured: boolean;
  source: "environment" | "session" | "none";
  freeConfirmed: boolean;
  state: CredentialState;
  testedAt: number | null;
  modelsAvailable: boolean | null;
  error?: SafeError;
}
export interface LocalStatus {
  configured: boolean;
  runtime: boolean;
  sttInstalled: boolean;
  sttVerified: boolean;
  translationVerified: boolean;
  directions: { from: string; to: string }[];
  model: string | null;
  error?: SafeError;
}
export interface PipelineCapabilities extends Capabilities {
  stageModels: { stt: string; translation: string };
  credentials: KeyStatus[];
  local: LocalStatus;
  stages: {
    stt: { local: boolean; groq: boolean };
    translation: { local: boolean; groq: boolean };
    tts: { piper: Language[] };
  };
}
export interface PipelineOptions {
  mode: OutputMode;
  target: Language;
  sourceLanguage: string;
  stt: Selection;
  translation: Selection | "source";
  tts: VoiceSelection;
  cloudConsent: boolean;
  glossary: string;
  volume: number;
}
export type WorkStatus =
  | "idle"
  | "capturing"
  | "transcribing"
  | "translating"
  | "processing"
  | "stopped"
  | "failed";
export interface PipelineSnapshot {
  status: WorkStatus;
  cues: CaptionCue[];
  errors: Partial<Record<Stage | "source", SafeError>>;
  activeStt: "local" | "groq" | null;
  activeTranslation: "local" | "groq" | "source" | null;
  ttsDisabled: boolean;
  inputRms: number;
  processed: number;
  dropped: number;
  backlog: number;
  lastSuccessAt: number | null;
  latencyMs: number | null;
  latencySamples: number;
  progress: number | null;
  liveClockMs: number;
}
