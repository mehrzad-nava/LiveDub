import { AppError, safeError } from "../../../shared/errors.js";
import type { KeyStatus } from "../../../shared/pipeline.js";
import type { Config } from "../config/env.js";
import { GEMINI_MODEL } from "../config/env.js";
import { providerJson } from "./http.js";
export class Credentials {
  private overrides: Partial<
    Record<"gemini" | "groq", { key: string; free: boolean }>
  > = {};
  private tests: Partial<
    Record<
      "gemini" | "groq",
      Pick<KeyStatus, "state" | "testedAt" | "modelsAvailable" | "error">
    >
  > = {};
  constructor(private config: Config) {}
  effective(): Config {
    const g = this.overrides.gemini,
      r = this.overrides.groq;
    return {
      ...this.config,
      ...(g ? { geminiKey: g.key, geminiFree: g.free } : {}),
      ...(r ? { groqKey: r.key, groqFree: r.free } : {}),
    };
  }
  save(provider: "gemini" | "groq", key: string, free: boolean) {
    if (
      typeof key !== "string" ||
      key.trim().length < 8 ||
      key.length > 4096 ||
      /[\r\n\0]/.test(key) ||
      typeof free !== "boolean"
    )
      throw new AppError("INVALID_CONFIG");
    this.overrides[provider] = { key: key.trim(), free };
    delete this.tests[provider];
  }
  remove(provider: "gemini" | "groq") {
    delete this.overrides[provider];
    delete this.tests[provider];
  }
  status(): KeyStatus[] {
    const c = this.effective();
    return (["gemini", "groq"] as const).map((provider) => ({
      provider,
      configured: !!(provider === "gemini" ? c.geminiKey : c.groqKey),
      freeConfirmed: provider === "gemini" ? c.geminiFree : c.groqFree,
      source: this.overrides[provider]
        ? "session"
        : (provider === "gemini" ? c.geminiKey : c.groqKey)
          ? "environment"
          : "none",
      state: (provider === "gemini" ? c.geminiKey : c.groqKey)
        ? "untested"
        : "missing",
      testedAt: null,
      modelsAvailable: null,
      ...this.tests[provider],
    }));
  }
  async test(
    provider: "gemini" | "groq",
    signal: AbortSignal,
    fetcher: typeof fetch,
  ) {
    const c = this.effective();
    const key = provider === "gemini" ? c.geminiKey : c.groqKey;
    if (!key) throw new AppError("SETUP");
    try {
      const url =
        provider === "gemini"
          ? "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000"
          : "https://api.groq.com/openai/v1/models";
      const headers: Record<string, string> =
        provider === "gemini"
          ? { "x-goog-api-key": key }
          : { Authorization: `Bearer ${key}` };
      const data = await providerJson<{
        models?: { name: string }[];
        data?: { id: string }[];
      }>(url, { headers, signal }, fetcher);
      const models =
        provider === "gemini"
          ? data.models?.map((m) => m.name.replace("models/", ""))
          : data.data?.map((m) => m.id);
      if (!models) throw new AppError("PROTOCOL");
      const available =
        provider === "gemini"
          ? models.includes(GEMINI_MODEL)
          : models.includes("whisper-large-v3-turbo") &&
            models.includes(c.translationModel);
      this.tests[provider] = {
        state: available ? "authenticated" : "model",
        testedAt: Date.now(),
        modelsAvailable: available,
      };
    } catch (e) {
      const error = safeError(e);
      const state: KeyStatus["state"] =
        error.code === "AUTH"
          ? error.status === 403
            ? "forbidden"
            : "invalid"
          : error.code === "REGION"
            ? "region"
            : error.code === "MODEL"
              ? "model"
              : error.code === "QUOTA"
                ? "quota"
                : "network";
      this.tests[provider] = {
        state,
        testedAt: Date.now(),
        modelsAvailable: null,
        error,
      };
    }
    return this.status().find((s) => s.provider === provider)!;
  }
  dispose() {
    this.overrides = {};
    this.tests = {};
  }
}
