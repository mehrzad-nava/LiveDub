# Optional local inference

## Chosen route / explicit setup

The existing Node/Express app launches an isolated persistent Python worker. Faster-whisper and Argos both use CTranslate2, so this avoids introducing a second native binary/runtime and browser model cache. CPU INT8 is the default; no CUDA Toolkit, Visual Studio build tools, WSL, Docker, global FFmpeg or administrator installation is requested. PyAV is supplied by faster-whisper's dependencies. Windows CTranslate2 may require Microsoft's Visual C++ redistributable; use the official link from its installation documentation when a DLL import fails.

Research alternatives: whisper.cpp native Windows and Transformers.js WASM/WebGPU are viable but would add binary/model distribution or browser/GPU/cache complexity. No untested WebGPU option is exposed.

Prerequisites: Python 3.11 x64 with py launcher, Node LTS, internet for explicit setup, writable extracted project folder. Stop the server before installing/upgrading models. Files and venvs stay inside this project; no PATH/system settings are changed.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\setup-local.ps1 -AcceptDownloads -AcceptUnverifiedArgosMetadata
```

Separate installers:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\setup-whisper.ps1 -AcceptDownloads -Model base
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\setup-argos.ps1 -AcceptDownloads -AcceptUnverifiedArgosMetadata -SourceLanguages en,fa
```

