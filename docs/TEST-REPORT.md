# LiveDub vNext validation report

Environment: managed Linux x64, Node 24.19.0, npm 11.9.0, React 19.3.1, TypeScript 5.9.3, Vite 8.3.4, Vitest 4.1.11 / jsdom 27.4.0. Source upgraded from the uploaded v1 project; existing tests retained. No Windows session, microphone/speakers, native user tab picker or browser-control test surface was available. No API secret, model weight download or real external inference was used.

Final observed commands:

| Command | Expected | Observed / level |
|---|---|---|
| `npm run validate` | lint + TS client/server/scripts + tests + production build exit 0 | **PASS**, exit 0; **112 tests in 15 files** |
| `npm run lint` | No ESLint errors | PASS as part of validate |
| `npm run typecheck` | Strict client/server/script types | PASS as part of validate |
| `npm run test` | Existing and vNext regression tests | PASS: pure + realistic mocked audio/browser/worker/provider + Express integration |
| `npm run build` | Vite client and compiled Express/shared/scripts | PASS; main JS 349.92 kB / 110.00 kB gzip; CSS 25.10 kB / 6.01 kB gzip; worklet 2.38 kB |
| `npm run smoke` | Actual loopback server, no external requests | **PASS, 12 real HTTP checks**, production HTML/assets/CSP, Host/Origin/CSRF, session key save/redaction/remove, cloud consent; results in SMOKE-RESULTS.json |
| `npm run doctor` | Useful startup with no .env/key/models | **PASS**, exit 0; .env absent, optional local/Piper absent correctly reported, loopback ports available; no external request/inference |
| `python scripts/test-local-tools.py` | Opt-in, SHA/atomic file behavior, safe ZIP | **PASS, 7 stdlib tests**, tiny mocked byte downloads only; no model installation |
| `python -m py_compile scripts/local_worker.py scripts/download-models.py scripts/piper_worker.py` | Python syntax | PASS; not inference or Windows execution |
| `npm ls --depth=0` | Installed manifest dependencies consistent | PASS; no runtime npm dependency added |
| Final ZIP | Required source/lock/env example/scripts/docs; no node_modules/dist/env/models/venvs | Checked when packaging; no real credential present |

## Covered by pure/mocked tests

- SRT/VTT actual times/order, malformed/oversize/reversed rejection, safe markup export/render, RTL per line, source text explicitly labelled when untranslated.
- Media clock/offset lookup, local file chunk offsets, pause/seek/rate event caption behavior in jsdom, object URL cleanup. Real decoder/container support is not established.
- Overlap exact/suffix-prefix dedup and energy segmentation; existing resampler/downmix/PCM/worklet assumptions are exercised with numeric fixtures.
- Subtitles only never invokes TTS/player; Both voice failure stops voice once and continues subsequent STT/translated cues without tearing down capture.
- Translation failure preserves old translations and keeps STT while pausing the failing translator; import translation uses no STT and applies actual source override.
- Auto cloud-to-local STT fallback, no local-to-cloud without consent, manual provider lock, finite transient retries, quota cooldown, bounded audio queues, stale generation suppression/late picker track cleanup.
- Abortable Python JSON-line transport, partial response correlation, stderr redaction, child kill, pending-request cap and timeout. Real Python package imports/inference are not covered by these transport mocks.
- UI key masking/show/hide/clear, no browser credential storage, session override/env restore, connection-test auth/model metadata, 401/403/404/429/5xx sanitization, rate/body limits and no secret response echo.
- Document PiP user-gesture open, portal updates/direction, Stop/close cleanup and blocked fallback. Browser native always-on-top behavior is not covered by jsdom.
- Existing v1 capture/player/voice/Gemini/retry/security regression fixtures retained. Legacy Groq uses the new separate stage adapters rather than duplicated HTTP logic.

## Real checks NOT EXECUTED

| Feature | Status / why |
|---|---|
| Windows PowerShell setup / wheel compatibility | NOT EXECUTED; target OS unavailable; installers syntax reviewed, Python installer logic tested separately |
| Downloaded Whisper/Argos/Piper weights | NOT EXECUTED; explicit user download/terms opt-in required; no models bundled |
| Whisper speech / Argos real translation | NOT EXECUTED; optional packages/models absent; local self-test offered only on explicit action |
| Local CPU/GPU speed, accuracy, RAM/disk | NOT EXECUTED; no invented latency/benchmark or GPU use claim |
| Groq actual STT/translation/free entitlement/quota/region | NOT EXECUTED; no user's key/account supplied; mocked adapter and actual local HTTP only |
| Gemini Live Translate token/session inference | NOT EXECUTED; metadata/retained transport do not establish account acceptance |
| Persian/English Piper/browser voice intelligibility | NOT EXECUTED; no installed model/audio hardware/actual browser voices |
| Native Chrome/Edge capture / YouTube / Document PiP | NOT EXECUTED; no native target browser/control surface |
| Actual visual responsive UI QA / long lesson | NOT EXECUTED in a rendered native browser; React/jsdom checks cannot validate pixel layout, music/multiple speakers or long-session timing |

During development a file-decoding mock omitted `sampleRate`; that fixture was corrected after its meaningful failure. A Node fetch-based Host smoke attempt did not transmit the supplied Host override; the smoke now uses an actual raw Node HTTP request and confirms rejection. Earlier test failures were resolved; final validation has no failing test. These changes do not turn mocks into real inference evidence.

Models/routes are implemented and setup-gated, not advertised as proven production real-time translation. Persian Argos model license/publisher size/hash remain unverified; see LOCAL-MODELS.md. Browser file preparation is limited to 180 MB/30 minutes and may use substantial RAM. Other-tab clock synchronization is approximate. Use MANUAL-QA.md for the actual user-machine checks.
