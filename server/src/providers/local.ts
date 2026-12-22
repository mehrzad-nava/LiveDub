import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { AppError } from "../../../shared/errors.js";
import type { LocalStatus } from "../../../shared/pipeline.js";
export interface LocalConfig {
  python: string;
  whisper: string;
  argos: string;
  device: "cpu" | "cuda";
}
export function localConfig(
  env: Record<string, string | undefined> = process.env,
): LocalConfig {
  return {
    python: resolve(
      env.LOCAL_PYTHON ||
        (process.platform === "win32"
          ? ".venv-local/Scripts/python.exe"
          : ".venv-local/bin/python"),
    ),
    whisper: resolve(env.LOCAL_WHISPER_MODEL || "models/whisper-base"),
    argos: resolve(env.ARGOS_PACKAGES_DIR || "models/argos"),
    device: env.LOCAL_DEVICE === "cuda" ? "cuda" : "cpu",
  };
}
export class LocalRuntime {
  private child?: ChildProcessWithoutNullStreams;
  private buffer = "";
  private nextId = 0;
  private pending = new Map<
    number,
    {
      resolve: (v: unknown) => void;
      reject: (e: AppError) => void;
      cleanup: () => void;
    }
  >();
  private statusValue: LocalStatus;
  constructor(private config: LocalConfig) {
    this.statusValue = {
      configured: existsSync(config.python),
      runtime: false,
      sttInstalled: existsSync(resolve(config.whisper, "model.bin")),
      sttVerified: false,
      translationVerified: false,
      directions: [],
      model: existsSync(resolve(config.whisper, "model.bin"))
        ? "Whisper multilingual"
        : null,
    };
  }
  status() {
    return { ...this.statusValue };
  }
  async probe(signal: AbortSignal, selfTest = false) {
    if (!existsSync(this.config.python)) return this.status();
    try {
      const info = (await this.request(
        selfTest ? "selftest" : "info",
        {},
        signal,
      )) as Partial<LocalStatus>;
      this.statusValue = { ...this.statusValue, ...info, error: undefined };
    } catch (e) {
      this.statusValue = {
        ...this.statusValue,
        runtime: false,
        error:
          e instanceof AppError
            ? { code: e.code, retryable: e.retryable, severity: e.severity }
            : { code: "SETUP", retryable: false, severity: "warning" },
      };
    }
    return this.status();
  }
  request(
    action: string,
    data: Record<string, unknown>,
    signal: AbortSignal,
  ): Promise<unknown> {
    if (signal.aborted) return Promise.reject(new AppError("ABORTED"));
    if (this.pending.size >= 2) return Promise.reject(new AppError("BACKLOG"));
    if (!this.child) {
      const child = spawn(
        this.config.python,
        ["-u", resolve("scripts/local_worker.py"), JSON.stringify(this.config)],
        { windowsHide: true, stdio: "pipe" },
      );
      this.child = child;
      child.stdout.setEncoding("utf8");
      child.stdout.on("data", (chunk: string) => {
        if (this.child !== child) return;
        this.buffer += chunk;
        if (this.buffer.length > 2 * 1024 * 1024) {
          this.stop();
          return;
        }
        let end;
        while ((end = this.buffer.indexOf("\n")) >= 0) {
          const line = this.buffer.slice(0, end);
          this.buffer = this.buffer.slice(end + 1);
          try {
            const result = JSON.parse(line) as {
              id: number;
              data?: unknown;
              error?: string;
            };
            const item = this.pending.get(result.id);
            if (!item) continue;
            this.pending.delete(result.id);
            item.cleanup();
            if (result.error)
              item.reject(
                new AppError(result.error === "LANGUAGE" ? "MODEL" : "SETUP"),
              );
            else item.resolve(result.data);
          } catch {
            this.stop();
          }
        }
      });
      child.stderr.on("data", () => {});
      child.on("error", () => {
        if (this.child === child) this.stop();
      });
      child.on("exit", () => {
        if (this.child === child) this.stop();
      });
    }
    const id = ++this.nextId;
    return new Promise((resolveValue, reject) => {
      const timeout = setTimeout(() => this.stop("TIMEOUT"), 120000);
      const abort = () => this.stop("ABORTED");
      const cleanup = () => {
        clearTimeout(timeout);
        signal.removeEventListener("abort", abort);
      };
      this.pending.set(id, { resolve: resolveValue, reject, cleanup });
      signal.addEventListener("abort", abort, { once: true });
      this.child!.stdin.write(
        JSON.stringify({ id, action, ...data }) + "\n",
        (e) => {
          if (e) this.stop();
        },
      );
    });
  }
  stop(code: "SETUP" | "ABORTED" | "TIMEOUT" = "SETUP") {
    const child = this.child;
    this.child = undefined;
    this.buffer = "";
    for (const item of this.pending.values()) {
      item.cleanup();
      item.reject(new AppError(code, code === "TIMEOUT"));
    }
    this.pending.clear();
    child?.kill();
  }
}