Optional larger multilingual model:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\setup-whisper.ps1 -AcceptDownloads -Model small
```

Set `LOCAL_WHISPER_MODEL=models/whisper-small` in optional `.env` for small, then restart. Default paths need no `.env`: `.venv-local/Scripts/python.exe`, `models/whisper-base`, `models/argos`, CPU.

## Integrity, size and licenses

| Asset | Pinned revision/version | Published asset size | License/verification |
|---|---|---|---|
| faster-whisper | 1.2.1 | Dependency wheels vary | MIT code; Windows installation not tested here |
| CTranslate2 | 4.8.3 | Wheel varies | MIT code; Windows x64 wheels documented |
| Argos Translate | 1.11.0 | Dependency wheels vary | MIT code; **not evidence of model license** |
| CPU Torch | 2.8.0 from official CPU index | Wheel/dependencies vary | Explicit CPU distribution; large dependency for full Argos install |
| Systran faster-whisper-base | `ebe41f70d5b6dfa9166e2c581c45c9c0cfc57b66` | 147,882,941 bytes total four runtime assets (~148 MB) | Model card MIT, multilingual 99 including fa; pinned size/SHA256 checks |
| Systran faster-whisper-small | `536b0662742c02347bc0e980a01041f333bce120` | 486,212,372 bytes total (~486 MB) | Model card MIT, multilingual; pinned size/SHA256 checks |
| Argos en→fa / fa→en | v1.5 from index `ff90de60728f7c1338ff6b75974e4c89b2442d22` | **Publisher size unavailable/unverified** | **Model license/publisher hashes unverified**; explicit separate opt-in required |

Whisper asset hashes are in `scripts/download-models.py`, based on official repository metadata. Downloads show bytes/progress, reject hash/size mismatch, build a staging directory and install it by rename only after all files validate. Existing replacement directories are retained as `whisper-*.previous-*` for rollback. No failed partial file is treated as installed.

Argos official package links:

- https://argos-net.com/v1/translate-en_fa-1_5.argosmodel
- https://argos-net.com/v1/translate-fa_en-1_5.argosmodel

Archive HEAD requests were blocked with 403 in the research environment. The index lacks publisher SHA256 and explicit model-license metadata, and the upstream licensing issue includes Persian. The installer prints this uncertainty, requires `-AcceptUnverifiedArgosMetadata`, validates bounded ZIP expansion/CRC/no traversal or symlinks, installs via official package API, checks direction and records **download-generated local hashes**, not publisher verification. It does not redistribute any model. Review the upstream terms yourself before opting in. Do not assume MIT code implies MIT model weights. If download access or terms block this, local Persian translation remains setup-blocked until a suitable licensed package is supplied.

The full normal Argos dependency install is used for compatibility with official package/tokenizer/installation APIs, even though runtime translation avoids sentence detectors. Top-level versions are pinned; transitive pip dependencies are resolved and recorded after setup, not universally locked. The installer uses binary wheels only and fails with guidance rather than forcing a compiler when a dependency wheel is unavailable.

Disk/RAM/VRAM: no hardware benchmark or installed footprint measurement was made. Published model downloads above exclude all Python/CPU Torch/Argos wheels and installed language packages. Reserve several GB of disk as a **planning allowance**, verify actual free space and pip progress. CPU requires no GPU/VRAM. RAM usage varies with models, language pairs, and browser decode; a 30-minute stereo decoded waveform can be hundreds of MB before temporary processing arrays. These are planning considerations, not measured minimums or speed promises. Start with a short clear clip and base on the user's 16 GB desktop/24 GB laptop; benchmark before a long lesson.

## Offline execution and languages

`local_worker.py` receives JSON lines over stdin/stdout, never an exposed Python HTTP service. Express alone owns the loopback API. Models are local paths with `local_files_only=True`, `HF_HUB_OFFLINE=1` and `TRANSFORMERS_OFFLINE=1`. Runtime package enumeration never fetches Argos's index. Direct CTranslate2 uses installed Argos tokenizers, target prefixes and bounded cue text; it bypasses default Stanza/MiniSBD sentence detectors that can lazily download models. Runtime does not call default `argostranslate.translate`. Full dependency installation/download occurs only in opted-in setup.

Whisper transcribes source speech with actual segment times and language detection; it never claims its English translate task can produce Persian. No `.en` model is bundled or selected by these installers. Advanced custom model paths need their own language/metadata validation.

Default translation packages cover en↔fa. `-SourceLanguages en,fa,fr,de` requests verified directions from the pinned index, installing source→en when available; source→fa then pivots through English. Runtime discovers actual reachability to en/fa and shows it. Unknown/Auto caption imports need a manual source language; unsupported directions fail separately while preserving source cues. Pivot results and glossary placeholders may lose quality. Short captions and direct model tokenization can differ from full Argos paragraph translation.

## Honest checks / optional GPU

```powershell
npm run doctor
npm run doctor:local
```

Regular doctor performs no inference, cloud request or model download. The explicit local self-test loads Whisper with a silent two-second waveform and consumes lazy segments, then performs a short installed en→fa translation. This establishes runtime execution only. Do not infer accurate speech recognition, Persian fluency, GPU use or real-time latency from that test. Test real clips with measured sample sizes yourself. Settings provides the same explicit self-test.

CPU is the verified configuration of the code path, not a measured hardware result. Advanced `LOCAL_DEVICE=cuda` is an optional request and **NOT tested here**. Follow the exact faster-whisper/CTranslate2 release CUDA/cuDNN compatibility documentation; it can change and the upstream pages differ across versions. No GPU libraries are installed by these scripts. If CUDA fails, restore `LOCAL_DEVICE=cpu` and restart: this is the supported manual CPU fallback. Argos remains CPU. The app does not assume acceleration from the presence of an RTX card.

## Cleanup / rollback

Stop dev/preview first. Remove only optional local installations if no longer wanted:

```powershell
Remove-Item -Recurse -Force .\.venv-local
Remove-Item -Recurse -Force .\models\whisper-base
Remove-Item -Recurse -Force .\models\whisper-small
Remove-Item -Recurse -Force .\models\argos
Remove-Item -Recurse -Force .\models\downloads
```

Omit absent paths. This deletes downloaded local models, so keep any desired copies first. Piper's separate `.venv` and voice files are unaffected by these specific paths. Clear optional LOCAL/ARGOS env overrides and restart. A previous Whisper directory can be renamed back after removing/renaming the current directory with the app stopped. Incomplete `.whisper-*.installing` and `.partial` files can be deleted or left for an opted-in retry.
