import { AppError } from "../../../../shared/errors";
import type { CaptionCue } from "../../../../shared/pipeline";
import type { Language } from "../../../../shared/types";
export function captionTime(value: string): number {
  const m = value.trim().match(/^(?:(\d{1,2}):)?(\d{2}):(\d{2})[,.](\d{3})$/);
  if (!m || Number(m[2]) > 59 || Number(m[3]) > 59)
    throw new AppError("INVALID_CONFIG");
  return (
    ((Number(m[1] || 0) * 60 + Number(m[2])) * 60 + Number(m[3])) * 1000 +
    Number(m[4])
  );
}
function plain(text: string) {
  return text
    .replace(
      /<\/?(?:b|i|u|ruby|rt|c(?:\.[^ >]+)?|v(?: [^>]+)?|lang(?: [^>]+)?)>/gi,
      "",
    )
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .trim();
}
export function parseCaptions(
  text: string,
  target: Language,
  sourceLanguage: string,
  isTarget = false,
): CaptionCue[] {
  if (text.length > 5 * 1024 * 1024) throw new AppError("INVALID_CONFIG");
  const blocks = text
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .split(/\n\s*\n/);
  const cues: CaptionCue[] = [];
  for (const block of blocks) {
    const lines = block.trim().split("\n");
    if (!lines.length || /^(WEBVTT|NOTE|STYLE|REGION)(?:\s|$)/.test(lines[0]))
      continue;
    const index = lines.findIndex((l) => l.includes("-->"));
    if (index < 0) continue;
    const match = lines[index].match(
      /^([\d:,.]+)\s+-->\s+([\d:,.]+)(?:\s+.*)?$/,
    );
    if (!match) throw new AppError("INVALID_CONFIG");
    const start = captionTime(match[1]),
      end = captionTime(match[2]),
      value = plain(lines.slice(index + 1).join("\n"));
    if (end <= start || end > 86400000 || value.length > 5000)
      throw new AppError("INVALID_CONFIG");
    if (!value) continue;
    cues.push({
      id: `import-${cues.length}-${start}`,
      sourceStartMs: start,
      sourceEndMs: end,
      sourceText: isTarget ? "" : value,
      translatedText: isTarget ? value : "",
      sourceLanguage,
      targetLanguage: target,
      final: true,
      provider: "import",
      generationId: 0,
      createdAt: Date.now(),
    });
    if (cues.length > 10000) throw new AppError("INVALID_CONFIG");
  }
  if (!cues.length) throw new AppError("INVALID_CONFIG");
  return cues.sort((a, b) => a.sourceStartMs - b.sourceStartMs);
}
export function timecode(ms: number, vtt = false) {
  const n = Math.max(0, Math.round(ms));
  const h = Math.floor(n / 3600000);
  const m = Math.floor(n / 60000) % 60;
  const s = Math.floor(n / 1000) % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}${vtt ? "." : ","}${String(n % 1000).padStart(3, "0")}`;
}
export function exportCaptions(
  cues: CaptionCue[],
  track: "source" | "target",
  format: "srt" | "vtt",
): string {
  const selected = cues.filter(
    (c) => c.final && (track === "source" ? c.sourceText : c.translatedText),
  );
  return (
    (format === "vtt" ? "WEBVTT\n\n" : "") +
    selected
      .map((c, i) => {
        const text = (track === "source" ? c.sourceText : c.translatedText)
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/-->/g, "—›")
          .replace(/\n\s*\n/g, "\n");
        return `${i + 1}\n${timecode(c.sourceStartMs, format === "vtt")} --> ${timecode(c.sourceEndMs, format === "vtt")}\n${text}\n`;
      })
      .join("\n")
  );
}
export function activeCaptions(
  cues: CaptionCue[],
  clockMs: number,
  offsetMs = 0,
): CaptionCue[] {
  const clock = clockMs - offsetMs;
  return cues
    .filter((c) => c.sourceStartMs <= clock && c.sourceEndMs > clock)
    .slice(-3);
}
const normalize = (text: string) =>
  text
    .toLocaleLowerCase()
    .replace(/[.,!?؟،؛]/g, "")
    .trim();
export function removeOverlap(
  previous: CaptionCue | undefined,
  next: CaptionCue,
): CaptionCue | null {
  if (!previous || next.sourceStartMs >= previous.sourceEndMs + 100)
    return next;
  if (
    normalize(previous.sourceText) === normalize(next.sourceText) &&
    next.sourceStartMs <= previous.sourceEndMs
  )
    return null;
  const before = previous.sourceText.split(/\s+/),
    after = next.sourceText.split(/\s+/);
  for (let n = Math.min(12, before.length, after.length); n >= 2; n--)
    if (
      normalize(before.slice(-n).join(" ")) ===
      normalize(after.slice(0, n).join(" "))
    ) {
      const text = after.slice(n).join(" ");
      return text
        ? {
            ...next,
            sourceText: text,
            sourceStartMs: Math.max(previous.sourceEndMs, next.sourceStartMs),
          }
        : null;
    }
  return next;
}
export function addCues(
  current: CaptionCue[],
  incoming: CaptionCue[],
): CaptionCue[] {
  const result = [...current];
  for (const raw of incoming) {
    if (result.some((c) => c.id === raw.id)) continue;
    const previous = result
      .filter((c) => c.sourceStartMs <= raw.sourceStartMs)
      .at(-1);
    const cue = removeOverlap(previous, raw);
    if (cue && cue.sourceEndMs > cue.sourceStartMs) result.push(cue);
  }
  return result.sort((a, b) => a.sourceStartMs - b.sourceStartMs).slice(-10000);
}
