import { useState } from "react";
import type { PipelineCapabilities } from "../../../../shared/pipeline";
import type { Language } from "../../../../shared/types";
import { asError } from "../../../../shared/errors";
import { errorText } from "../../i18n/dictionary";
import { nextText } from "../../i18n/next";
import { api } from "../../services/api";
export function ProviderSettings({
  capabilities,
  language,
  refresh,
}: {
  capabilities: PipelineCapabilities;
  language: Language;
  refresh: () => Promise<void>;
}) {
  const t = nextText[language];
  const [keys, setKeys] = useState({ gemini: "", groq: "" });
  const [show, setShow] = useState({ gemini: false, groq: false });
  const [free, setFree] = useState({ gemini: false, groq: false });
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const action = async (
    provider: "gemini" | "groq",
    operation: "save" | "test" | "remove",
  ) => {
    setBusy(`${provider}/${operation}`);
    setMessage("");
    const key = keys[provider];
    setKeys((k) => ({ ...k, [provider]: "" }));
    try {
      await api(
        `credentials/${provider}`,
        {
          action: operation,
          ...(operation === "save"
            ? { key, freeConfirmed: free[provider] }
            : {}),
        },
        undefined,
        capabilities.csrf,
      );
      await refresh();
      setMessage(
        operation === "remove"
          ? t.removed
          : operation === "save"
            ? t.saved
            : t.authOnly,
      );
    } catch (e) {
      const error = asError(e);
      setMessage(errorText[language][error.code].join(" "));
    } finally {
      setBusy(null);
    }
  };
  const check = async (selfTest: boolean) => {
    setBusy("local");
    setMessage("");
    try {
      await api(
        "local/check",
        { selfTest },
        undefined,
        capabilities.csrf,
        125000,
      );
      await refresh();
    } catch (e) {
      setMessage(errorText[language][asError(e).code].join(" "));
    } finally {
      setBusy(null);
    }
  };
  const local = capabilities.local;
  const groq = capabilities.credentials.find((s) => s.provider === "groq");
  const rows = [
    [
      t.stt,
      t.local,
      capabilities.stages.stt.local
        ? local.sttVerified
          ? t.verified
          : t.configured
        : t.unavailable,
      local.model || "Whisper",
      t.localBatch,
    ],
    [
      t.translation,
      t.local,
      capabilities.stages.translation.local
        ? local.translationVerified
          ? t.verified
          : t.configured
        : t.unavailable,
      local.directions.map((p) => `${p.from}→${p.to}`).join(", ") || "Argos",
      t.localBatch,
    ],
    [
      t.stt,
      "Groq",
      capabilities.stages.stt.groq && groq ? t[groq.state] : t.unavailable,
      capabilities.stageModels.stt,
      t.onlineBatch,
    ],
    [
      t.translation,
      "Groq",
      capabilities.stages.translation.groq && groq
        ? t[groq.state]
        : t.unavailable,
      `${capabilities.stageModels.translation} · fa/en`,
      t.onlineBatch,
    ],
    [
      t.tts,
      "Piper",
      capabilities.stages.tts.piper.length ? t.configured : t.unavailable,
      capabilities.stages.tts.piper.join(" / ") || "—",
      t.localBatch,
    ],
  ];
  return (
    <section className="panel provider-settings">
      <h2>{t.capabilityMatrix}</h2>
      <div className="capability-table">
        <table>
          <thead>
            <tr>
              {[
                t.status,
                t.engine,
                t.keyState,
                t.modelName,
                t.latencyClass,
              ].map((name) => (
                <th key={name} scope="col">
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index}>
                {row.map((value, column) => (
                  <td key={column}>{value}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="fine-print">{t.quotaUnknown}</p>
      <div className="divider" />
      <h2>{t.apiKeys}</h2>
      <p className="fine-print">{t.keyPrivacy}</p>
      <p className="fine-print">{t.envPriority}</p>
      <div className="key-grid">
        {(["groq", "gemini"] as const).map((provider) => {
          const status = capabilities.credentials.find(
            (s) => s.provider === provider,
          );
          return (
            <div className="key-card" key={provider}>
              <h3>{provider === "groq" ? "Groq" : "Gemini"}</h3>
              <p className="fine-print">
                {t.keyState}:{" "}
                {busy === `${provider}/test`
                  ? t.testing
                  : status
                    ? t[status.state]
                    : t.missing}{" "}
                ·{" "}
                <bdi>
                  {status?.source === "environment"
                    ? ".env"
                    : status?.source === "session"
                      ? t.saved
                      : t.missing}
                </bdi>
              </p>
              <label htmlFor={`key-${provider}`}>{t.key}</label>
              <div className="key-input-row">
                <input
                  id={`key-${provider}`}
                  type={show[provider] ? "text" : "password"}
                  autoComplete="off"
                  spellCheck={false}
                  value={keys[provider]}
                  onChange={(e) =>
                    setKeys((k) => ({ ...k, [provider]: e.target.value }))
                  }
                />
                <button
                  className="secondary-button"
                  onClick={() =>
                    setShow((s) => ({ ...s, [provider]: !s[provider] }))
                  }
                >
                  {show[provider] ? t.hideKey : t.showKey}
                </button>
              </div>
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={free[provider]}
                  onChange={(e) =>
                    setFree((s) => ({ ...s, [provider]: e.target.checked }))
                  }
                />
                {t.freeConfirm}
              </label>
              <div className="button-row">
                <button
                  className="secondary-button"
                  disabled={
                    !!busy || keys[provider].length < 8 || !free[provider]
                  }
                  onClick={() => {
                    void action(provider, "save");
                  }}
                >
                  {t.saveKey}
                </button>
                <button
                  className="secondary-button"
                  disabled={!!busy || !status?.configured}
                  onClick={() => {
                    void action(provider, "test");
                  }}
                >
                  {t.testKey}
                </button>
                <button
                  className="secondary-button"
                  disabled={!!busy || status?.source !== "session"}
                  onClick={() => {
                    void action(provider, "remove");
                  }}
                >
                  {t.removeKey}
                </button>
              </div>
              {status?.error && (
                <p className="fine-print">
                  {errorText[language][status.error.code][0]}
                </p>
              )}
            </div>
          );
        })}
      </div>
      <p className="fine-print">{t.authOnly}</p>
      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}
      <div className="divider" />
      <h2>{t.localSetup}</h2>
      {local.error && (
        <p className="fine-print" role="status">
          {errorText[language][local.error.code][0]}
        </p>
      )}
      <p className="fine-print">{t.localHelp}</p>
      <div className="local-matrix">
        <p>
          {t.runtime}: {local.runtime ? t.configured : t.notInstalled}
        </p>
        <p>
          {t.whisper}:{" "}
          {local.sttVerified
            ? t.verified
            : local.sttInstalled
              ? t.configured
              : t.notInstalled}
        </p>
        <p>
          {t.translation}:{" "}
          {local.translationVerified
            ? t.verified
            : local.directions.length
              ? t.configured
              : t.notInstalled}
        </p>
        <p>
          {t.directions}:{" "}
          <bdi>
            {local.directions.map((p) => `${p.from} → ${p.to}`).join(", ") ||
              "—"}
          </bdi>
        </p>
      </div>
      <div className="button-row">
        <button
          className="secondary-button"
          disabled={!!busy}
          onClick={() => {
            void check(false);
          }}
        >
          {t.checkLocal}
        </button>
        <button
          className="secondary-button"
          disabled={!!busy || !local.configured}
          onClick={() => {
            void check(true);
          }}
        >
          {busy === "local" ? t.testing : t.selfTest}
        </button>
      </div>
      <pre className="setup-code" dir="ltr">
        {
          "powershell -NoProfile -ExecutionPolicy Bypass -File .\\scripts\\setup-local.ps1 -AcceptDownloads -AcceptUnverifiedArgosMetadata"
        }
      </pre>
      <p className="fine-print">{t.translationQuality}</p>
      <p className="fine-print">{t.modelLicense}</p>
    </section>
  );
}
