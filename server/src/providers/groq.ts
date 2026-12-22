import type { Language } from "../../../shared/types.js";
import type { Config } from "../config/env.js";
import { groqTranscribe, groqTranslate } from "./stages.js";
export { wavFromPcm } from "./wav.js";
export async function translateSegment(
  c: Config,
  pcm: Buffer,
  target: Language,
  signal: AbortSignal,
  fetcher: typeof fetch = fetch,
) {
  const segments = await groqTranscribe(c, pcm, "auto", signal, fetcher);
  const input = segments
    .map((segment) => segment.text)
    .join(" ")
    .slice(0, 3000);
  if (!input) return { input: "", output: "" };
  const translations = await groqTranslate(
    c,
    [{ id: "transcript", text: input }],
    target,
    "",
    "",
    signal,
    fetcher,
  );
  return { input, output: translations[0].text };
}
