Historical pre-upgrade v1 report. NOT validation of vNext.

# LiveDub validation report

Final checks completed 2026-10-14 UTC / 2026-10-15 Asia/Tehran in a Linux build environment, Node 24.19.0 / npm 11.9.0. Windows PowerShell and the user's Chrome/Edge were unavailable. No provider keys, billing activation or inference requests were used.

| Check | Actual result | Evidence / boundary |
| --- | --- | --- |
| npm dependency installation | PASS / exit 0 | Actual npm install, lockfile included; Windows install remains a manual check. |
| npm run lint | PASS / exit 0 | ESLint 10; final `VALIDATION.log`. |
| npm run typecheck | PASS / exit 0 | Client/shared/server/tests checked; TypeScript strict. |
| npm run test | PASS / exit 0 | 61 tests in 9 files; pure math plus MOCK audio/browser/provider fixtures. |
| npm run build | PASS / exit 0 | Vite frontend + bundled worklet + TypeScript backend emit. |
| npm run validate | PASS / exit 0 | Final one-shot lint → typecheck → test → build; log retained. |
| npm run doctor | PASS / exit 0 | `.env.example` temporarily copied to ignored `.env`; keys absent, Piper optional/unconfigured. The temporary file was removed. `DOCTOR.log` retained. |
| npm run dev | PASS / REAL LOCAL HTTP | Actual root command; frontend HTML, Vite module transformation, proxy API health/capabilities, keyless setup response and hostile-Origin rejection. No browser audio test. `SMOKE-RESULTS.json`. |
| npm run preview | PASS / REAL LOCAL HTTP | Actual root command; compiled frontend assets and API on 8787, production CSP, setup and origin restrictions. No browser audio test. `SMOKE-RESULTS.json`. |
| Python speech worker syntax | PASS / exit 0 | Python py_compile only; not model/runtime synthesis. |
| PowerShell optional installer | NOT RUN | No PowerShell executable in build environment; opt-in model downloads were not authorized/executed as a default action. |
| Native browser UI/capture/audio hardware | NOT RUN | No usable user's desktop Chrome/Edge permission picker or audio device. UI behavior tested in jsdom; no claimed visual/browser PASS. |
| Real Gemini token/model/live speech | BLOCKED / NOT TESTED | No user key/account/model/region. Exact v1beta token constraints + constrained socket acceptance must be tested. See authentication caveat in PROVIDERS.md. |
| Real Groq STT/translation | BLOCKED / NOT TESTED | No user key or permitted free quota. API boundaries/status handling mocked. |
| Real browser Persian/English voice | NOT TESTED | Requires detected installed/remote voice and a successful user gesture test on the user's browser. |
| Real Piper synthesis / intelligibility | NOT TESTED | Runtime/models not installed or downloaded. Windows wheel and Persian voice researched, worker implemented. |
| Acoustic latency, quality, p95, longest session | NOT MEASURED | No invented values or benchmark PASS; real checklist supplied. |

## Covered automated behavior

- PCM clipping/NaN/endpoints/little-endian bytes; safe base64; stereo downmix and mismatch rejection.
- Fractional resampling continuity across arbitrary chunk boundaries at 16/32/44.1/48 kHz; above-Nyquist attenuation; exact 100 ms framing.
- Bounded silence preroll, energy segmentation, six-second speech cuts and cancellation/reset.
- Legal state transitions, stale generation invalidation, finite exponential retries, immediate cancellation and timestamp-related playback ordering.
- Stop during a native-picker promise; late tracks disposed; old Start result ignored after new Start; duplicate Start prevented; tracks released if output unlock fails before capture attachment.
- PCM playback queue flushing, immediate source Stop and stale pending decode invalidation.
- Actual setup-ack gating (mock socket), ephemeral constrained v1beta URL/config shape, real-format PCM parsing (fixture), quota mapping and WebSocket send-buffer protection.
- Missing key/setup page, separate UI/target languages, RTL/LTR, theme, checklist reopening, browser-voice unavailability; component recovery for permission, missing audio, model, region and quota failures.
- Full bilingual dictionaries and every stable actionable error code.
- Local Host/Origin/Fetch Metadata/CSRF checks, payload limits, rate limits, target/session cap validation, absence of permanent keys in capabilities/errors, provider HTTP status/Retry-After sanitization, separate STT→text translation calls and silent-STT suppression.

The first local launch used the tsx CLI, whose Unix-domain IPC socket was blocked by this environment. Root dev/doctor now use `node --import tsx` (and Node's native watch mode), which passed actual launch/doctor checks. Initial resampler tests revealed chunk-boundary differences; absolute output sample positions fixed this before the final PASS run. These are resolved issues, not unreported failures.

A complete implemented connector and successful mocks do not demonstrate that a provider accepts the current preview protocol or produces a useful dub. Real tests are explicitly pending. Review MANUAL-QA.md before using this with long videos. Nothing in this report guarantees zero charges if the user configures an actually billable provider account.
