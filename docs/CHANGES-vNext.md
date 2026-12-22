# vNext change map

The uploaded v1 source was compared against the existing project before edits. React/Vite/Express, worklet/DSP, playback, voices, Gemini constrained transport and Piper worker were reused. No runtime npm dependency was added; the existing lockfile pins the installed web tooling. Optional Python packages have a separate isolated opt-in installation.

| Files | Change / reason |
|---|---|
| `client/src/app/Workspace.tsx`, `main.tsx`, `styles/app.css`, `i18n/next.ts` | Caption-first bilingual console, independent mode/stage choices, cloud consent, local player, imports, timed display, search/copy/export, source/target direction, settings and diagnostic states |
| `client/src/features/captions/timeline.ts`, `CaptionView.tsx` | Genuine immutable-ish timed cue model, validated SRT/VTT, safe rendering/export, ordering/overlap dedup, active-media-clock lookup |
| `client/src/features/captions/coordinator.ts`, `policy.ts` | Per-stage adapters/fallback, bounded queues/retries/cooldown, generation cancellation, independent TTS degradation, file preparation/import-only path |
| `client/src/features/captions/FloatingCaptions.tsx` | Portal into user-gesture Document PiP or fallback pop-out; live updates and Stop/unmount cleanup |
| `client/src/features/captions/ProviderSettings.tsx` | Live stage matrix, masked keys, explicit save/test/remove, server-memory priority, local metadata/self-test |
| `client/src/audio/segmenter.ts`, `services/api.ts` | Optional live overlap while preserving v1 default; per-operation timeouts |
| `shared/pipeline.ts` | Narrow typed modes, providers, timed cues, capabilities and stage snapshots |
| `server/src/providers/credentials.ts` | Session-only overrides, .env fallback, safe authentication/model-list metadata |
| `server/src/providers/local.ts`, `scripts/local_worker.py` | Persistent JSON-line worker, 2-request cap, abort/timeout/child cleanup, local Whisper + Argos package-tokenizer/CT2 inference without lazy sentence-model download |
| `server/src/providers/stages.ts`, `wav.ts`, `groq.ts` | Separate timestamped Groq STT / contextual structured translation; old adapter now reuses them; WAV helper shared |
| `server/src/routes/pipeline.ts`, `app.ts`, `config/env.ts` | CSRF/Host/Origin-preserving staged routes, separate TTS, rate/body limits, redacted credentials/capabilities, blob-media CSP, production text default |
| `scripts/setup-local.ps1`, `setup-whisper.ps1`, `setup-argos.ps1`, `local-runtime.ps1`, `download-models.py`, `requirements-local.txt` | Explicit CPU/model downloads, pinned Whisper hashes, Argos uncertainty acknowledgement, progress/staging/CRC/direction checks |
| `scripts/setup-piper.ps1` | Optional fa or en voice; standalone vNext Piper does not require Groq |
| `scripts/doctor.ts`, `selftest-local.ts`, `smoke-providers.ts`, `smoke-http.ts`, package scripts | Keyless doctor, explicit local inference/auth checks, actual local HTTP smoke without external inference |
| New caption/workspace/API/local-worker tests + existing v1 tests | Timelines, security, cancellation, no-STT imports, TTS isolation, bounded queues/fallback/cooldown, local player events, PiP portal, credential redaction |
| README, Persian quick start, troubleshooting, docs | Current reproducible commands, status matrix, setup/license caveats, real/manual NOT EXECUTED boundaries |

Old fast dubbing console remains separately reachable, so a Gemini rolling transcript is never relabelled as timed captions. Caption history is session memory, retained across Stop/faults for deliberate export. Local STT files are prepared before playback; a seek updates the media clock/cancels voice without rerunning recognition. Cloud fallback is stage-specific and requires prior explicit source-data consent. Voice failure never tears down STT/caption processing.
