import type { Express, Request, Response } from "express";
import { AppError } from "../../../shared/errors.js";
import type { Language } from "../../../shared/types.js";
import type { Config } from "../config/env.js";
import { Credentials } from "../providers/credentials.js";
import { LocalRuntime } from "../providers/local.js";
import { groqTranscribe, groqTranslate } from "../providers/stages.js";
import { Piper } from "../providers/piper.js";
const targetOf = (v: unknown): Language => {
  if (v !== "fa" && v !== "en") throw new AppError("INVALID_CONFIG");
  return v;
};
export function pipelineRoutes(
  app: Express,
  credentials: Credentials,
  local: LocalRuntime,
  config: Config,
  fetcher: typeof fetch,
) {
  const calls = new Map<string, number[]>();
  const rate = (name: string, limit: number) => {
    const now = Date.now(),
      times = (calls.get(name) || []).filter((t) => now - t < 60000);
    if (times.length >= limit)
      throw new AppError("QUOTA", false, "warning", 429, 60000);
    times.push(now);
    calls.set(name, times);
  };
  const signalFor = (res: Response) => {
    const c = new AbortController(),
      abort = () => c.abort();
    res.on("close", abort);
    const timer = setTimeout(abort, 125000);
    return {
      signal: c.signal,
      cleanup: () => {
        clearTimeout(timer);
        res.removeListener("close", abort);
      },
    };
  };
  const needGroq = () => {
    const c = credentials.effective();
    if (c.invalid) throw new AppError("INVALID_CONFIG");
    if (!c.groqKey) throw new AppError("SETUP");
    if (!c.groqFree) throw new AppError("FREE_CONFIRM");
    return c;
  };
  app.post("/api/credentials/:provider", async (req, res) => {
    rate("credentials", 12);
    const name = req.params.provider;
    if (name !== "gemini" && name !== "groq")
      throw new AppError("INVALID_CONFIG");
    const action = req.body?.action;
    if (action === "save") {
      credentials.save(name, req.body.key, req.body.freeConfirmed);
      res.json({
        status: credentials.status().find((s) => s.provider === name),
      });
    } else if (action === "remove") {
      credentials.remove(name);
      res.json({
        status: credentials.status().find((s) => s.provider === name),
      });
    } else if (action === "test") {
      const s = signalFor(res);
      try {
        res.json({ status: await credentials.test(name, s.signal, fetcher) });
      } finally {
        s.cleanup();
      }
    } else throw new AppError("INVALID_CONFIG");
  });
  app.post("/api/local/check", async (req, res) => {
    rate("local-check", 4);
    const s = signalFor(res);
    try {
      res.json(await local.probe(s.signal, req.body?.selfTest === true));
    } finally {
      s.cleanup();
    }
  });
  app.post("/api/stages/transcribe", async (req, res) => {
    const engine = req.body?.engine;
    if (engine !== "local" && engine !== "groq")
      throw new AppError("INVALID_CONFIG");
    if (engine === "groq" && req.body.cloudConsent !== true)
      throw new AppError("INVALID_CONFIG");
    rate(`stt-${engine}`, engine === "groq" ? 18 : 120);
    const language = req.body?.language || "auto";
    if (typeof language !== "string" || !/^(auto|[a-z]{2,3})$/.test(language))
      throw new AppError("INVALID_CONFIG");
    const raw = req.body?.pcm;
    if (
      typeof raw !== "string" ||
      raw.length > 550000 ||
      raw.length % 4 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(raw)
    )
      throw new AppError("PCM");
    const pcm = Buffer.from(raw, "base64");
    if (pcm.length < 16000 || pcm.length > 384000 || pcm.length % 2)
      throw new AppError("PCM");
    const s = signalFor(res);
    try {
      const segments =
        engine === "groq"
          ? await groqTranscribe(needGroq(), pcm, language, s.signal, fetcher)
          : await local.request("transcribe", { pcm: raw, language }, s.signal);
      res.json({ segments });
    } finally {
      s.cleanup();
    }
  });
  app.post("/api/stages/translate", async (req, res) => {
    const engine = req.body?.engine;
    if (engine !== "local" && engine !== "groq")
      throw new AppError("INVALID_CONFIG");
    if (engine === "groq" && req.body.cloudConsent !== true)
      throw new AppError("INVALID_CONFIG");
    rate(`translate-${engine}`, engine === "groq" ? 25 : 240);
    const target = targetOf(req.body?.target);
    const cues = req.body?.cues as {
      id: string;
      text: string;
      language?: string;
    }[];
    if (
      !Array.isArray(cues) ||
      !cues.length ||
      cues.length > 12 ||
      cues.some(
        (c) =>
          !c ||
          typeof c !== "object" ||
          typeof c.id !== "string" ||
          c.id.length > 150 ||
          typeof c.text !== "string" ||
          !c.text.trim() ||
          c.text.length > 5000 ||
          (c.language !== undefined &&
            (typeof c.language !== "string" ||
              !/^[a-z]{2,3}$/.test(c.language))),
      ) ||
      cues.reduce((n, c) => n + c.text.length, 0) > 12000 ||
      new Set(cues.map((c) => c.id)).size !== cues.length
    )
      throw new AppError("INVALID_CONFIG");
    const context = req.body.context || "",
      glossary = req.body.glossary || "";
    if (
      typeof context !== "string" ||
      typeof glossary !== "string" ||
      context.length > 12000 ||
      glossary.length > 2000
    )
      throw new AppError("INVALID_CONFIG");
    const s = signalFor(res);
    try {
      const translations =
        engine === "groq"
          ? await groqTranslate(
              needGroq(),
              cues,
              target,
              context,
              glossary,
              s.signal,
              fetcher,
            )
          : await local.request(
              "translate",
              { cues, target, glossary },
              s.signal,
            );
      res.json({ translations });
    } finally {
      s.cleanup();
    }
  });
  const piper = new Piper(config);
  app.post("/api/stages/synthesize", async (req: Request, res: Response) => {
    rate("tts", 30);
    const target = targetOf(req.body?.target);
    const text = req.body?.text;
    if (typeof text !== "string" || !text.trim() || text.length > 2500)
      throw new AppError("INVALID_CONFIG");
    if (!config.models[target] || !config.python) throw new AppError("PIPER");
    const s = signalFor(res);
    try {
      res.json({ audio: await piper.synthesize(text, target, s.signal) });
    } finally {
      s.cleanup();
    }
  });
  return () => {
    piper.stop();
    local.stop();
    credentials.dispose();
  };
}
