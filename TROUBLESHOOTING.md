# Troubleshooting LiveDub vNext

| Symptom | Action |
|---|---|
| UI starts with no keys/models | Expected. Import translated captions now, or explicitly set up local models / eligible Groq. No .env is required to render |
| Local engine missing | Python 3.11 x64 + setup-local explicit opt-ins, then restart server and Check installed models. No automatic downloads |
| Argos Persian download 403 / unclear license | Published links exist but terms/hash/size could not be verified here. Review upstream model terms; if unacceptable/inaccessible, use a licensed package or eligible Groq. Do not bypass regional access controls |
| Python DLL / CTranslate2 import error | Confirm x64 Python, py -3.11, pip check; Windows may need official Microsoft VC++ runtime. No compiler is automatically installed |
| No dependency wheel / pip failure | Installer stops rather than building with Visual Studio. Check supported Python 3.11 x64 and current upstream wheels; inspect terminal output and installed versions. Do not enable cloud to conceal a local setup error |
| CUDA error | LOCAL_DEVICE=cpu, restart. CPU is default. GPU setup/version compatibility is manual and untested |
| Argos missing source path | Default is en↔fa. Install a supported source→en package explicitly, inspect installed directions; pivot can reduce quality. Choose source transcription only while translation is unavailable |
| Imported captions cannot translate locally | Set actual source language. Auto/und has no audio for language detection; importing never invokes STT |
| Video plays but cannot prepare captions | Browser decodeAudioData may reject the container/codec even if HTML video can play it. Use browser-supported audio codec/media or import existing SRT/VTT. No transcoder/download is silently installed |
| Preparation fails on a long file | Limit 180 MB/30 minutes. Decode happens before playback and uses RAM. Split media externally or import captions for longer files |
| Tab capture unavailable | Use desktop Chrome/Edge, localhost, user gesture. Choose Browser Tab and Share tab audio. Window/system/self-tab rejected; mobile tab audio not promised |
| Capturing but silent | Start source speech, verify Share audio, check input meter and original player mute. After 15 seconds of no signal, a warning appears without stopping capture; it clears on signal |
| Caption timing wrong on YouTube tab | Source clock is unavailable. Adjust caption offset. Latency varies; no exact external-tab A/V sync is promised |
| Cloud mode has no output | Explicit cloud consent and verified-free account confirmation are required. Save key first, then Test connection. Auth test ≠ free-plan/inference proof |
| 401 / 403 / model / region | Check key/model/project/eligible jurisdiction. No repeated automatic retries of these failures. Switch only the affected stage or use local |
| 429 quota | Stage pauses, Retry-After retained. Wait or choose an installed local stage. Daily quota cannot be fixed by rapid retry. Account remaining quota is unknown |
| 5xx / timeout / offline | At most three attempts per selected engine, then stage pauses. Stop cancels waits/requests. Existing cues remain; retry when connectivity recovers |
| Translation failed mid-video | Source STT continues. Existing translations stay. For tab capture, stop then Translate pending cues, or retry stage for future cues |
| TTS fails / Persian browser voice absent | Voice stops once, captions continue. Subtitles need no voice. Install reviewed Piper voice or a matching browser voice and test it; explicit Retry/new session is needed |
| Remote browser voice denied | It may send translated text to a speech service. Allow cloud processing deliberately or use Piper/local browser voice |
| Original and translated audio overlap | Use headphones and original mute option in local player. Other tabs cannot be forcibly controlled. Muting the source video itself may also remove captured input |
| Floating window blocked | Click Floating captions directly, allow pop-out or use in-app panel. Without Document PiP, regular pop-out has no always-on-top guarantee |
| Session key vanished | Expected after server exit. Save again in website, or manually use .env for persistence. Clearing session override restores .env |
| Port occupied | Stop the other LiveDub/dev/preview instance; doctor never kills programs. Change distinct API_PORT/WEB_PORT and restart if needed |
| PowerShell blocks npm.ps1 | Use npm.cmd. Setup commands use a process-only policy, not a system policy change |

Run `npm run doctor` from the project root with dev/preview stopped. It does no cloud request or inference. Run `npm run doctor:local` only when you explicitly want installed-model inference. Provider CLI tests are explicit auth/model-list requests (`npm run doctor:providers -- groq|gemini`), read .env, and do not test webpage session keys in another process.

Stop clears active capture, queues, requests, playback and timers; preserves caption history for explicit export. Native picker may remain open: cancel it; a late acquired stream is stopped. Language/provider/source changes stop the previous session. Local seeks change the media clock and cancel stale voice; preparation is a separate full-file task, so its genuine absolute cues stay useful across seeks. PiP closes on Stop/source changes. No secret/transcript/PCM should appear in diagnostics; export only the manual safe report when asking for help.
