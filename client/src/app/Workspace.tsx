import { useCallback, useEffect, useRef, useState } from "react";
import {
  AudioLines,
  CircleHelp,
  Moon,
  Settings,
  Square,
  Sun,
} from "lucide-react";
import { App as LegacyConsole } from "./App";
import { AppError, safeError } from "../../../shared/errors";
import type {
  CaptionCue,
  PipelineCapabilities,
  PipelineOptions,
  Selection,
  VoiceSelection,
} from "../../../shared/pipeline";
import type { Language, SafeError } from "../../../shared/types";
import { browserSupport, markAppTab } from "../audio/capture";
import { AudioPlayer } from "../audio/player";
import { getVoice, speak } from "../audio/voices";
import { SignalMeter } from "../components/SignalMeter";
import { errorText } from "../i18n/dictionary";
import { nextText, type NextKey } from "../i18n/next";
import { api } from "../services/api";
import { PipelineCoordinator } from "../features/captions/coordinator";
import {
  activeCaptions,
  exportCaptions,
  parseCaptions,
  timecode,
} from "../features/captions/timeline";
import {
  CaptionView,
  type CaptionStyle,
} from "../features/captions/CaptionView";
import { FloatingCaptions } from "../features/captions/FloatingCaptions";
import { ProviderSettings } from "../features/captions/ProviderSettings";
function preference(name: string, fallback: string) {
  try {
    return localStorage.getItem(`livedub.${name}`) || fallback;
  } catch {
    return fallback;
  }
}
function download(text: string, name: string) {
  const url = URL.createObjectURL(
    new Blob([text], { type: "text/plain;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const defaults: PipelineOptions = {
  mode: "subtitles",
  target: "fa",
  sourceLanguage: "auto",
  stt: "auto-local",
  translation: "auto-local",
  tts: "none",
  cloudConsent: false,
  glossary: "",
  volume: 0.8,
};
export function Workspace() {
  const [locale, setLocale] = useState<Language>(() =>
    preference("language", "fa") === "en" ? "en" : "fa",
  );
  const [theme, setTheme] = useState(() =>
    preference("theme", "dark") === "light" ? "light" : "dark",
  );
  const t = (key: NextKey) => nextText[locale][key];
  const [pipeline] = useState(() => new PipelineCoordinator());
  const [snapshot, setSnapshot] = useState(pipeline.snapshot);
  const [caps, setCaps] = useState<PipelineCapabilities | null>(null);
  const [error, setError] = useState<SafeError | null>(null);
  const [options, setOptions] = useState<PipelineOptions>(defaults);
  const [source, setSource] = useState<"tab" | "file" | "captions">("tab");
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState("");
  const [clock, setClock] = useState(0);
  const [style, setStyle] = useState<CaptionStyle>({
    size: 24,
    lines: 4,
    opacity: 0.85,
    lineHeight: 1.6,
    view: "target",
  });
  const [offset, setOffset] = useState(0);
  const [settings, setSettings] = useState(false);
  const [help, setHelp] = useState(true);
  const [search, setSearch] = useState("");
  const [visible, setVisible] = useState(true);
  const [exportFormat, setExportFormat] = useState<"srt" | "vtt">("srt");
  const [legacy, setLegacy] = useState(false);
  const [stopVersion, setStopVersion] = useState(0);
  const [voicePassed, setVoicePassed] = useState<Language | null>(null);
  const [muteOriginal, setMuteOriginal] = useState(false);
  const media = useRef<HTMLVideoElement | null>(null);
  const input = useRef<HTMLInputElement | null>(null);
  const sourceInput = useRef<HTMLInputElement | null>(null);
  const targetInput = useRef<HTMLInputElement | null>(null);
  const lastSpoken = useRef("");
  const refreshAbort = useRef<AbortController | null>(null);
  const voiceAbort = useRef<AbortController | null>(null);
  const mounted = useRef(false);
  const refresh = useCallback(async () => {
    refreshAbort.current?.abort();
    const c = new AbortController();
    refreshAbort.current = c;
    try {
      const next = await api<PipelineCapabilities>(
        "capabilities",
        undefined,
        c.signal,
      );
      if (mounted.current && !c.signal.aborted) {
        setCaps(next);
        setError((previous) =>
          previous?.code === "BACKEND" || previous?.code === "TIMEOUT"
            ? null
            : previous,
        );
      }
    } catch (e) {
      if (mounted.current && !c.signal.aborted) setError(safeError(e));
    }
  }, []);
  useEffect(() => {
    mounted.current = true;
    markAppTab();
    const remove = pipeline.subscribe(setSnapshot);
    void refresh();
    const timer = setInterval(() => {
      void refresh();
    }, 15000);
    const close = () => pipeline.stop();
    window.addEventListener("pagehide", close);
    return () => {
      mounted.current = false;
      clearInterval(timer);
      remove();
      pipeline.dispose();
      refreshAbort.current?.abort();
      voiceAbort.current?.abort();
      window.removeEventListener("pagehide", close);
    };
  }, [pipeline, refresh]);
  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === "fa" ? "rtl" : "ltr";
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem("livedub.language", locale);
      localStorage.setItem("livedub.theme", theme);
    } catch {
      return;
    }
  }, [locale, theme]);
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  useEffect(() => {
    const changed = () => setVoicePassed(null);
    window.speechSynthesis?.addEventListener("voiceschanged", changed);
    return () =>
      window.speechSynthesis?.removeEventListener("voiceschanged", changed);
  }, []);
  const busy = [
    "capturing",
    "transcribing",
    "translating",
    "processing",
  ].includes(snapshot.status);
  const support = browserSupport();
  const stop = () => {
    pipeline.stop();
    media.current?.pause();
    lastSpoken.current = "";
    setStopVersion((n) => n + 1);
  };
  const update = (value: Partial<PipelineOptions>) => {
    stop();
    setOptions((o) => ({ ...o, ...value }));
    if (value.target) {
      pipeline.load(
        snapshot.cues.map((c) => ({
          ...c,
          targetLanguage: value.target!,
          translatedText: "",
        })),
      );
      setVoicePassed(null);
    }
    setError(null);
  };
  const selectFile = (chosen: File | undefined) => {
    if (!chosen) return;
    stop();
    pipeline.load([]);
    setFile(chosen);
    setUrl(URL.createObjectURL(chosen));
    setClock(0);
    setSource("file");
    setError(null);
  };
  const importTrack = async (chosen: File | undefined, target: boolean) => {
    if (!chosen) return;
    stop();
    try {
      if (chosen.size > 5 * 1024 * 1024) throw new AppError("INVALID_CONFIG");
      const cues = parseCaptions(
        await chosen.text(),
        options.target,
        options.sourceLanguage === "auto" ? "und" : options.sourceLanguage,
        target,
      );
      let result: CaptionCue[] = cues;
      if (target && snapshot.cues.length) {
        result = [...snapshot.cues];
        for (const cue of cues) {
          const index = result.findIndex(
            (c) =>
              Math.abs(c.sourceStartMs - cue.sourceStartMs) < 100 &&
              Math.abs(c.sourceEndMs - cue.sourceEndMs) < 250,
          );
          if (index >= 0)
            result[index] = {
              ...result[index],
              translatedText: cue.translatedText,
            };
          else result.push(cue);
        }
        result.sort((a, b) => a.sourceStartMs - b.sourceStartMs);
      }
      pipeline.load(result);
      setSource("captions");
      setError(null);
    } catch (e) {
      setError(safeError(e));
    }
  };
  const start = () => {
    if (!caps) return;
    setError(null);
    lastSpoken.current = "";
    const selected = {
      ...options,
      tts:
        options.tts === "browser" && voicePassed !== options.target
          ? ("none" as const)
          : options.tts,
    };
    if (source === "tab") void pipeline.startTab(selected, caps);
    else if (source === "file" && file) {
      media.current?.pause();
      void pipeline.prepareFile(file, selected, caps);
    } else if (source === "captions" && snapshot.cues.length)
      void pipeline.translateImported(selected, caps);
    else setError(safeError(new AppError("SETUP")));
  };
  const mediaClock = file ? clock : snapshot.liveClockMs;
  const delay = file ? offset : 6000 + (snapshot.latencyMs || 0) + offset;
  const active = activeCaptions(snapshot.cues, mediaClock, delay);
  const displayed =
    source === "captions" && !file && clock === 0
      ? snapshot.cues.slice(0, 1)
      : active;
  const timelineChanged = () => {
    const element = media.current;
    if (!element) return;
    const now = element.currentTime * 1000;
    setClock(now);
    const cue = activeCaptions(pipeline.snapshot.cues, now, offset).find(
      (c) => c.translatedText,
    );
    if (
      !element.paused &&
      cue &&
      cue.id !== lastSpoken.current &&
      caps &&
      options.mode !== "subtitles"
    ) {
      lastSpoken.current = cue.id;
      pipeline.speakAt(
        cue,
        {
          ...options,
          tts:
            options.tts === "browser" && voicePassed !== options.target
              ? "none"
              : options.tts,
        },
        caps,
      );
    }
  };
  const resetSpeech = () => {
    pipeline.cancelSpeech();
    lastSpoken.current = "";
    timelineChanged();
  };
  const voice = getVoice(options.target);
  const testVoice = async () => {
    voiceAbort.current?.abort();
    const c = new AbortController();
    voiceAbort.current = c;
    try {
      if (voice && !voice.localService && !options.cloudConsent)
        throw new AppError("FREE_CONFIRM");
      await speak(
        options.target === "fa"
          ? "سلام، این تست صدای مرورگر است."
          : "Hello, this is the browser voice test.",
        options.target,
        options.volume,
        c.signal,
      );
      if (mounted.current && !c.signal.aborted) {
        setVoicePassed(options.target);
        pipeline.retryStages("tts");
      }
    } catch (e) {
      if (mounted.current && !c.signal.aborted) setError(safeError(e));
    }
  };
  const speakers = async () => {
    const player = new AudioPlayer();
    player.setVolume(options.volume);
    try {
      await player.testTone();
      setTimeout(() => player.stop(), 500);
    } catch (e) {
      player.stop();
      setError(safeError(e));
    }
  };
  const exportTrack = (track: "source" | "target") =>
    download(
      exportCaptions(snapshot.cues, track, exportFormat),
      `livedub-${track}.${exportFormat}`,
    );
  const sourceLanguages: { code: string; en: string; fa: string }[] = [
    { code: "en", en: "English", fa: "انگلیسی" },
    { code: "fa", en: "Persian", fa: "فارسی" },
    { code: "ar", en: "Arabic", fa: "عربی" },
    { code: "fr", en: "French", fa: "فرانسوی" },
    { code: "de", en: "German", fa: "آلمانی" },
    { code: "es", en: "Spanish", fa: "اسپانیایی" },
    { code: "tr", en: "Turkish", fa: "ترکی" },
    { code: "ru", en: "Russian", fa: "روسی" },
    { code: "zh", en: "Chinese", fa: "چینی" },
    { code: "ja", en: "Japanese", fa: "ژاپنی" },
    { code: "ko", en: "Korean", fa: "کره‌ای" },
    { code: "pt", en: "Portuguese", fa: "پرتغالی" },
    { code: "hi", en: "Hindi", fa: "هندی" },
  ];
  const stageSelect = (stage: "stt" | "translation") => (
    <label className="next-field">
      {t(stage)}
      <select
        value={options[stage]}
        onChange={(e) => update({ [stage]: e.target.value as Selection })}
      >
        {(["auto-local", "auto-online", "local", "groq"] as const).map(
          (value) => (
            <option key={value} value={value}>
              {t(
                value === "auto-local"
                  ? "autoLocal"
                  : value === "auto-online"
                    ? "autoOnline"
                    : value,
              )}
            </option>
          ),
        )}
        {stage === "translation" && (
          <option value="source">{t("sourceOnly")}</option>
        )}
      </select>
    </label>
  );
  const cues = snapshot.cues.filter(
    (c) =>
      !search ||
      (c.sourceText + " " + c.translatedText)
        .toLocaleLowerCase()
        .includes(search.toLocaleLowerCase()),
  );
  if (legacy)
    return (
      <>
        <div className="legacy-back">
          <button className="secondary-button" onClick={() => setLegacy(false)}>
            {t("back")}
          </button>
          <p className="fine-print">{t("geminiHelp")}</p>
        </div>
        <LegacyConsole />
      </>
    );
  return (
    <div className="app-shell next-shell">
      <header className="header">
        <a className="brand" href="#caption-workspace">
          <span className="brand-icon">
            <AudioLines size={24} />
          </span>
          <span>
            <strong dir="ltr">
              Live<span>Dub</span>
            </strong>
            <small>vNext</small>
          </span>
        </a>
        <div className="header-actions">
          <div
            className="language-switch"
            role="group"
            aria-label={t("settingsLanguage")}
          >
            <button
              aria-pressed={locale === "fa"}
              onClick={() => setLocale("fa")}
            >
              فارسی
            </button>
            <button
              aria-pressed={locale === "en"}
              onClick={() => setLocale("en")}
            >
              EN
            </button>
          </div>
          <button
            className="icon-button"
            aria-label={t(theme === "dark" ? "lightTheme" : "darkTheme")}
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          >
            {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <button
            className="icon-button"
            aria-label={t("help")}
            onClick={() => setHelp(!help)}
          >
            <CircleHelp size={18} />
          </button>
          <button
            className="secondary-button"
            onClick={() => setSettings(!settings)}
            aria-expanded={settings}
          >
            <Settings size={16} />
            {t("configure")}
          </button>
        </div>
      </header>
      <main id="caption-workspace">
        <section className="intro">
          <div>
            <h1>{t("title")}</h1>
            <p className="intro-copy">{t("description")}</p>
          </div>
          <span className="local-tag">{t("localAvailable")}</span>
        </section>
        {help && (
          <section className="checklist panel">
            <div className="section-heading">
              <h2>{t("help")}</h2>
              <button className="text-button" onClick={() => setHelp(false)}>
                {t("finish")}
              </button>
            </div>
            <ol>
              {(["step1", "step2", "step3", "step4"] as const).map((k) => (
                <li key={k}>{t(k)}</li>
              ))}
            </ol>
          </section>
        )}
        <section className="panel next-controls">
          <div className="source-buttons" role="group" aria-label={t("source")}>
            <button
              aria-pressed={source === "tab"}
              onClick={() => {
                stop();
                pipeline.load([]);
                setFile(null);
                setUrl("");
                setSource("tab");
              }}
            >
              {t("tab")}
            </button>
            <button
              aria-pressed={source === "file"}
              onClick={() => input.current?.click()}
            >
              {t("file")}
            </button>
            <button
              aria-pressed={source === "captions"}
              onClick={() => sourceInput.current?.click()}
            >
              {t("captions")}
            </button>
          </div>
          <input
            ref={input}
            className="hidden-input"
            type="file"
            accept="video/*,audio/*"
            aria-label={t("chooseFile")}
            onChange={(e) => {
              selectFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <input
            ref={sourceInput}
            className="hidden-input"
            type="file"
            accept=".srt,.vtt,text/vtt"
            aria-label={t("sourceTrack")}
            onChange={(e) => {
              void importTrack(e.target.files?.[0], false);
              e.target.value = "";
            }}
          />
          <input
            ref={targetInput}
            className="hidden-input"
            type="file"
            accept=".srt,.vtt,text/vtt"
            aria-label={t("targetTrack")}
            onChange={(e) => {
              void importTrack(e.target.files?.[0], true);
              e.target.value = "";
            }}
          />
          <div className="next-control-grid">
            <label className="next-field">
              {t("mode")}
              <select
                value={options.mode}
                onChange={(e) =>
                  update({ mode: e.target.value as PipelineOptions["mode"] })
                }
              >
                {(["subtitles", "dub", "both"] as const).map((mode) => (
                  <option key={mode} value={mode}>
                    {t(mode)}
                  </option>
                ))}
              </select>
            </label>
            <label className="next-field">
              {t("target")}
              <select
                value={options.target}
                onChange={(e) => update({ target: e.target.value as Language })}
              >
                <option value="fa">
                  {locale === "fa" ? "فارسی" : "Persian"}
                </option>
                <option value="en">
                  {locale === "fa" ? "انگلیسی" : "English"}
                </option>
              </select>
            </label>
            <label className="next-field">
              {t("sourceLanguage")}
              <select
                value={options.sourceLanguage}
                onChange={(e) => update({ sourceLanguage: e.target.value })}
              >
                <option value="auto">{t("autoDetect")}</option>
                {sourceLanguages.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l[locale]}
                  </option>
                ))}
              </select>
            </label>
            {stageSelect("stt")}
            {stageSelect("translation")}
            <label className="next-field">
              {t("tts")}
              <select
                value={options.tts}
                disabled={options.mode === "subtitles"}
                onChange={(e) =>
                  update({ tts: e.target.value as VoiceSelection })
                }
              >
                <option value="none">{t("noVoice")}</option>
                <option value="browser">{t("browserVoice")}</option>
                <option value="piper">{t("piper")}</option>
              </select>
            </label>
          </div>
          <div className="controls-bottom">
            <label className="check-row">
              <input
                type="checkbox"
                checked={options.cloudConsent}
                onChange={(e) => update({ cloudConsent: e.target.checked })}
              />
              {t("cloudConsent")}
            </label>
            <div className="button-row">
              <button
                className="start-button"
                disabled={
                  !caps ||
                  busy ||
                  (source === "tab" && !!support) ||
                  (source === "file" && !file) ||
                  (source === "captions" && !snapshot.cues.length)
                }
                onClick={start}
              >
                {t(
                  source === "tab"
                    ? "start"
                    : source === "file"
                      ? "prepare"
                      : "translateTrack",
                )}
              </button>
              <button
                className="stop-button"
                onClick={stop}
                disabled={!busy && !file && !snapshot.cues.length}
              >
                <Square size={14} />
                {t("stop")}
              </button>
            </div>
          </div>
          <p className="fine-print">{t("privacyWarning")}</p>
          {options.mode !== "subtitles" &&
            options.tts === "browser" &&
            voicePassed !== options.target && (
              <p className="fine-print" role="status">
                {t("voiceNeedsTest")}
              </p>
            )}
        </section>
        {(error || snapshot.errors.source) && (
          <div className="alert" role="alert">
            <div>
              <h3>
                {errorText[locale][(error || snapshot.errors.source)!.code][0]}
              </h3>
              <p>
                {errorText[locale][(error || snapshot.errors.source)!.code][2]}
              </p>
            </div>
            <button
              className="secondary-button"
              onClick={() => {
                setError(null);
                setSettings(true);
                void refresh();
              }}
            >
              {t("configure")}
            </button>
          </div>
        )}
        <div className="next-media-grid">
          <section className="panel watch-panel">
            {file && url ? (
              <>
                <div className="section-heading">
                  <h2>{t("playback")}</h2>
                  <bdi className="fine-print">{file.name}</bdi>
                </div>
                <div className="video-box">
                  <video
                    ref={media}
                    src={url}
                    controls
                    preload="metadata"
                    playsInline
                    muted={muteOriginal}
                    aria-label={t("playback")}
                    onTimeUpdate={timelineChanged}
                    onPlay={resetSpeech}
                    onSeeked={resetSpeech}
                    onSeeking={() => pipeline.cancelSpeech()}
                    onPause={() => pipeline.cancelSpeech()}
                    onRateChange={resetSpeech}
                    onError={() =>
                      setError(safeError(new AppError("UNSUPPORTED")))
                    }
                  />
                  {visible && options.mode !== "dub" && (
                    <div className="video-captions">
                      <CaptionView
                        cues={displayed}
                        style={style}
                        language={locale}
                      />
                    </div>
                  )}
                </div>
                <div className="button-row">
                  <label className="check-row">
                    <input
                      type="checkbox"
                      checked={muteOriginal}
                      onChange={(e) => setMuteOriginal(e.target.checked)}
                    />
                    {t("muteOriginal")}
                  </label>
                  <select
                    aria-label={t("playbackSpeed")}
                    defaultValue="1"
                    onChange={(e) => {
                      if (media.current)
                        media.current.playbackRate = Number(e.target.value);
                    }}
                  >
                    {[0.75, 1, 1.25, 1.5, 2].map((n) => (
                      <option key={n} value={n}>
                        {n}×
                      </option>
                    ))}
                  </select>
                </div>
                <p className="fine-print">{t("playGuide")}</p>
                <p className="fine-print">{t("fileLimit")}</p>
              </>
            ) : (
              <>
                <div className="section-heading">
                  <h2>{t(source === "tab" ? "approx" : "captionView")}</h2>
                  <span className="status-badge" role="status">
                    {t(snapshot.status)}
                  </span>
                </div>
                {visible && options.mode !== "dub" ? (
                  <CaptionView
                    cues={displayed}
                    style={style}
                    language={locale}
                  />
                ) : (
                  <p className="caption-empty">{t("captionsOff")}</p>
                )}
                {source === "tab" && (
                  <p className="fine-print">{t("liveTiming")}</p>
                )}
                {source === "captions" && (
                  <input
                    type="range"
                    aria-label={t("captionView")}
                    min="0"
                    max={snapshot.cues.at(-1)?.sourceEndMs || 1}
                    value={clock}
                    onChange={(e) => setClock(Number(e.target.value))}
                  />
                )}
              </>
            )}
            {snapshot.progress !== null && (
              <div className="preparation-progress">
                <label>
                  {t("progress")}{" "}
                  <bdi>{Math.round(snapshot.progress * 100)}%</bdi>
                </label>
                <progress max="1" value={snapshot.progress} />
                {snapshot.progress === 1 && (
                  <p className="fine-print">{t("readyToPlay")}</p>
                )}
              </div>
            )}
            <div className="caption-actions">
              <button
                className="secondary-button"
                onClick={() => setVisible(!visible)}
              >
                {t(visible ? "hideCaptions" : "showCaptions")}
              </button>
              <FloatingCaptions
                cues={visible ? displayed : []}
                style={style}
                language={locale}
                stopVersion={stopVersion}
              />
              <button
                className="secondary-button"
                onClick={() => targetInput.current?.click()}
              >
                {t("targetTrack")}
              </button>
            </div>
            <p className="fine-print">
              {file ? t("fileTiming") : t("privacy")}
            </p>
          </section>
          <aside className="panel caption-options">
            <h2>{t("captionView")}</h2>
            <label className="next-field">
              {t("captionView")}
              <select
                value={style.view}
                onChange={(e) =>
                  setStyle((s) => ({
                    ...s,
                    view: e.target.value as CaptionStyle["view"],
                  }))
                }
              >
                <option value="target">{t("translated")}</option>
                <option value="source">{t("original")}</option>
                <option value="both">{t("bilingual")}</option>
              </select>
            </label>
            <label className="next-field">
              {t("fontSize")}
              <input
                type="range"
                min="16"
                max="40"
                value={style.size}
                onChange={(e) =>
                  setStyle((s) => ({ ...s, size: Number(e.target.value) }))
                }
              />
            </label>
            <label className="next-field">
              {t("lineHeight")}
              <input
                type="range"
                min="1.2"
                max="2"
                step="0.1"
                value={style.lineHeight}
                onChange={(e) =>
                  setStyle((s) => ({
                    ...s,
                    lineHeight: Number(e.target.value),
                  }))
                }
              />
            </label>
            <label className="next-field">
              {t("maxLines")}
              <input
                type="range"
                min="2"
                max="8"
                value={style.lines}
                onChange={(e) =>
                  setStyle((s) => ({ ...s, lines: Number(e.target.value) }))
                }
              />
            </label>
            <label className="next-field">
              {t("opacity")}
              <input
                type="range"
                min="0.2"
                max="1"
                step="0.05"
                value={style.opacity}
                onChange={(e) =>
                  setStyle((s) => ({ ...s, opacity: Number(e.target.value) }))
                }
              />
            </label>
            <label className="next-field">
              {t("offset")}
              <input
                type="number"
                min="-10000"
                max="30000"
                step="100"
                value={offset}
                onChange={(e) =>
                  setOffset(
                    Math.min(
                      30000,
                      Math.max(-10000, Number(e.target.value) || 0),
                    ),
                  )
                }
              />
            </label>
            <SignalMeter
              label={t("audioLevel")}
              level={snapshot.inputRms}
              unavailable="—"
            />
            <p className="fine-print">{t("quotaUnknown")}</p>
          </aside>
        </div>
        {Object.entries(snapshot.errors)
          .filter(([stage]) => stage !== "source")
          .map(([stage, e]) => (
            <div className="alert warning" role="status" key={stage}>
              <div>
                <h3>
                  {t(stage as "stt" | "translation" | "tts")}:{" "}
                  {errorText[locale][e!.code][0]}
                </h3>
                <p>{stage === "tts" ? t("ttsDegraded") : t("cooldown")}</p>
              </div>
              <button
                className="secondary-button"
                onClick={() => {
                  if (stage === "translation" && !busy)
                    void pipeline.retryTranslation();
                  else
                    pipeline.retryStages(
                      stage as "stt" | "translation" | "tts",
                    );
                }}
              >
                {t(
                  stage === "translation" && !busy
                    ? "retryTranslation"
                    : "retry",
                )}
              </button>
            </div>
          ))}
        {settings && caps && (
          <>
            <ProviderSettings
              capabilities={caps}
              language={locale}
              refresh={refresh}
            />
            <section className="panel next-settings">
              <h2>{t("tts")}</h2>
              <label className="next-field">
                {t("audioVolume")}
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.01"
                  value={options.volume}
                  onChange={(e) => {
                    const volume = Number(e.target.value);
                    setOptions((o) => ({ ...o, volume }));
                    pipeline.setVolume(volume);
                  }}
                />
              </label>
              <div className="button-row">
                <button
                  className="secondary-button"
                  onClick={() => {
                    void speakers();
                  }}
                >
                  {t("speakerTest")}
                </button>
                <button
                  className="secondary-button"
                  disabled={!voice || busy}
                  onClick={() => {
                    void testVoice();
                  }}
                >
                  {voicePassed === options.target
                    ? t("voicePass")
                    : t("voiceTest")}
                </button>
              </div>
              <p className="fine-print">
                {voice
                  ? voice.localService
                    ? t("localVoice")
                    : t("remoteVoice")
                  : t("voiceMissing")}
              </p>
              <label className="next-field">
                {t("glossary")}
                <textarea
                  value={options.glossary}
                  maxLength={2000}
                  rows={4}
                  onChange={(e) =>
                    setOptions((o) => ({ ...o, glossary: e.target.value }))
                  }
                />
              </label>
              <p className="fine-print">{t("glossaryHelp")}</p>
              <button
                className="secondary-button"
                disabled={!options.cloudConsent}
                onClick={() => {
                  stop();
                  setLegacy(true);
                }}
              >
                {t("gemini")}
              </button>
              <p className="fine-print">{t("geminiHelp")}</p>
            </section>
          </>
        )}
        <section className="panel transcript-panel">
          <div className="section-heading">
            <h2>
              {t("transcript")} · <bdi>{snapshot.cues.length}</bdi> {t("count")}
            </h2>
            <div className="button-row">
              <select
                aria-label={t("format")}
                value={exportFormat}
                onChange={(e) =>
                  setExportFormat(e.target.value as "srt" | "vtt")
                }
              >
                <option value="srt">SRT</option>
                <option value="vtt">VTT</option>
              </select>
              <button
                className="secondary-button"
                disabled={!snapshot.cues.some((c) => c.sourceText)}
                onClick={() => exportTrack("source")}
              >
                {t("exportSource")}
              </button>
              <button
                className="secondary-button"
                disabled={!snapshot.cues.some((c) => c.translatedText)}
                onClick={() => exportTrack("target")}
              >
                {t("exportTarget")}
              </button>
            </div>
          </div>
          <input
            className="caption-search"
            type="search"
            aria-label={t("search")}
            placeholder={t("search")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div className="cue-list">
            {cues.slice(-500).map((c) => (
              <article key={c.id}>
                <button
                  className="cue-time"
                  onClick={() => {
                    const time = c.sourceStartMs / 1000;
                    if (media.current) media.current.currentTime = time;
                    else setClock(c.sourceStartMs);
                  }}
                >
                  <bdi>
                    {timecode(c.sourceStartMs, true)} —{" "}
                    {timecode(c.sourceEndMs, true)}
                  </bdi>
                </button>
                <p dir="auto">{c.sourceText}</p>
                {c.translatedText && (
                  <p
                    dir={c.targetLanguage === "fa" ? "rtl" : "ltr"}
                    className="cue-target"
                  >
                    {c.translatedText}
                  </p>
                )}
                <button
                  className="text-button"
                  onClick={() => {
                    if(!navigator.clipboard){setError(safeError(new AppError("UNSUPPORTED")));return;}
                    void navigator.clipboard
                      .writeText(c.translatedText || c.sourceText)
                      .catch(() =>
                        setError(safeError(new AppError("UNSUPPORTED"))),
                      );
                  }}
                >
                  {t("copy")}
                </button>
              </article>
            ))}
          </div>
          {!snapshot.cues.length && <p className="fine-print">{t("empty")}</p>}
          {source === "captions" && (
            <p className="fine-print">{t("importTip")}</p>
          )}
        </section>
        <details className="panel diagnostics">
          <summary>{t("diagnostics")}</summary>
          <dl>
            {[
              [t("stt"), snapshot.activeStt || "—"],
              [t("translation"), snapshot.activeTranslation || "—"],
              [
                t("tts"),
                snapshot.ttsDisabled
                  ? t("noVoice")
                  : t(
                      options.tts === "browser"
                        ? "browserVoice"
                        : options.tts === "piper"
                          ? "piper"
                          : "noVoice",
                    ),
              ],
              [t("backlog"), snapshot.backlog],
              [t("drops"), snapshot.dropped],
              [
                t("lastSuccess"),
                snapshot.lastSuccessAt
                  ? new Date(snapshot.lastSuccessAt).toLocaleTimeString(
                      locale === "fa" ? "fa-IR" : "en-US",
                    )
                  : "—",
              ],
              [
                t("latency"),
                snapshot.latencyMs === null
                  ? "—"
                  : `${Math.round(snapshot.latencyMs)} ms`,
              ],
              [t("samples"), snapshot.latencySamples],
            ].map(([name, value]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>
                  <bdi>{value}</bdi>
                </dd>
              </div>
            ))}
          </dl>
          <p className="fine-print">{t("limitations")}</p>
          <button
            className="secondary-button"
            onClick={() =>
              download(
                JSON.stringify(
                  {
                    version: "2.0.0",
                    mode: options.mode,
                    source,
                    target: options.target,
                    status: snapshot.status,
                    activeStt: snapshot.activeStt,
                    activeTranslation: snapshot.activeTranslation,
                    ttsDisabled: snapshot.ttsDisabled,
                    errors: snapshot.errors,
                    processed: snapshot.processed,
                    dropped: snapshot.dropped,
                    backlog: snapshot.backlog,
                    latencyMs: snapshot.latencyMs,
                    latencySamples: snapshot.latencySamples,
                  },
                  null,
                  2,
                ),
                "livedub-diagnostics.txt",
              )
            }
          >
            {t("exportDiagnostics")}
          </button>
        </details>
      </main>
      <footer>
        <span>{t("privacy")}</span>
        <bdi>LiveDub vNext · 2.0</bdi>
      </footer>
    </div>
  );
}
