# LiveDub vNext 2.0

> [!NOTE]
> **Experimental / Vibe-Coded Project:** This repository is a **completely vibe-coded (AI-generated) experimental project**, created purely for testing ideas, prototyping real-time subtitle/dubbing pipelines, and exploring AI-assisted development workflows. It is **not** a hand-crafted or production-ready codebase.

A personal localhost app for understanding educational media in Persian or English. The existing React/TypeScript/Vite/Express application is extended in place. Subtitles are independent of dubbing, Gemini, and voice installation.

**Validation boundary:** automated caption/lifecycle/security tests and actual loopback HTTP smoke checks passed in Linux. Windows setup, model inference, real cloud calls, native Chrome/Edge capture, PiP, and audible voices have NOT been executed end-to-end. Implemented does not mean measured translation quality or real-time performance. See [test report](docs/TEST-REPORT.md), [capabilities](docs/CAPABILITIES.md), and [manual QA](docs/MANUAL-QA.md).

## Start on Windows

Install Node 24 LTS (or supported Node >=22.12), then clone the repository and run from the project root:

```powershell
git clone https://github.com/mehrzad-nava/LiveDub.git
Set-Location .\LiveDub
npm install
npm run doctor
npm run dev
```

Open http://127.0.0.1:5173 in desktop Chrome/Edge. No `.env`, API key, Google account, or Python is required to start the UI. Imported target captions can immediately be displayed/exported without any provider. Speech recognition and translation require installed local models or an eligible Groq account. If PowerShell blocks `npm.ps1`, use `npm.cmd` in place of `npm`; no system policy change is needed.

## Keyless local subtitles

Install official Python **3.11 x64 with the py launcher**. Stop the app while installing. Read [local models and licenses](docs/LOCAL-MODELS.md) before opting in. The Whisper base assets are approximately 148 MB; Python/CPU Torch/Argos dependencies and language packages add substantial disk use. No model weights are bundled in this repository.

**Blocker to review:** the official Argos en→fa/fa→en package URLs are listed, but Persian model license, publisher size, and publisher hash could not be verified. Code licensing does not establish model licensing. The installer therefore requires a separate acknowledgement; it does not describe these archives as publisher-verified. If those terms are unacceptable, use already licensed local packages or an eligible online provider.

After review, this explicit one-command installation downloads the CPU runtime, multilingual Whisper base, and Argos en↔fa packages:

```powershell
py -3.11 --version
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\setup-local.ps1 -AcceptDownloads -AcceptUnverifiedArgosMetadata
npm run doctor
npm run doctor:local
npm run dev
```

`doctor:local` explicitly runs local inference (silence through Whisper and a short en→fa translation); ordinary `doctor` only checks imports/installed metadata. Neither downloads models. Self-test is a connectivity/runtime check, not an accuracy benchmark.

In the website:

1. Set **Subtitles only**, target Persian or English, and both STT/Translation to **Local models** (or Auto local preferred). Leave cloud consent unchecked.
2. Open a local educational video/audio file. Click **Prepare local captions**, wait for preparation, then use **Play**. Captions follow the media timeline.
3. If reliable SRT/VTT exists, import source captions instead, set the actual source language and translate. This skips STT entirely. You can also import a translated track.
4. For another video tab, click **Start tab captions**, choose the browser tab and enable **Share tab audio**. Keep LiveDub open; start source speech after sharing.

Only en↔fa is installed by default. For other sources, explicitly install supported source→en packages; the app discovers actual directed/pivot paths. Example:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\setup-argos.ps1 -AcceptDownloads -AcceptUnverifiedArgosMetadata -SourceLanguages en,fa,fr,de
```

Unavailable paths produce an actionable translation error while source captions continue. Argos is less fluent than a strong LLM, and pivot translation may lose meaning. No language coverage or speed is guaranteed.

## Optional Groq online subtitles

Create your own legitimately accessible Groq free account/key at https://console.groq.com/keys. Verify account free-plan eligibility and disabled billing yourself. Never paste a secret into chat.

Open **Settings → Providers / API keys**, paste the Groq key, confirm the account settings, and **Save for running server session**. **Test connection** only checks authentication/model listing; it does not prove free eligibility or actual inference. Choose Groq for STT/Translation, select Subtitles, and explicitly check the cloud consent box. Audio chunks/text will leave your computer. Gemini and TTS remain optional.

Alternatively, manually create `.env`:

```powershell
Copy-Item .env.example .env
notepad .env
```

```dotenv
GROQ_API_KEY=enter_your_own_key_locally
GROQ_FREE_TIER_CONFIRMED=true
GROQ_TRANSLATION_MODEL=openai/gpt-oss-20b
```

Restart after environment changes. The adapter uses `whisper-large-v3-turbo` transcription with genuine segment timestamps, then structured ID-preserving text translation. It does not misuse Whisper's English-only audio translation endpoint for Persian. Account limits/model availability/region access can change. The app has no paid fallback or credit-card flow.

UI credentials override `.env`, stay only in server process memory, and clear on server exit. Clearing the UI override restores `.env`; it does not delete a manually stored key. A typed key is necessarily visible to the running page and developer tools. It is never saved to browser storage, a URL, source, diagnostics or a file by this app. Polling capabilities never tests keys automatically.

## Optional dubbing

Choose **Dubbing only** or **Dubbing + subtitles**. They share the same STT/translation results. A TTS failure stops voice, shows a notice, and leaves captions/capture running. Voice remains disabled until an explicit Retry/new session. Dubbing is not lip-synchronized and can lag or overlap original audio.

For **Browser voice**, choose a matching fa/en voice and run the audible voice test in Settings. Persian is not assumed to exist. A voice reported as remote requires cloud consent; `localService` is the browser's report, not independently verified network behavior.

For **Piper**, review runtime GPL-3.0 and the chosen voice card, install Python 3.11 x64, and explicitly opt in:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\setup-piper.ps1 -AcceptModelLicense -Voice fa_IR-amir-medium
```

