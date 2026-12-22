# Capability matrix / validation level

Legend: **VERIFIED IN ENVIRONMENT** = listed automated/pure/mock/local HTTP checks only; **IMPLEMENTED BUT NOT REAL-TESTED** = genuine adapter/UI code, no real media/model/provider result verified; **REQUIRES USER SETUP** = models, voices or eligible keys needed; **UNSUPPORTED** = not exposed as operational.

| Source | Output | STT / translation / voice | Status |
|---|---|---|---|
| Imported target SRT/VTT | Subtitles | No provider | Parsing, escaping, RTL, timing, React local-player clock/seek/rate, export VERIFIED IN ENVIRONMENT (pure/jsdom). Native browser playback NOT REAL-TESTED |
| Imported source SRT/VTT | Subtitles | Argos or Groq; no STT/TTS | Batch/no-STT lifecycle VERIFIED with mocks; real translation REQUIRES USER SETUP / NOT REAL-TESTED |
| Local video/audio | Subtitles | Whisper + Argos; no keys | Decoding/chunk timestamp pipeline VERIFIED with mocked AudioContext; real codecs/local inference REQUIRES USER SETUP / NOT REAL-TESTED |
| Local video/audio | Subtitles | Groq Whisper + GPT OSS text | Consent/stage adapters VERIFIED with mocks; eligible free key required; NOT REAL-TESTED |
| Chrome/Edge video tab | Subtitles | Whisper + Argos or Groq stages | Capture reuse, queue/cancel/fallback VERIFIED with mocks; native capture/model/provider NOT REAL-TESTED |
| Local video + prepared/imported target cues | Dub / Both | Browser fa/en voice or Piper | Timeline and independent TTS lifecycle VERIFIED with mocks; matching voice/test or separate Piper install required; audible output NOT REAL-TESTED |
| Chrome/Edge video tab | Dub / Both | Any installed/consented STT/translation + Browser/Piper | TTS failure continues subtitles VERIFIED with mocks; real latency/audio NOT REAL-TESTED |
| Chrome/Edge video tab | Optional fast Dub | Gemini Live Translate | Retained v1 constrained-token transport; eligible key/model needed; actual provider/capture NOT REAL-TESTED; no timed subtitle claim |
| Imported source cues without media | Subtitles | Argos/Groq | Timeline scrubber and translation; no automatic audio playback clock |
| Imported target cues without media | Dub | No media playback clock | UNSUPPORTED as autonomous dubbing; attach local media for voice scheduling |
| Arbitrary YouTube URL/private captions | Any | Automatic extraction | UNSUPPORTED; normal cross-origin app cannot read source clock/DOM/captions |
| Mobile tab/system/window capture | Any | getDisplayMedia tab audio | UNSUPPORTED; local/import tools remain conditional on browser codecs |
| Browser WebGPU / OpenRouter | Any | Not integrated | UNSUPPORTED; evaluated, not offered as operational |

## Stage capabilities

| Stage | Current implementation | Languages / prerequisites | Validation / latency |
|---|---|---|---|
| Local STT | faster-whisper 1.2.1, CT2 4.8.3, CPU INT8 | Explicit multilingual base/small install; model card 99 languages including fa | Configured assets/import metadata distinct from explicit self-test. Actual accuracy/CPU latency unknown |
| Online STT | Groq `whisper-large-v3-turbo`, verbose_json actual segments | Eligible free key, confirmed plan, explicit cloud consent, supported source codes | Auth/model-list test distinct from real inference. Chunked network latency; measured session samples only |
| Local translation | Installed Argos package tokenizer + CT2, directed paths | en↔fa default; explicit source→en packages for pivots | Model terms/metadata blocker; real quality unknown; CPU batch latency |
| Online translation | Groq `openai/gpt-oss-20b`, strict JSON IDs | Eligible free account/model, cloud consent; bounded context/glossary | Schema mock-tested; real Persian terminology unknown; network batch latency |
| Local TTS | Piper existing worker | Python runtime + matching fa/en ONNX/JSON | No Groq dependency in vNext; model presence ≠ audible verification |
| Browser TTS | SpeechSynthesis matching fa/en | Available voice and audible user test; remote voice requires consent | Browser-reported localService only; no invented PCM meter/latency |
| Integrated fast dubbing | Gemini preview Live Translate | Project/model/token access, eligible account | Real account/API acceptance NOT EXECUTED |

A nonempty key never means verified inference or free billing. A model.bin never means good transcription. UI shows configured/auth-tested/self-test flags separately. Quota remaining is unknown. Automatic cloud fallback requires consent; provider choices can be locked per stage. No paid fallback exists. Existing translated captions survive STT/translation/TTS faults.
