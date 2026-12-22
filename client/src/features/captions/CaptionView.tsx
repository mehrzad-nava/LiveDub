import type { CaptionCue } from "../../../../shared/pipeline";
import type { Language } from "../../../../shared/types";
import { nextText } from "../../i18n/next";
export interface CaptionStyle {
  size: number;
  lineHeight?: number;
  lines: number;
  opacity: number;
  view: "source" | "target" | "both";
}
export function CaptionView({
  cues,
  style,
  language,
}: {
  cues: CaptionCue[];
  style: CaptionStyle;
  language: Language;
}) {
  const t = nextText[language];
  return (
    <div
      className="caption-screen"
      role="region"
      aria-label={t.captionView}
      style={{
        fontSize: style.size,
        lineHeight: style.lineHeight || 1.6,
        background: `rgba(8,10,16,${style.opacity})`,
        maxHeight: `${style.lines * style.size * (style.lineHeight || 1.6) + 32}px`,
      }}
    >
      {cues.length ? (
        cues.map((c) => (
          <div key={c.id} className="caption-unit">
            {(style.view === "source" || style.view === "both") &&
              c.sourceText && (
                <p dir="auto" className="source-caption">
                  {c.sourceText}
                </p>
              )}
            {(style.view === "target" || style.view === "both") && (
              <p
                dir={
                  c.translatedText
                    ? c.targetLanguage === "fa"
                      ? "rtl"
                      : "ltr"
                    : "auto"
                }
              >
                {c.translatedText || c.sourceText}
              </p>
            )}
            {!c.translatedText && style.view !== "source" && (
              <small>{t.sourceUntranslated}</small>
            )}
          </div>
        ))
      ) : (
        <p className="caption-empty">{t.empty}</p>
      )}
    </div>
  );
}