Optional English voice (review its own dataset/model terms):

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\setup-piper.ps1 -AcceptModelLicense -Voice en_US-lessac-medium
```

Create `.env` only if needed and add:

```dotenv
PIPER_PYTHON=.venv/Scripts/python.exe
PIPER_FA_MODEL=models/fa_IR-amir-medium.onnx
PIPER_EN_MODEL=models/en_US-lessac-medium.onnx
```

Configure only installed models. Run doctor and restart. Standalone vNext Piper does not require Groq. It can be combined with Whisper/Argos for local dubbing after installation; real audible output remains untested here.

Gemini Live Translate remains in **Settings → Optional Gemini fast dubbing** after enabling the cloud consent checkbox, as the existing separate tab speech-to-speech console, with constrained one-use ephemeral authentication. It is never required for subtitles. Its rolling transcript is not a timed subtitle track. Stop its session before returning to the new workspace.

## Media, captions and limits

- A user-chosen local object URL stays local. Decoded mono PCM chunks pass through selected stages; the whole file is not automatically uploaded. Preparation uses browser `decodeAudioData`, up to 180 MB/30 minutes, and can have a large RAM peak. Some playable video containers cannot be decoded for preparation: import captions or use a compatible media file. Longer files can play with imported captions.
- File preparation happens before playback. It preserves actual model/track timestamps, with 12-second windows and 400 ms overlap. Playback, pause, seek and rate events update captions/cancel stale voice. Captions do not require rerunning recognition after a seek. Partial final input below 0.5 seconds is skipped.
- Tab capture reuses the existing worklet/DSP. Energy segmentation has a 6-second maximum, 200 ms overlap and 600 ms quiet tail; music can trigger it. Audio older than 1 second at receipt or queued beyond 18 seconds is dropped. Two pending chunks plus one active STT request prevent unbounded backlog. Tab sessions default to 10 minutes (`SESSION_CAP_MINUTES`, maximum 30).
- Another site's video clock/captions/DOM are unavailable. Live tab caption timing is approximate with a nominal six-second buffer plus measured processing time and user offset; it may need adjustment. No generic YouTube URL subtitle extraction, scraping, DRM/CORS bypass or extension is implemented.
- Genuine final cues contain source times/text/languages/provider/generation; confidence is included only if actually provided. Only stabilized cues are translated. Bounded neighboring context and a session glossary help technical terminology. Offline glossary token protection is best effort.
- Source, target or bilingual captions have separate line direction, size/line-height/opacity/line limits, visibility, search, cue copy and separate SRT/VTT export. Missing translation is explicitly labelled as source text. Text is rendered without HTML injection. Tracks are limited to 5 MiB/10,000 cues; only nonempty final text is exported. Memory tracks are bounded to the latest 10,000 cues; transcript UI shows the latest 500 matching cues.
- Floating captions use Document Picture-in-Picture from a user gesture where supported, otherwise a regular pop-out without always-on-top guarantees. Stop, source changes and unmount close the window. This does not inject into the source website.

## Recovery, privacy and verification

STT, translation and TTS fail independently. Authentication/region/model/quota errors are not repeatedly retried. Network/5xx/timeouts use at most three attempts per selected engine with jitter and cancellation. Quota Retry-After pauses that stage before explicit retry. Auto mode can use local/cloud alternatives only within consent; manual choices remain locked. Previously translated cues survive failures and Stop. Retry of pending imported/failed translations does not rerun STT.

API listens only on 127.0.0.1, restricts Host/Origin/Fetch Metadata, requires CSRF on POST, rate-limits secret/stage routes, redacts errors, limits bodies and disables API caching. The compiled CSP allows local blob media. Local malicious software is outside this localhost protection boundary. Do not publish this personal app or expose ports.

No recording, transcript retention, analytics or diagnostics upload occurs automatically. Only UI locale/theme are in localStorage; keys/captions/glossary are session memory. Safe diagnostics exclude keys, transcripts, filenames, URLs and PCM. Export is explicit user retention. Groq/Google/browser remote voices have their own data terms.

```powershell
npm run validate
npm run smoke
npm run doctor
```

Explicit optional checks:

```powershell
npm run doctor:local
npm run doctor:providers -- groq
npm run doctor:providers -- gemini
py -3.11 scripts/test-local-tools.py
```

The provider CLI reads your manually supplied `.env` and checks model listing only. Website session keys are not visible to that separate process. Optional installer tests use mocked tiny downloads, not actual models.

For compiled localhost mode:

```powershell
npm run build
npm run preview
```

Open http://127.0.0.1:8787. Run from the project root; rebuild before preview. `dist`, dependencies, venvs, models and real `.env` are excluded from delivery.

Main additions are `client/src/app/Workspace.tsx`, `features/captions/`, `shared/pipeline.ts`, `server/src/routes/pipeline.ts`, `providers/{credentials,local,stages}.ts`, and `scripts/{local_worker.py,download-models.py,setup-*.ps1}`. Existing capture/DSP/player/Gemini/Piper and v1 regression tests are retained. No runtime npm dependency was added. Optional Python versions are pinned at the top level; transitive pip packages are recorded in `.venv-local/installed-versions.txt` after install, and are not a universal cross-platform lock.

Read [Persian first run](QUICKSTART-fa.md), [troubleshooting](TROUBLESHOOTING.md), [source references](docs/PROVIDERS.md) and [upgrade details](docs/CHANGES-vNext.md).
