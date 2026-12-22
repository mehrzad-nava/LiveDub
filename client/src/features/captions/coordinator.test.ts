import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AudioFrame } from "../../../../shared/types";
import { AppError } from "../../../../shared/errors";
import { PipelineCoordinator } from "./coordinator";
import { api } from "../../services/api";
import { getVoice, speak } from "../../audio/voices";
import { AudioPlayer } from "../../audio/player";
import { caps, cue, options } from "./test-fixtures";
const mocks = vi.hoisted(() => ({
  attach: vi.fn(),
  stop: vi.fn(),
  select: vi.fn(),
}));
vi.mock("../../audio/capture", () => ({
  TabAudioCapture: class {
    static select = mocks.select;
    attach = mocks.attach;
    stop = mocks.stop;
  },
}));
vi.mock("../../audio/player", () => ({
  AudioPlayer: vi.fn(function () {
    return {
      unlock: vi.fn().mockResolvedValue(undefined),
      stop: vi.fn(),
      flush: vi.fn(),
      setVolume: vi.fn(),
      playEncoded: vi.fn().mockResolvedValue(undefined),
    };
  }),
}));
vi.mock("../../audio/voices", () => ({
  speak: vi.fn().mockResolvedValue(undefined),
  getVoice: vi.fn().mockReturnValue({ localService: true }),
}));
vi.mock("../../services/api", () => ({ api: vi.fn() }));
let callback: (frame: AudioFrame) => void;
let time = 0;
let count = 0;
let coordinator: PipelineCoordinator;
const tick = async () => {
  for (let n = 0; n < 12; n++) await Promise.resolve();
};
function feed(frames = 60) {
  for (let n = 0; n < frames; n++) {
    callback({
      pcm: new ArrayBuffer(3200),
      rms: 0.04,
      capturedAt: performance.now() + time,
    });
    time += 100;
  }
}
beforeEach(() => {
  vi.clearAllMocks();
  time = 0;
  count = 0;
  coordinator = new PipelineCoordinator();
  mocks.select.mockResolvedValue({ getTracks: () => [{ stop: vi.fn() }] });
  mocks.attach.mockImplementation(
    async (_stream: unknown, fn: (frame: AudioFrame) => void) => {
      callback = fn;
    },
  );
  vi.mocked(api).mockImplementation(async (path, body) => {
    if (path === "stages/transcribe")
      return {
        segments: [
          {
            startMs: 0,
            endMs: 1000,
            text: `Lesson ${++count}`,
            language: "en",
          },
        ],
      } as never;
    if (path === "stages/translate") {
      const cues = (body as { cues: { id: string }[] }).cues;
      return {
        translations: cues.map((c) => ({ id: c.id, text: "درس " + count })),
      } as never;
    }
    return { audio: "AA==" } as never;
  });
  vi.mocked(speak).mockResolvedValue(undefined);
  vi.mocked(getVoice).mockReturnValue({
    localService: true,
  } as SpeechSynthesisVoice);
});
afterEach(() => {
  coordinator.dispose();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
describe("independent stage lifecycle (MOCK)", () => {
  it("subtitles-only runs STT/translation with zero TTS/player calls", async () => {
    await coordinator.startTab({ ...options, tts: "piper" }, caps);
    feed();
    await tick();
    expect(coordinator.snapshot.cues[0].translatedText).toContain("درس");
    expect(speak).not.toHaveBeenCalled();
    expect(AudioPlayer).not.toHaveBeenCalled();
    expect(vi.mocked(api).mock.calls.map((c) => c[0])).toEqual([
      "stages/transcribe",
      "stages/translate",
    ]);
  });
  it("TTS failure cancels voice once, preserves capture and continues future subtitles", async () => {
    vi.mocked(speak).mockRejectedValue(new AppError("AUDIO_OUTPUT"));
    await coordinator.startTab(
      { ...options, mode: "both", tts: "browser" },
      caps,
    );
    feed();
    await tick();
    expect(coordinator.snapshot.ttsDisabled).toBe(true);
    expect(mocks.stop).toHaveBeenCalledTimes(0);
    feed();
    await tick();
    expect(coordinator.snapshot.cues).toHaveLength(2);
    expect(speak).toHaveBeenCalledTimes(1);
    expect(coordinator.snapshot.errors.tts?.code).toBe("AUDIO_OUTPUT");
  });
  it("translation failure preserves prior translations and keeps transcribing without repeatedly calling a broken translator", async () => {
    await coordinator.startTab(options, caps);
    feed();
    await tick();
    vi.mocked(api).mockImplementation(async (path) => {
      if (path === "stages/translate") throw new AppError("AUTH");
      return {
        segments: [
          {
            startMs: 0,
            endMs: 1000,
            text: `New lesson ${++count}`,
            language: "en",
          },
        ],
      } as never;
    });
    feed();
    await tick();
    feed();
    await tick();
    expect(coordinator.snapshot.cues).toHaveLength(3);
    expect(coordinator.snapshot.cues[0].translatedText).toContain("درس");
    expect(coordinator.snapshot.cues[2].translatedText).toBe("");
    expect(coordinator.snapshot.errors.translation?.code).toBe("AUTH");
    expect(
      vi.mocked(api).mock.calls.filter((c) => c[0] === "stages/translate"),
    ).toHaveLength(2);
  });
  it("imports captions, applies explicit source language and translates without STT", async () => {
    coordinator.load([{ ...cue(), sourceLanguage: "und", translatedText: "" }]);
    await coordinator.translateImported(options, caps);
    expect(vi.mocked(api).mock.calls.map((c) => c[0])).toEqual([
      "stages/translate",
    ]);
    expect(
      (vi.mocked(api).mock.calls[0][1] as { cues: { language: string }[] })
        .cues[0].language,
    ).toBe("en");
    expect(coordinator.snapshot.cues[0].sourceStartMs).toBe(0);
  });
  it("Stop aborts requests and stale generation results cannot repopulate captions", async () => {
    let finish!: (data: unknown) => void;
    vi.mocked(api).mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }) as never,
    );
    await coordinator.startTab(options, caps);
    feed();
    await tick();
    const signal = vi.mocked(api).mock.calls[0][2];
    coordinator.stop();
    coordinator.load([cue("new")]);
    finish({
      segments: [{ startMs: 0, endMs: 1000, text: "stale", language: "en" }],
    });
    await tick();
    expect(signal?.aborted).toBe(true);
    expect(coordinator.snapshot.cues.map((c) => c.id)).toEqual(["new"]);
  });
  it("late picker streams are stopped after source switch", async () => {
    let finish!: (stream: MediaStream) => void;
    mocks.select.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const pending = coordinator.startTab(options, caps);
    coordinator.load([cue("imported")]);
    const stop = vi.fn();
    finish({ getTracks: () => [{ stop }] } as unknown as MediaStream);
    await pending;
    expect(stop).toHaveBeenCalledOnce();
    expect(mocks.attach).not.toHaveBeenCalled();
    expect(coordinator.snapshot.cues[0].id).toBe("imported");
  });
  it("bounds queued chunks under slow STT and avoids parallel STT requests", async () => {
    let finish!: (data: unknown) => void;
    vi.mocked(api).mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }) as never,
    );
    await coordinator.startTab(options, caps);
    feed(300);
    await tick();
    expect(api).toHaveBeenCalledTimes(1);
    expect(coordinator.snapshot.dropped).toBeGreaterThanOrEqual(2);
    finish({ segments: [] });
    await tick();
    expect(api).toHaveBeenCalledTimes(2);
  });
  it("auto online failure switches only STT to installed local after cloud opt-in", async () => {
    vi.useFakeTimers();
    vi.mocked(api).mockImplementation(async (path, body) => {
      const data = body as { engine: string; cues: { id: string }[] };
      if (path === "stages/transcribe") {
        if (data.engine === "groq") throw new AppError("AUTH");
        return {
          segments: [
            { startMs: 0, endMs: 1000, text: "real mock", language: "en" },
          ],
        } as never;
      }
      return {
        translations: data.cues.map((c) => ({ id: c.id, text: "ترجمه" })),
      } as never;
    });
    await coordinator.startTab(
      { ...options, stt: "auto-online", cloudConsent: true },
      caps,
    );
    feed();
    await vi.advanceTimersByTimeAsync(5000);
    expect(coordinator.snapshot.activeStt).toBe("local");
    expect(coordinator.snapshot.activeTranslation).toBe("local");
    expect(
      vi
        .mocked(api)
        .mock.calls.filter((c) => c[0] === "stages/transcribe")
        .map((c) => (c[1] as { engine: string }).engine),
    ).toEqual(["groq", "local"]);
  });
  it("honors quota Retry-After before an explicit retry", async () => {
    vi.useFakeTimers();
    vi.mocked(api).mockRejectedValue(
      new AppError("QUOTA", false, "warning", 429, 60000),
    );
    await coordinator.startTab({ ...options, stt: "local" }, caps);
    feed();
    await tick();
    coordinator.retryStages("stt");
    feed();
    await tick();
    expect(api).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(61000);
    coordinator.retryStages("stt");
    feed();
    await tick();
    expect(api).toHaveBeenCalledTimes(2);
  });
  it("prepares a decoded local file with real media offsets and no preparation-time speech", async () => {
    const length = 16000 * 14;
    const close = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal(
      "AudioContext",
      class {
        decodeAudioData = vi.fn().mockResolvedValue({
          duration: 14,
          sampleRate: 16000,
          length,
          numberOfChannels: 1,
          getChannelData: () => new Float32Array(length).fill(0.02),
        });
        close = close;
      },
    );
    await coordinator.prepareFile(
      { size: 100, arrayBuffer: async () => new ArrayBuffer(4) } as File,
      { ...options, mode: "both", tts: "browser" },
      caps,
    );
    expect(coordinator.snapshot.progress).toBe(1);
    expect(coordinator.snapshot.cues[1].sourceStartMs).toBeGreaterThan(11000);
    expect(speak).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledOnce();
    coordinator.speakAt(
      coordinator.snapshot.cues[0],
      { ...options, mode: "both", tts: "browser" },
      caps,
    );
    await tick();
    expect(speak).toHaveBeenCalledOnce();
  });
  it("rejects unsupported media codecs with actionable source failure", async () => {
    vi.stubGlobal(
      "AudioContext",
      class {
        decodeAudioData = vi.fn().mockRejectedValue(new Error("codec"));
        close = vi.fn().mockResolvedValue(undefined);
      },
    );
    await coordinator.prepareFile(
      { size: 1, arrayBuffer: async () => new ArrayBuffer(1) } as File,
      options,
      caps,
    );
    expect(coordinator.snapshot.errors.source?.code).toBe("UNSUPPORTED");
  });
});

it("does not send translated text to a remote browser voice without consent", async () => {
  vi.mocked(getVoice).mockReturnValue({
    localService: false,
  } as SpeechSynthesisVoice);
  await coordinator.startTab(
    { ...options, mode: "both", tts: "browser" },
    caps,
  );
  feed();
  await tick();
  expect(speak).not.toHaveBeenCalled();
  expect(coordinator.snapshot.errors.tts?.code).toBe("FREE_CONFIRM");
  expect(coordinator.snapshot.cues[0].translatedText).toContain("درس");
});
it("limits transient stage retries to three and preserves capture", async () => {
  vi.useFakeTimers();
  vi.mocked(api).mockRejectedValue(new AppError("TRANSIENT", true));
  await coordinator.startTab({ ...options, stt: "local" }, caps);
  feed();
  await vi.advanceTimersByTimeAsync(20000);
  expect(api).toHaveBeenCalledTimes(3);
  expect(coordinator.snapshot.errors.stt?.code).toBe("TRANSIENT");
  expect(mocks.stop).not.toHaveBeenCalled();
});
