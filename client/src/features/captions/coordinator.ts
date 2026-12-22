import { AppError, asError, safeError } from "../../../../shared/errors";
import {
  abortableDelay,
  Generation,
  retryDelay,
} from "../../../../shared/retry";
import type {
  CaptionCue,
  PipelineCapabilities,
  PipelineOptions,
  PipelineSnapshot,
  Selection,
  SpeechSegment,
  Stage,
} from "../../../../shared/pipeline";
import { TabAudioCapture } from "../../audio/capture";
import { AudioPlayer } from "../../audio/player";
import {
  downmix,
  floatToPcm,
  fromBase64,
  StreamingResampler,
  toBase64,
} from "../../audio/pcm";
import { Segmenter } from "../../audio/segmenter";
import { getVoice, speak } from "../../audio/voices";
import { api } from "../../services/api";
import { addCues } from "./timeline";
import { candidates } from "./policy";
const initial = (): PipelineSnapshot => ({
  status: "idle",
  cues: [],
  errors: {},
  activeStt: null,
  activeTranslation: null,
  ttsDisabled: false,
  inputRms: 0,
  processed: 0,
  dropped: 0,
  backlog: 0,
  lastSuccessAt: null,
  latencyMs: null,
  latencySamples: 0,
  progress: null,
  liveClockMs: 0,
});
export class PipelineCoordinator {
  private value = initial();
  private listeners = new Set<(value: PipelineSnapshot) => void>();
  private generations = new Generation();
  private controller?: AbortController;
  private capture?: TabAudioCapture;
  private stream?: MediaStream;
  private player?: AudioPlayer;
  private voiceAbort?: AbortController;
  private activeId = 0;
  private voiceBusy = false;
  private speechPending?: { text: string; id: number };
  private timer?: ReturnType<typeof setInterval>;
  private clockBase = 0;
  private segmenter = new Segmenter(true);
  private queue: { pcm: ArrayBuffer; startMs: number; received: number }[] = [];
  private busy = false;
  private cueCounter = 0;
  private sourceKind: "tab" | "file" | "captions" = "tab";
  private blocked = new Set<Stage>();
  private cooldown = new Map<Stage, number>();
  private lastSignal = 0;
  private options?: PipelineOptions;
  private caps?: PipelineCapabilities;
  private csrf = "";
  private lastCloudStt = 0;
  private lastCloudTranslation = 0;
  get snapshot() {
    return this.value;
  }
  subscribe(fn: (v: PipelineSnapshot) => void) {
    this.listeners.add(fn);
    fn(this.value);
    return () => {
      this.listeners.delete(fn);
    };
  }
  private emit() {
    this.value = {
      ...this.value,
      cues: [...this.value.cues],
      errors: { ...this.value.errors },
    };
    for (const fn of this.listeners) fn(this.value);
  }
  private begin(
    options: PipelineOptions,
    caps: PipelineCapabilities,
    kind: "tab" | "file" | "captions",
    keep = false,
  ) {
    this.stop();
    const id = this.generations.next();
    this.activeId = id;
    this.controller = new AbortController();
    this.options = { ...options };
    this.caps = caps;
    this.csrf = caps.csrf;
    this.sourceKind = kind;
    this.value = { ...initial(), cues: keep ? this.value.cues : [] };
    this.blocked.clear();
    this.cooldown.clear();
    this.busy = false;
    this.queue = [];
    this.segmenter.reset();
    this.cueCounter = 0;
    this.clockBase = performance.now();
    if (options.mode !== "subtitles" && options.tts === "piper") {
      this.player = new AudioPlayer();
      this.player.setVolume(options.volume);
      void this.player.unlock().catch((e) => {
        if (this.valid(id)) this.disableTts(asError(e));
      });
    }
    return id;
  }
  private valid(id: number) {
    return this.generations.current(id) && !this.controller?.signal.aborted;
  }
  private signal() {
    if (!this.controller) throw new AppError("ABORTED");
    return this.controller.signal;
  }
  async startTab(options: PipelineOptions, caps: PipelineCapabilities) {
    const id = this.begin(options, caps, "tab");
    this.value.status = "capturing";
    this.emit();
    let selected: Promise<MediaStream>;
    try {
      selected = TabAudioCapture.select();
    } catch (e) {
      this.failSource(e);
      return;
    }
    this.capture = new TabAudioCapture();
    try {
      const stream = await selected;
      if (!this.valid(id)) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      this.stream = stream;
      this.clockBase = performance.now();
      this.lastSignal = this.clockBase;
      await this.capture.attach(
        stream,
        (frame) => {
          if (!this.valid(id)) return;
          this.value.inputRms = frame.rms;
          if (frame.rms > 0.003) {
            this.lastSignal = performance.now();
            if (this.value.errors.source?.code === "NO_AUDIO")
              delete this.value.errors.source;
          }
          const age = performance.now() - frame.capturedAt;
          if (age > 1000) {
            this.value.dropped++;
            return;
          }
          const segment = this.segmenter.push({
            ...frame,
            capturedAt: Math.max(0, frame.capturedAt - this.clockBase),
          });
          if (segment) {
            if (this.queue.length >= 2) {
              this.queue.shift();
              this.value.dropped++;
            }
            this.queue.push({
              pcm: segment.pcm,
              startMs: segment.capturedAt,
              received: performance.now(),
            });
            if (!this.busy) void this.drain(id);
          }
        },
        () => {
          if (this.valid(id)) this.failSource(new AppError("SOURCE_ENDED"));
        },
        () => {
          if (this.valid(id)) {
            this.failSource(new AppError("AUDIO_WORKLET"));
          }
        },
      );
      if (!this.valid(id)) return;
      this.timer = setInterval(() => {
        if (!this.valid(id)) return;
        this.value.liveClockMs = performance.now() - this.clockBase;
        if (this.value.liveClockMs >= caps.sessionCapMinutes * 60000) {
          this.failSource(new AppError("SESSION_CAP"));
          return;
        }
        if (performance.now() - this.lastSignal > 15000)
          this.value.errors.source = safeError(
            new AppError("NO_AUDIO", false, "warning"),
          );
        this.value.backlog = this.queue.length + (this.busy ? 1 : 0);
        this.emit();
      }, 200);
    } catch (e) {
      if (this.valid(id)) this.failSource(e);
    }
  }
  private async drain(id: number) {
    if (this.busy || !this.valid(id)) return;
    this.busy = true;
    try {
      while (this.queue.length && this.valid(id)) {
        const chunk = this.queue.shift()!;
        if (performance.now() - chunk.received > 18000) {
          this.value.dropped++;
          continue;
        }
        if (this.blocked.has("stt")) {
          this.value.dropped++;
          continue;
        }
        await this.processAudio(chunk.pcm, chunk.startMs, id, chunk.received);
      }
    } finally {
      if (this.valid(id)) {
        this.busy = false;
        this.value.status = "capturing";
        this.emit();
      }
    }
  }
  private async stage<T>(
    stage: "stt" | "translation",
    selection: Selection,
    operation: (engine: "local" | "groq", signal: AbortSignal) => Promise<T>,
    id: number,
  ): Promise<T> {
    const engines = candidates(
      stage,
      selection,
      this.caps!,
      this.options!.cloudConsent,
    );
    if (!engines.length) throw new AppError("SETUP");
    let last: AppError = new AppError("SETUP");
    for (const engine of engines) {
      if (!this.valid(id)) throw new AppError("ABORTED");
      if (stage === "stt") this.value.activeStt = engine;
      else this.value.activeTranslation = engine;
      this.emit();
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          if (engine === "groq") {
            const previous =
              stage === "stt" ? this.lastCloudStt : this.lastCloudTranslation;
            const gap = stage === "stt" ? 3500 : 2600;
            await abortableDelay(
              Math.max(0, gap - (performance.now() - previous)),
              this.signal(),
            );
            if (stage === "stt") this.lastCloudStt = performance.now();
            else this.lastCloudTranslation = performance.now();
          }
          return await operation(engine, this.signal());
        } catch (e) {
          last = asError(e);
          if (last.code === "ABORTED" || !this.valid(id)) throw last;
          if (!last.retryable || attempt === 2) break;
          await abortableDelay(
            retryDelay(attempt + 1, Math.random, last.retryAfterMs),
            this.signal(),
          );
        }
      }
    }
    throw last;
  }
  private async processAudio(
    pcm: ArrayBuffer,
    startMs: number,
    id: number,
    received = performance.now(),
  ) {
    try {
      this.value.status = "transcribing";
      this.emit();
      const response = await this.stage(
        "stt",
        this.options!.stt,
        (engine, signal) =>
          api<{ segments: SpeechSegment[] }>(
            "stages/transcribe",
            {
              engine,
              pcm: toBase64(pcm),
              language: this.options!.sourceLanguage,
              cloudConsent: this.options!.cloudConsent,
            },
            signal,
            this.csrf,
            125000,
          ),
        id,
      );
      if (!this.valid(id)) return;
      if (!Array.isArray(response.segments)) throw new AppError("PROTOCOL");
      const duration = pcm.byteLength / 32;
      const cues = response.segments.map((s) => {
        if (
          !Number.isFinite(s.startMs) ||
          !Number.isFinite(s.endMs) ||
          s.startMs < 0 ||
          s.endMs <= s.startMs ||
          s.endMs > duration + 200 ||
          typeof s.text !== "string" ||
          typeof s.language !== "string"
        )
          throw new AppError("PROTOCOL");
        return {
          id: `${id}-${++this.cueCounter}`,
          sourceStartMs: startMs + s.startMs,
          sourceEndMs: startMs + Math.min(duration, s.endMs),
          sourceText: s.text,
          translatedText: "",
          sourceLanguage: s.language,
          targetLanguage: this.options!.target,
          final: true,
          provider: this.value.activeStt || "unknown",
          generationId: id,
          createdAt: Date.now(),
          ...(typeof s.confidence === "number"
            ? { confidence: s.confidence }
            : {}),
        } satisfies CaptionCue;
      });
      this.value.cues = addCues(this.value.cues, cues);
      this.value.processed++;
      delete this.value.errors.stt;
      this.value.lastSuccessAt = Date.now();
      await this.translate(
        this.value.cues.filter((c) => cues.some((v) => v.id === c.id)),
        id,
      );
      if (!this.valid(id)) return;
      this.value.latencyMs = performance.now() - received;
      this.value.latencySamples++;
      this.emit();
    } catch (e) {
      if (this.valid(id)) {
        this.blockStage("stt", e);
        this.emit();
      }
    }
  }
  private async translate(cues: CaptionCue[], id: number) {
    if (!cues.length || !this.valid(id)) return;
    if (this.options!.translation === "source") {
      this.value.activeTranslation = "source";
      return;
    }
    if (this.blocked.has("translation")) return;
    try {
      this.value.status = "translating";
      this.emit();
      const context = this.value.cues
        .filter((c) => !cues.some((v) => v.id === c.id))
        .slice(-5)
        .map((c) => c.sourceText)
        .join("\n");
      for (let index = 0; index < cues.length; index += 8) {
        const batch = cues.slice(index, index + 8);
        const response = await this.stage(
          "translation",
          this.options!.translation,
          (engine, signal) =>
            api<{ translations: { id: string; text: string }[] }>(
              "stages/translate",
              {
                engine,
                cues: batch.map((c) => ({
                  id: c.id,
                  text: c.sourceText,
                  language: c.sourceLanguage,
                })),
                target: this.options!.target,
                context,
                glossary: this.options!.glossary,
                cloudConsent: this.options!.cloudConsent,
              },
              signal,
              this.csrf,
              125000,
            ),
          id,
        );
        if (!this.valid(id)) return;
        if (
          !Array.isArray(response.translations) ||
          response.translations.length !== batch.length ||
          response.translations.some(
            (v) =>
              typeof v.text !== "string" || !batch.some((c) => c.id === v.id),
          ) ||
          new Set(response.translations.map((v) => v.id)).size !== batch.length
        )
          throw new AppError("PROTOCOL");
        this.value.cues = this.value.cues.map((c) => {
          const translated = response.translations.find((v) => v.id === c.id);
          return translated
            ? {
                ...c,
                translatedText: translated.text,
                provider: `${c.provider}/${this.value.activeTranslation}`,
              }
            : c;
        });
        delete this.value.errors.translation;
        this.emit();
        if (
          this.sourceKind === "tab" &&
          this.options!.mode !== "subtitles" &&
          !this.value.ttsDisabled
        ) {
          const text = response.translations.map((v) => v.text).join(" ");
          this.enqueueSpeech(text, id);
        }
      }
    } catch (e) {
      if (this.valid(id)) {
        this.blockStage("translation", e);
        this.emit();
      }
    }
  }
  async prepareFile(
    file: File,
    options: PipelineOptions,
    caps: PipelineCapabilities,
  ) {
    const id = this.begin(options, caps, "file");
    this.value.status = "processing";
    this.value.progress = 0;
    this.emit();
    let context: AudioContext | undefined;
    try {
      context = new AudioContext();
      if (file.size > 180 * 1024 * 1024) throw new AppError("INVALID_CONFIG");
      let buffer: AudioBuffer;
      try {
        buffer = await context.decodeAudioData(await file.arrayBuffer());
      } catch {
        throw new AppError("UNSUPPORTED");
      }
      if (!this.valid(id)) return;
      if (buffer.duration > 1800) throw new AppError("INVALID_CONFIG");
      const total = buffer.length;
      const step = Math.floor(buffer.sampleRate * 11.6),
        size = Math.floor(buffer.sampleRate * 12);
      for (let start = 0; start < total && this.valid(id); start += step) {
        if (this.blocked.has("stt")) break;
        const end = Math.min(total, start + size);
        const channels = Array.from(
          { length: buffer.numberOfChannels },
          (_, n) => buffer.getChannelData(n).subarray(start, end),
        );
        const samples = new StreamingResampler(buffer.sampleRate).push(
          downmix(channels),
        );
        if (samples.length < 8000) continue;
        await this.processAudio(
          floatToPcm(samples),
          (start / buffer.sampleRate) * 1000,
          id,
        );
        if (!this.valid(id)) return;
        this.value.progress = Math.min(1, end / total);
        this.emit();
      }
      if (this.valid(id)) {
        this.value.status = this.blocked.has("stt") ? "failed" : "stopped";
        this.value.progress = this.blocked.has("stt") ? this.value.progress : 1;
        this.emit();
      }
    } catch (e) {
      if (this.valid(id)) this.failSource(e);
    } finally {
      void context?.close().catch(() => {});
    }
  }
  load(cues: CaptionCue[]) {
    this.stop();
    this.value = { ...initial(), cues };
    this.emit();
  }
  async translateImported(
    options: PipelineOptions,
    caps: PipelineCapabilities,
  ) {
    const id = this.begin(options, caps, "captions", true);
    this.value.cues = this.value.cues.map((c) => ({
      ...c,
      sourceLanguage:
        c.provider === "import" && options.sourceLanguage !== "auto"
          ? options.sourceLanguage
          : c.sourceLanguage,
    }));
    this.value.status = "translating";
    this.emit();
    await this.translate(
      this.value.cues.filter((c) => c.sourceText && !c.translatedText),
      id,
    );
    if (this.valid(id)) {
      this.value.status = "stopped";
      this.emit();
    }
  }
  async retryTranslation() {
    if (
      !this.options ||
      !this.caps ||
      (this.cooldown.get("translation") || 0) > Date.now()
    )
      return;
    this.blocked.delete("translation");
    delete this.value.errors.translation;
    await this.translateImported(this.options, this.caps);
  }
  private blockStage(stage: Stage, error: unknown) {
    const safe = safeError(error);
    this.value.errors[stage] = safe;
    this.blocked.add(stage);
    if (safe.retryAfterMs)
      this.cooldown.set(stage, Date.now() + safe.retryAfterMs);
  }
  retryStages(stage?: Stage) {
    for (const item of stage ? [stage] : [...this.blocked]) {
      if ((this.cooldown.get(item) || 0) > Date.now()) continue;
      this.blocked.delete(item);
      delete this.value.errors[item];
      if (item === "tts") this.value.ttsDisabled = false;
    }
    this.emit();
  }
  private disableTts(error: AppError) {
    this.voiceAbort?.abort();
    this.player?.flush();
    this.value.ttsDisabled = true;
    this.value.errors.tts = safeError(error);
    this.emit();
  }
  private async synthesize(text: string, id: number) {
    if (!this.valid(id) || this.value.ttsDisabled || !text.trim()) return;
    const options = this.options!;
    if (options.tts === "none") {
      this.disableTts(new AppError("VOICE_MISSING"));
      return;
    }
    this.voiceAbort?.abort();
    const controller = new AbortController();
    this.voiceAbort = controller;
    const signal = AbortSignal.any([this.signal(), controller.signal]);
    try {
      if (options.tts === "browser") {
        const voice = getVoice(options.target);
        if (voice && !voice.localService && !options.cloudConsent)
          throw new AppError("FREE_CONFIRM");
        await speak(text, options.target, options.volume, signal);
      } else {
        this.player ??= new AudioPlayer();
        this.player.setVolume(options.volume);
        await this.player.unlock();
        const response = await api<{ audio: string }>(
          "stages/synthesize",
          { text, target: options.target },
          signal,
          this.csrf,
          65000,
        );
        if (this.valid(id) && !signal.aborted)
          await this.player.playEncoded(fromBase64(response.audio));
      }
    } catch (e) {
      if (this.valid(id) && !signal.aborted) this.disableTts(asError(e));
    }
  }
  speakAt(
    cue: CaptionCue | undefined,
    options: PipelineOptions,
    caps: PipelineCapabilities,
  ) {
    if (
      options.mode === "subtitles" ||
      !cue?.translatedText ||
      this.value.ttsDisabled
    )
      return;
    if (!this.controller) {
      this.controller = new AbortController();
      this.activeId = this.generations.next();
    }
    this.options = { ...options };
    this.caps = caps;
    this.csrf = caps.csrf;
    this.enqueueSpeech(cue.translatedText, this.activeId);
  }
  private enqueueSpeech(text: string, id: number) {
    if (this.speechPending) this.value.dropped++;
    this.speechPending = { text, id };
    if (!this.voiceBusy) void this.drainSpeech();
  }
  private async drainSpeech() {
    const item = this.speechPending;
    this.speechPending = undefined;
    if (!item || !this.valid(item.id) || this.value.ttsDisabled) return;
    this.voiceBusy = true;
    try {
      await this.synthesize(item.text, item.id);
    } finally {
      this.voiceBusy = false;
      if (this.speechPending) void this.drainSpeech();
    }
  }
  cancelSpeech() {
    this.speechPending = undefined;
    this.voiceAbort?.abort();
    this.player?.flush();
  }
  setVolume(volume: number) {
    if (this.options) this.options.volume = volume;
    this.player?.setVolume(volume);
    if (volume === 0) this.cancelSpeech();
  }
  private failSource(error: unknown) {
    const safe = safeError(error);
    this.stop();
    this.value.errors.source = safe;
    this.value.status = safe.code === "PERMISSION" ? "idle" : "failed";
    this.emit();
  }
  stop() {
    this.generations.next();
    this.controller?.abort();
    this.controller = undefined;
    this.capture?.stop();
    this.capture = undefined;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = undefined;
    this.cancelSpeech();
    this.player?.stop();
    this.player = undefined;
    clearInterval(this.timer);
    this.timer = undefined;
    this.queue = [];
    this.segmenter.reset();
    this.value.status = "stopped";
    this.value.inputRms = 0;
    this.value.backlog = 0;
    this.emit();
  }
  dispose() {
    this.stop();
    this.listeners.clear();
  }
}
