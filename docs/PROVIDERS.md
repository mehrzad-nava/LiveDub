# Official sources / checked integration choices

Research date: 2026-10-14 UTC (2026-10-15 in Tehran). Metadata/documentation checks are not actual inference, entitlement, license certification, hardware benchmarks or a promise that an account can use a model. All runtime provider tests in the automated suite use mocks; external inference was not called.

| Choice | Authoritative source | Integration consequence |
|---|---|---|
| Groq multilingual speech | https://console.groq.com/docs/speech-to-text | Transcriptions, `whisper-large-v3-turbo`, WAV, verbose_json genuine segments; English-only audio translations endpoint not used for Persian |
| Groq production text model | https://console.groq.com/docs/models | Default `openai/gpt-oss-20b`; prior preview default removed; account model listing checked separately |
| Strict structured output | https://console.groq.com/docs/structured-outputs | GPT OSS strict JSON schema, exact cue IDs, required fields/additionalProperties false, output validation |
| Groq free limits | https://console.groq.com/docs/rate-limits | Current documented free tables differ by model/account; Whisper 20 RPM and GPT OSS 20b 30 RPM were checked. App uses conservative pacing/rate limits, retains Retry-After, reports remaining quota unknown |
| Groq data policies | https://console.groq.com/docs/your-data | Explicit cloud opt-in; users must review actual account retention/data settings |
| Faster-whisper | https://github.com/SYSTRAN/faster-whisper and https://pypi.org/project/faster-whisper/ | 1.2.1, CPU INT8, NumPy 16k, local-only model paths, consume lazy segments, actual timestamps, VAD |
| Whisper base | https://huggingface.co/Systran/faster-whisper-base | Multilingual 99 including fa, MIT model card; pinned asset metadata via HF repository API |
| Whisper small | https://huggingface.co/Systran/faster-whisper-small | Optional larger model, explicit install/config; no speed/quality benchmark performed |
| HF asset metadata | https://huggingface.co/api/models/Systran/faster-whisper-base?blobs=true and https://huggingface.co/api/models/Systran/faster-whisper-small?blobs=true | Immutable revisions, sizes and SHA256 stored in installer; no weights downloaded during development |
| CTranslate2 | https://opennmt.net/CTranslate2/installation.html and https://pypi.org/project/ctranslate2/ | 4.8.3 Windows x64 wheels; VC++ redistributable may be needed; optional GPU compatibility varies by release |
| CPU Torch wheels | https://download.pytorch.org/whl/cpu/torch/ | Python 3.11 Windows x64 CPU 2.8.0 wheel listed; runtime install itself NOT EXECUTED |
| Argos packages/APIs | https://github.com/argosopentech/argos-translate and https://argos-translate.readthedocs.io/en/latest/source/argostranslate.html | 1.11.0 package/tokenizer API; direct CT2 short-cue translation, metadata target_prefix, actual installed directed paths |
| Pinned Argos index | https://raw.githubusercontent.com/argosopentech/argospm-index/ff90de60728f7c1338ff6b75974e4c89b2442d22/index.json | en_fa/fa_en v1.5 listed; explicit source→en packages for pivots |
| Argos model license uncertainty | https://github.com/argosopentech/argos-translate/issues/507 | Persian model terms unresolved in metadata; publisher size/hash unverified; separate opt-in, no model redistribution |
| Piper runtime / voice | https://github.com/OHF-Voice/piper1-gpl and https://huggingface.co/rhasspy/piper-voices/blob/main/fa/fa_IR/amir/medium/MODEL_CARD | Existing worker retained; runtime GPL-3.0, review voice/data terms separately; optional fa/en installers |
| Browser capture | https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getDisplayMedia | Desktop user gesture + selected tab/audio, no arbitrary-site clock/DOM access |
| Floating captions | https://developer.mozilla.org/en-US/docs/Web/API/Document_Picture-in-Picture_API | User-initiated Document PiP or ordinary pop-out; native behavior NOT EXECUTED |
| Gemini optional fast path | https://ai.google.dev/gemini-api/docs/live-api/live-translate and https://ai.google.dev/api/models | Existing translation-specific `gemini-3.5-live-translate-preview` and constrained ephemeral transport; model listing is not Live API inference proof |

Evaluated and not exposed: whisper.cpp native distribution (https://github.com/ggml-org/whisper.cpp), Transformers.js browser WebGPU (https://huggingface.co/docs/transformers.js/main/guides/webgpu), OpenRouter free text (https://openrouter.ai/docs/api-reference/limits). Groq plus local models already supplies distinct subtitle routes; extra untested providers were not added.

Public research could read package/source/index metadata, but some raw/model API views failed in the search frontend and Argos archive HEAD requests returned 403. No model archives, API secrets or paid inference were used. Download-generated Argos hashes establish only a local integrity record; they cannot establish publisher authenticity or licensing. Installation scripts surface uncertainty rather than substituting fake caption results.
