import base64
import io
import json
import sys
import wave
from piper import PiperVoice

models = json.loads(sys.argv[1])
voices = {}
for line in sys.stdin:
    try:
        request = json.loads(line)
        target = request["target"]
        if target not in voices:
            voices[target] = PiperVoice.load(models[target])
        memory = io.BytesIO()
        with wave.open(memory, "wb") as output:
            voices[target].synthesize_wav(request["text"], output)
        print(json.dumps({"audio": base64.b64encode(memory.getvalue()).decode("ascii")}), flush=True)
    except Exception:
        print(json.dumps({"error": True}), flush=True)
