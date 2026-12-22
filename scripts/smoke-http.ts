import { writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { request as httpRequest } from "node:http";
import { createApp } from "../server/src/app.js";
import { readConfig } from "../server/src/config/env.js";
async function port() {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("Loopback port unavailable");
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return address.port;
}
const apiPort = await port();
const webPort = await port();
const { app, stop } = createApp(
  readConfig({ API_PORT: String(apiPort), WEB_PORT: String(webPort) }),
  async () => {
    throw new Error("External request forbidden in HTTP smoke");
  },
  true,
);
const server = app.listen(apiPort, "127.0.0.1");
await new Promise<void>((resolve) => server.on("listening", resolve));
const base = `http://127.0.0.1:${apiPort}`;
const results: { name: string; status: "PASS"; kind: string }[] = [];
const check = (name: string, condition: boolean) => {
  if (!condition) throw new Error(name);
  results.push({ name, status: "PASS", kind: "real local HTTP; no inference" });
};
try {
  const health = await fetch(base + "/api/health");
  check(
    "Keyless API starts / v2 health",
    (await health.json()).version === "2.0.0",
  );
  const capResponse = await fetch(base + "/api/capabilities");
  const caps = await capResponse.json();
  check(
    "No keys configured; no automatic model/provider test",
    caps.credentials.every((c: { configured: boolean }) => !c.configured),
  );
  check(
    "API cache-control no-store",
    capResponse.headers.get("cache-control") === "no-store",
  );
  const root = await fetch(base);
  const html = await root.text();
  check("Production index serves LiveDub", html.includes("LiveDub"));
  check(
    "Production CSP permits local media blob and blocks inline scripts",
    !!root.headers
      .get("content-security-policy")
      ?.includes("media-src 'self' blob:") &&
      !root.headers
        .get("content-security-policy")
        ?.includes("script-src 'self' 'unsafe-inline'"),
  );
  const script = html.match(/src="([^"\s]+\.js)"/)?.[1];
  if (!script) throw new Error("Missing client bundle");
  const bundle = await (await fetch(base + script)).text();
  check(
    "Compiled workspace includes real media/caption pipeline",
    bundle.includes("stages/transcribe") && bundle.includes("stages/translate"),
  );
  const post = (
    path: string,
    body: unknown,
    csrf = caps.csrf,
    origin = `http://127.0.0.1:${webPort}`,
  ) =>
    fetch(base + "/api/" + path, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-LiveDub-CSRF": csrf,
        Origin: origin,
      },
      body: JSON.stringify(body),
    });
  const hostileStatus = await new Promise<number | undefined>(
    (resolve, reject) => {
      const req = httpRequest(
        base + "/api/capabilities",
        { headers: { Host: "evil.example" } },
        (res) => {
          res.resume();
          resolve(res.statusCode);
        },
      );
      req.on("error", reject);
      req.end();
    },
  );
  check("Host rebinding rejected", hostileStatus === 403);
  check(
    "Cross-site origin rejected",
    (
      await fetch(base + "/api/capabilities", {
        headers: { Origin: "https://evil.example" },
      })
    ).status === 403,
  );
  check(
    "Missing CSRF rejected",
    (await post("credentials/groq", { action: "remove" }, "")).status === 403,
  );
  const secret = "smoke-session-sentinel-DO-NOT-PERSIST";
  const save = await post("credentials/groq", {
    action: "save",
    key: secret,
    freeConfirmed: true,
  });
  check(
    "Session key accepted without echo",
    save.status === 200 && !(await save.text()).includes(secret),
  );
  const after = await (await fetch(base + "/api/capabilities")).text();
  check(
    "Capabilities and bundle redact session secret",
    !after.includes(secret) && !bundle.includes(secret),
  );
  await post("credentials/groq", { action: "remove" });
  check(
    "Cloud audio cannot run without explicit consent",
    (
      await post("stages/transcribe", {
        engine: "groq",
        pcm: Buffer.alloc(32000).toString("base64"),
      })
    ).status === 400,
  );
  const result = {
    at: new Date().toISOString(),
    node: process.version,
    platform: process.platform,
    results,
    realProviderInference: "NOT EXECUTED",
    windowsModels: "NOT EXECUTED",
    nativeBrowserCapture: "NOT EXECUTED",
  };
  writeFileSync("docs/SMOKE-RESULTS.json", JSON.stringify(result, null, 2));
  console.log(
    `${results.length} local HTTP checks PASS; no external provider/inference request made.`,
  );
} finally {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  stop();
}
