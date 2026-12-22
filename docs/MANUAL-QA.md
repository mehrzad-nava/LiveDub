# Real / Windows QA — NOT EXECUTED

Every row below is **NOT EXECUTED** until tested with actual media, models, browser and account. Pure/jsdom tests, simulated capture and mock upstream JSON do not prove speech accuracy or audible dubbing. Test only media you may process and legitimate eligible free accounts; no billing escalation or regional bypass.

| Check | Expected behavior / record actual observation |
|---|---|
| Clean keyless install | npm install + doctor + dev without .env; useful source/mode settings and imported target captions work; speech stages correctly need setup |
| Local setup | Python 3.11 x64, explicit download/license opt-ins, progress/hashes, dependency compatibility, real local self-test. Record downloaded/installed disk footprint |
| Offline after setup | Block network deliberately; local Whisper/Argos and Piper continue; no HF/Argos lazy download starts |
| Local CPU benchmark | Base then optional small; at least 20 representative measured chunks, RAM/CPU, processing median/p95, accuracy, longest file/session, drops. No benchmark promised |
| Optional GPU | Only after manual compatible CUDA/cuDNN setup; verify actual execution/performance. Restore CPU if unavailable; do not assume from GPU name |
| Clear multilingual lessons | English→fa, Persian→en and supported other source→en→fa; inspect names/numbers/formulas/code, missing paths and pivot quality |
| Local media/codec | Video/audio object URL stays local, prepare genuine timestamps, then Play; decode failures actionable, import captions instead; no whole-file cloud upload |
| Pause / seek / speed | Captions follow currentTime in both directions; silence voice on pause/seek, replay correct cue after Play, speed changes cancel stale speech, no previous-position captions |
| Existing source captions | Source SRT/VTT import then translation, manual source language, no STT requests; target import overlay and independent exports preserve times |
| Long lesson | Preparation limit 180 MB/30 minutes; longer file plays with imported captions. History latest 10k cues and UI latest 500 matching cues remain responsive |
| Native tab capture | Desktop Chrome/Edge, another video tab, Share tab audio; actual input signal; wrong window/system/self-tab rejected; mobile not advertised |
| Picker denial / late stream | Cancel returns usable idle, Stop during picker; late acquired tracks close promptly |
| Quiet / source ended | Paused source remains live, no-signal warning after 15 seconds, signal clears it; source closure/end sharing cleans all tracks |
| Live caption timing | External source clock unavailable; try offset against different processing latencies, rapid speech and background tabs; record delay/drop limitations |
| Subtitles only | No SpeechSynthesis/Piper/Gemini request; fa/en target captions continue without TTS |
| TTS failure | Trigger safely via missing/mismatched voice; Both stops voice once, visibly warns, caption/capture continues; no automatic restart |
| Browser voice | Matching fa/en available, audible user test, localService label; remote voice requires consent; volume/cancel works |
| Piper | Explicit model-card opt-in and actual fa/en install, correct ONNX/JSON, no Groq key needed; intelligible speech, no saved WAV, cancel kills pending worker |
| Local voice playback | Prepared/imported translated cues drive voice on local timeline; speech may lag/overlap and is not lip sync |
| Groq | Eligible free key saved in UI; Test only auth/model listing; actual STT timestamps/translation tested separately; account model/free/quota/region genuinely checked |
| Gemini optional | Actual constrained token/session acceptance and speech in legacy fast path; rolling text never called timed subtitles |
| Stage fallback | Manual stays locked; Auto switches only failed stage within available/consented routes; local→cloud never without opt-in |
| Translation error | Existing translations preserved, STT continues; Retry future stage or stop/translate pending cues without duplicate STT |
| Quota/network | 429 waits Retry-After and preserves old cues; auth/model/region does not retry endlessly; 5xx/offline uses finite cancellable backoff |
| Keys | Save/test/remove, env/session priority, exit clears ephemeral key, no raw keys in responses/bundle/storage/logs/diagnostics; webpage/DevTools visibility honestly stated |
| Document PiP | Gesture opens, genuine cue changes update, independent line directions, close/Stop/unmount; fallback pop-out has no always-on-top claim |
| Stop / repeated lifecycle | 10+ starts/stops/source changes while respecting rate limits; immediate silence/cancel, no stale results after new source or late decode |
| Privacy / sharing | No recording/retention automatically, deliberate text export only; no video frames, filename/URL/PCM/secret in safe diagnostics |
| UI/accessibility | 1366×768, 390 px, Persian/English, dark/light, focus/labels, no clipped controls; inspect actual rendered layout and readable Persian |
| Original audio / headphones | Local original mute independent from preparation; other tab suppression browser-dependent; source-player mute may remove captured signal |

Record versions (Windows, browser, Node/Python), model/package IDs, actual source/target, sample count, wall processing time and observed errors. Avoid putting private transcripts, keys, tokens or source URLs into shared diagnostics. Displayed processing latency is software STT+translation elapsed time, not acoustic latency or exact source/video synchronization.

| Route / target | Windows/browser | Samples | CPU/RAM/disk | Processing median/p95 | Caption accuracy / voice intelligibility | Status |
|---|---|---|---|---|---|---|
| Whisper base + Argos / fa | — | 0 | Not measured | Not measured | Not tested | NOT EXECUTED |
| Whisper small + Argos / en | — | 0 | Not measured | Not measured | Not tested | NOT EXECUTED |
| Groq / fa-en | — | 0 | Not measured | Not measured | Not tested | NOT EXECUTED |
| Piper / fa-en | — | 0 | Not measured | Not measured | Not tested | NOT EXECUTED |
| Gemini fast / fa-en | — | 0 | Not measured | Not measured | Not tested | NOT EXECUTED |
