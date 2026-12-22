import base64
import json
import os
import sys
from pathlib import Path

config = json.loads(sys.argv[1])
os.environ["ARGOS_PACKAGES_DIR"] = config["argos"]
os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["TRANSFORMERS_OFFLINE"] = "1"
import numpy as np
import ctranslate2
from faster_whisper import WhisperModel
from argostranslate import package

whisper = None
translators = {}
stt_verified = False
translation_verified = False

def packages():
    return package.get_installed_packages()

def route(source, target):
    queue = [(source, [])]
    visited = {source}
    while queue:
        current, path = queue.pop(0)
        if current == target:
            return path
        for pkg in packages():
            if pkg.from_code == current and pkg.to_code not in visited:
                visited.add(pkg.to_code)
                queue.append((pkg.to_code, path + [pkg]))
    raise ValueError("LANGUAGE")

def translate(text, source, target, glossary=""):
    protected = {}
    for index, line in enumerate(glossary.splitlines()[:40]):
        if "=" in line:
            name, value = [x.strip() for x in line.split("=", 1)]
            if name and value and name in text:
                token = f"GLOSSARYTOKEN{index}"
                text = text.replace(name, token)
                protected[token] = value
    for pkg in route(source, target):
        name = str(pkg.package_path)
        if name not in translators:
            translators[name] = ctranslate2.Translator(str(pkg.package_path / "model"), device="cpu", compute_type="int8", inter_threads=1, intra_threads=4)
        encoded = pkg.tokenizer.encode(text)
        prefix = [[pkg.target_prefix]] if pkg.target_prefix else None
        output = translators[name].translate_batch([encoded], target_prefix=prefix, replace_unknowns=True, max_batch_size=32, batch_type="tokens", beam_size=4, num_hypotheses=1, length_penalty=0.2, max_decoding_length=512)[0]
        text = pkg.tokenizer.decode(output.hypotheses[0])
        if pkg.target_prefix and text.startswith(pkg.target_prefix):
            text = text[len(pkg.target_prefix):]
        text = text.strip()
        if not text:
            raise ValueError("SETUP")
    for token, value in protected.items():
        text = text.replace(token, value)
    return text

def get_whisper():
    global whisper
    if whisper is None:
        if not (Path(config["whisper"]) / "model.bin").is_file():
            raise ValueError("SETUP")
        whisper = WhisperModel(config["whisper"], device=config.get("device", "cpu"), compute_type="int8", cpu_threads=4, num_workers=1, local_files_only=True)
    return whisper

def status():
    pairs = []
    languages = set()
    for pkg in packages():
        languages.add(pkg.from_code)
        languages.add(pkg.to_code)
    for source in languages:
        for target in ("fa", "en"):
            if source == target:
                continue
            try:
                route(source, target)
                pairs.append({"from": source, "to": target})
            except ValueError:
                pass
    installed = (Path(config["whisper"]) / "model.bin").is_file()
    return {"runtime": True, "sttInstalled": installed, "sttVerified": stt_verified, "translationVerified": translation_verified, "directions": pairs, "model": Path(config["whisper"]).name if installed else None}

def handle(request):
    global stt_verified, translation_verified
    action = request["action"]
    if action == "info":
        return status()
    if action == "selftest":
        if (Path(config["whisper"]) / "model.bin").is_file():
            segments, _ = get_whisper().transcribe(np.zeros(32000, dtype=np.float32), language="en", task="transcribe", vad_filter=True)
            list(segments)
            stt_verified = True
        if any(pkg.from_code == "en" and pkg.to_code == "fa" for pkg in packages()):
            result = translate("Hello", "en", "fa")
            translation_verified = bool(result) and result != "Hello"
        return status()
    if action == "transcribe":
        audio = np.frombuffer(base64.b64decode(request["pcm"], validate=True), dtype="<i2").astype(np.float32) / 32768.0
        language = request.get("language", "auto")
        segments, info = get_whisper().transcribe(audio, language=None if language == "auto" else language, task="transcribe", beam_size=5, condition_on_previous_text=False, vad_filter=True, vad_parameters={"min_silence_duration_ms": 500}, word_timestamps=True)
        result = [{"startMs": s.start * 1000, "endMs": s.end * 1000, "text": s.text.strip(), "language": info.language} for s in segments if s.no_speech_prob < .8 and s.text.strip()]
        stt_verified = True
        return result
    if action == "translate":
        result = []
        for cue in request["cues"]:
            source = cue.get("language", "und")
            if source == "auto" or source == "und":
                raise ValueError("LANGUAGE")
            result.append({"id": cue["id"], "text": translate(cue["text"], source, request["target"], request.get("glossary", ""))})
        translation_verified = True
        return result
    raise ValueError("SETUP")

for line in sys.stdin:
    request = {}
    try:
        request = json.loads(line)
        print(json.dumps({"id": request["id"], "data": handle(request)}, ensure_ascii=False), flush=True)
    except Exception as error:
        code = "LANGUAGE" if str(error) == "LANGUAGE" else "SETUP"
        print(json.dumps({"id": request.get("id", 0), "error": code}), flush=True)
