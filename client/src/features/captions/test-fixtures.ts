import type {
  CaptionCue,
  PipelineCapabilities,
  PipelineOptions,
} from "../../../../shared/pipeline";
export const caps: PipelineCapabilities = {
  csrf: "test-csrf",
  providers: [],
  model: "test",
  sessionCapMinutes: 10,
  quotaRemaining: null,
  stageModels: {
    stt: "whisper-large-v3-turbo",
    translation: "openai/gpt-oss-20b",
  },
  credentials: [
    {
      provider: "groq",
      configured: false,
      source: "none",
      freeConfirmed: false,
      state: "missing",
      testedAt: null,
      modelsAvailable: null,
    },
    {
      provider: "gemini",
      configured: false,
      source: "none",
      freeConfirmed: false,
      state: "missing",
      testedAt: null,
      modelsAvailable: null,
    },
  ],
  local: {
    configured: true,
    runtime: true,
    sttInstalled: true,
    sttVerified: false,
    translationVerified: false,
    directions: [{ from: "en", to: "fa" }],
    model: "Whisper base",
  },
  stages: {
    stt: { local: true, groq: true },
    translation: { local: true, groq: true },
    tts: { piper: ["fa"] },
  },
};
export const options: PipelineOptions = {
  mode: "subtitles",
  target: "fa",
  sourceLanguage: "en",
  stt: "auto-local",
  translation: "auto-local",
  tts: "none",
  cloudConsent: false,
  glossary: "API = API",
  volume: 0.8,
};
export function cue(
  id = "a",
  start = 0,
  end = 2000,
  text = "Hello world",
): CaptionCue {
  return {
    id,
    sourceStartMs: start,
    sourceEndMs: end,
    sourceText: text,
    translatedText: "سلام دنیا",
    sourceLanguage: "en",
    targetLanguage: "fa",
    final: true,
    provider: "import",
    generationId: 1,
    createdAt: 0,
  };
}
