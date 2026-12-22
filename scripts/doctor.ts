import "dotenv/config";
import { createServer } from "node:net";
import { existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { LocalRuntime, localConfig } from "../server/src/providers/local.js";
import { readConfig, providers } from "../server/src/config/env.js";
const config = readConfig();
let failed = false;
const report = (name: string, ok: boolean, detail: string) => {
  console.log(`${ok ? "OK" : "CHECK"} ${name}: ${detail}`);
  if (!ok) failed = true;
};
const [major, minor] = process.versions.node.split(".").map(Number);
report(
  "Node",
  major > 22 || (major === 22 && minor >= 12),
  `${process.versions.node}; use Node 24 LTS or a supported LTS >=22.12`,
);
console.log(
  `.env: ${existsSync(".env") ? "present" : "absent (optional)"}; keys may also be saved in the running website/server session.`,
);
report(
  "Configuration",
  !config.invalid,
  config.invalid
    ? "Check ports, booleans, translation model and 1–30 minute cap."
    : "Valid shape; provider access is NOT TESTED.",
);
for (const p of providers(config))
  console.log(
    `PROVIDER ${p.id}: ${p.reason}; ${p.languages.join(",") || "no voice models"}`,
  );
for (const [name, port] of [
  ["WEB", config.webPort],
  ["API", config.apiPort],
] as const) {
  const available = await new Promise<boolean>((resolve) => {
    const server = createServer();
    server.once("error", () => resolve(false));
    server.listen(port, "127.0.0.1", () => server.close(() => resolve(true)));
  });
  report(
    `${name} port ${port}`,
    available,
    available
      ? "Available on loopback."
      : "Occupied; stop your running LiveDub or choose another port.",
  );
}
for (const [name, value] of [
  ["Gemini key", config.geminiKey],
  ["Groq key", config.groqKey],
] as const)
  console.log(
    `${name}: ${value ? "present (redacted; validity untested)" : "absent; optional until that engine is used"}`,
  );
if (config.python) {
  const result = spawnSync(
    config.python,
    ["-c", 'from piper import PiperVoice; print("PIPER_IMPORT_OK")'],
    { timeout: 15000, encoding: "utf8", windowsHide: true },
  );
  report(
    "Piper Python",
    result.status === 0 && result.stdout.includes("PIPER_IMPORT_OK"),
    "Optional runtime import check; no audio or models downloaded.",
  );
  for (const [lang, path] of Object.entries(config.models)) {
    let valid: boolean;
    try {
      const model = JSON.parse(readFileSync(`${path}.json`, "utf8")) as {
        language?: { code?: string };
        audio?: { sample_rate?: number };
      };
      valid =
        existsSync(path!) &&
        !!model.audio?.sample_rate &&
        model.language?.code?.split("_")[0] === lang;
    } catch {
      valid = false;
    }
    report(
      `Piper ${lang}`,
      valid,
      "ONNX plus matching .onnx.json and language must exist.",
    );
  }
} else console.log("Piper: not configured (optional).");
const runtime = new LocalRuntime(localConfig());
if (runtime.status().configured) {
  const status = await runtime.probe(new AbortController().signal);
  console.log("LOCAL metadata:", JSON.stringify(status));
  runtime.stop();
  report(
    "Local worker",
    status.runtime,
    "Import/installed-asset metadata only; real inference NOT tested.",
  );
} else
  console.log(
    "LOCAL: optional runtime not installed; run setup-local.ps1 only after reviewing download/license opt-ins.",
  );
console.log(
  "BROWSER: use desktop Chrome/Edge over localhost; tab audio requires a user-selected tab and Share audio. Native picker/PiP/voices cannot be verified by this CLI.",
);
console.log(
  "No external API requests were made. Region, free plan, real tab capture and audible translation remain user checks.",
);
process.exitCode = failed ? 1 : 0;
