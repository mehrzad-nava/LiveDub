import { AppError } from "../../../../shared/errors";
import type {
  PipelineCapabilities,
  Selection,
} from "../../../../shared/pipeline";
export function candidates(
  stage: "stt" | "translation",
  selection: Selection,
  caps: PipelineCapabilities,
  cloudConsent: boolean,
): ("local" | "groq")[] {
  const availability = caps.stages[stage];
  const order: ("local" | "groq")[] =
    selection === "local"
      ? ["local"]
      : selection === "groq"
        ? ["groq"]
        : selection === "auto-online"
          ? ["groq", "local"]
          : ["local", "groq"];
  return order.filter(
    (id) => availability[id] && (id !== "groq" || cloudConsent),
  );
}
export function choose(
  stage: "stt" | "translation",
  selection: Selection,
  caps: PipelineCapabilities,
  cloudConsent: boolean,
) {
  const list = candidates(stage, selection, caps, cloudConsent);
  if (!list.length)
    throw new AppError(
      selection === "groq" && !cloudConsent ? "FREE_CONFIRM" : "SETUP",
    );
  return list[0];
}
