import { existsSync } from "node:fs";
import express, { type ErrorRequestHandler } from "express";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { resolve } from "node:path";
import { AppError, safeError } from "../../shared/errors.js";
import type { Language, ProviderId } from "../../shared/types.js";
import { GEMINI_MODEL, providers, type Config } from "./config/env.js";
import { mintToken } from "./providers/gemini.js";
import { translateSegment } from "./providers/groq.js";
import { Piper } from "./providers/piper.js";
import { Credentials } from "./providers/credentials.js";
import { LocalRuntime, localConfig } from "./providers/local.js";
import { pipelineRoutes } from "./routes/pipeline.js";
export function createApp(
  config: Config,
  fetcher: typeof fetch = fetch,
  production = false,
) {
  const app = express();
  app.disable("x-powered-by");
  const csrf = randomBytes(32).toString("hex");
  const piper = new Piper(config);
  const credentials = new Credentials(config);
  const local = new LocalRuntime(localConfig());
  if (local.status().configured) void local.probe(new AbortController().signal);
  const origins = new Set([
    `http://127.0.0.1:${config.webPort}`,
    `http://localhost:${config.webPort}`,
    `http://127.0.0.1:${config.apiPort}`,
    `http://localhost:${config.apiPort}`,
  ]);
  let tokenTimes: number[] = [];
  let segmentTimes: number[] = [];
  let active = false;
  app.use((req, res, next) => {
    const host = req.headers.host || "";
    const origin = req.headers.origin;
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    if (
      !new Set([
        `127.0.0.1:${config.apiPort}`,
        `localhost:${config.apiPort}`,
        `127.0.0.1:${config.webPort}`,
        `localhost:${config.webPort}`,
      ]).has(host) ||
      (origin && !origins.has(origin)) ||
      req.headers["sec-fetch-site"] === "cross-site"
    ) {
      res.status(403).json({ error: safeError(new AppError("AUTH")) });
      return;
    }
    if (req.path.startsWith("/api")) res.setHeader("Cache-Control", "no-store");
    if (req.method === "POST") {
      const submitted = req.headers["x-livedub-csrf"];
      if (
        !origin ||
        !origins.has(origin) ||
        typeof submitted !== "string" ||
        submitted.length !== csrf.length ||
        !timingSafeEqual(Buffer.from(submitted), Buffer.from(csrf))
      ) {
        res.status(403).json({ error: safeError(new AppError("AUTH")) });
        return;
      }
    }
    next();
  });
  app.use(
    ["/api/fallback/segment", "/api/gemini/token"],
    express.json({ limit: "350kb", strict: true }),
  );
  app.use(express.json({ limit: "650kb", strict: true }));
  app.get("/api/health", (_req, res) =>
    res.json({ ok: true, configValid: !config.invalid, version: "2.0.0" }),
  );
  app.get("/api/capabilities", (_req, res) => {
    const c = credentials.effective();
    const ls = local.status();
    const ps = providers(c);
    res.json({
      csrf,
      providers: ps,
      model: GEMINI_MODEL,
      sessionCapMinutes: config.cap,
      quotaRemaining: null,
      stageModels: {
        stt: "whisper-large-v3-turbo",
        translation: c.translationModel,
      },
      credentials: credentials.status(),
      local: ls,
      stages: {
        stt: {
          local: ls.runtime && ls.sttInstalled,
          groq: !!c.groqKey && c.groqFree && !c.invalid,
        },
        translation: {
          local: ls.runtime && ls.directions.length > 0,
          groq: !!c.groqKey && c.groqFree && !c.invalid,
        },
        tts: {
          piper:
            c.python && existsSync(c.python) && !c.invalid
              ? ps.find((p) => p.id === "groq-piper")!.languages
              : [],
        },
      },
    });
  });
  const stopPipeline = pipelineRoutes(app, credentials, local, config, fetcher);
  app.post(["/api/gemini/token", "/api/fallback/segment"], async (req, res) => {
    const target = req.body?.target as Language;
    if (target !== "fa" && target !== "en")
      throw new AppError("INVALID_CONFIG");
    const isToken = req.path.endsWith("/token");
    const id: ProviderId = isToken
      ? "gemini"
      : req.body.tts === "piper"
        ? "groq-piper"
        : "groq-browser";
    const effectiveConfig = credentials.effective();
    const info = providers(effectiveConfig).find((p) => p.id === id)!;
    if (!info.configured || !info.languages.includes(target))
      throw new AppError(
        info.reason === "confirmFree"
          ? "FREE_CONFIRM"
          : info.reason === "invalidConfig"
            ? "INVALID_CONFIG"
            : "SETUP",
      );
    const now = Date.now();
    tokenTimes = tokenTimes.filter((t) => now - t < 60000);
    segmentTimes = segmentTimes.filter((t) => now - t < 60000);
    const times = isToken ? tokenTimes : segmentTimes;
    const limit = isToken ? 6 : 18;
    if (times.length >= limit || (!isToken && active))
      throw new AppError("QUOTA", false, "warning", 429, 60000);
    let pcm: Buffer | undefined;
    if (!isToken) {
      const raw = req.body?.pcm;
      if (
        (req.body.tts !== "browser" && req.body.tts !== "piper") ||
        typeof raw !== "string" ||
        raw.length > 280000 ||
        raw.length < 1000 ||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(raw) ||
        raw.length % 4 !== 0
      )
        throw new AppError("PCM");
      pcm = Buffer.from(raw, "base64");
      if (pcm.length % 2 || pcm.length > 208000 || pcm.length < 16000)
        throw new AppError("PCM");
    }
    times.push(now);
    if (!isToken) active = true;
    const controller = new AbortController();
    const abort = () => controller.abort();
    res.on("close", abort);
    const timeout = setTimeout(abort, isToken ? 20000 : 55000);
    try {
      if (isToken) {
        const minutes = req.body.minutes;
        if (!Number.isInteger(minutes) || minutes < 1 || minutes > config.cap)
          throw new AppError("INVALID_CONFIG");
        const result = await mintToken(
          effectiveConfig,
          target,
          minutes,
          controller.signal,
          fetcher,
        );
        if (!res.destroyed) res.json(result);
      } else {
        const result = await translateSegment(
          effectiveConfig,
          pcm!,
          target,
          controller.signal,
          fetcher,
        );
        const audio =
          id === "groq-piper" && result.output
            ? await piper.synthesize(result.output, target, controller.signal)
            : undefined;
        if (!res.destroyed)
          res.json({ ...result, ...(audio ? { audio } : {}) });
      }
    } finally {
      clearTimeout(timeout);
      res.removeListener("close", abort);
      if (!isToken) active = false;
    }
  });
  const handler: ErrorRequestHandler = (err: unknown, _req, res, _next) => {
    const body = err as { type?: string; name?: string };
    const e =
      body?.type === "entity.too.large"
        ? new AppError("PCM", false, "error", 413)
        : body?.type === "entity.parse.failed"
          ? new AppError("INVALID_CONFIG", false, "error", 400)
          : body?.name === "AbortError"
            ? new AppError("TIMEOUT", true)
            : err;
    const safe = safeError(e);
    if (!res.headersSent && !res.destroyed)
      res
        .status(
          safe.status ||
            (safe.code === "SETUP" || safe.code === "FREE_CONFIRM"
              ? 503
              : safe.code === "INVALID_CONFIG" || safe.code === "PCM"
                ? 400
                : 502),
        )
        .json({ error: safe });
  };
  if (production) {
    app.use((_req, res, next) => {
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' wss://generativelanguage.googleapis.com; worker-src 'self'; media-src 'self' blob:; font-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'",
      );
      next();
    });
    app.use(express.static(resolve("dist/client")));
    app.get("/", (_req, res) =>
      res.sendFile(resolve("dist/client/index.html")),
    );
  }
  app.use(handler);
  return {
    app,
    stop: () => {
      piper.stop();
      stopPipeline();
    },
  };
}
