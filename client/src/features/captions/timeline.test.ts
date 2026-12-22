import { describe, expect, it } from "vitest";
import {
  activeCaptions,
  addCues,
  captionTime,
  exportCaptions,
  parseCaptions,
  removeOverlap,
} from "./timeline";
import { cue } from "./test-fixtures";
import { candidates } from "./policy";
import { caps } from "./test-fixtures";
describe("timed captions / safe tracks", () => {
  it("parses SRT/VTT genuine timestamps and preserves multilingual lines", () => {
    const srt =
      "1\n00:00:02,150 --> 00:00:04,200\n<b>API</b> &lt;T&gt;\nسلام\n\n2\n00:00:00,000 --> 00:00:01,000\nFirst";
    const result = parseCaptions(srt, "fa", "en");
    expect(result.map((c) => c.sourceStartMs)).toEqual([0, 2150]);
    expect(result[1].sourceText).toBe("API <T>\nسلام");
    const vtt = parseCaptions(
      "WEBVTT\n\nNOTE skip\nsecret\n\nlabel\n00:02.500 --> 00:04.000 align:start\nText",
      "en",
      "fr",
    );
    expect(vtt[0].sourceEndMs).toBe(4000);
    expect(vtt[0].sourceLanguage).toBe("fr");
  });
  it.each(["00:61:00,000", "00:00:99,000", "bad"])(
    "rejects invalid time %s",
    (value) => expect(() => captionTime(value)).toThrow(),
  );
  it("rejects reversed, absent, oversized cues and files", () => {
    for (const text of [
      "nothing",
      "1\n00:00:04,000 --> 00:00:02,000\nBad",
      "1\n00:00:00,000 --> 00:00:02,000\n" + "a".repeat(5001),
      "x".repeat(5 * 1024 * 1024 + 1),
    ])
      expect(() => parseCaptions(text, "fa", "en")).toThrow();
  });
  it("exports final known text only, safely escapes markup and round-trips timestamps", () => {
    const c = cue();
    c.sourceText = "<img src=x onerror=alert(1)> & 2";
    c.translatedText = "عدد <۲>";
    const output = exportCaptions(
      [c, { ...cue("b"), translatedText: "", final: false }],
      "target",
      "vtt",
    );
    expect(output).toContain("WEBVTT");
    expect(output).toContain("عدد &lt;۲&gt;");
    expect(output).not.toContain("<۲>");
    expect(parseCaptions(output, "fa", "en", true)[0]).toMatchObject({
      sourceStartMs: 0,
      sourceEndMs: 2000,
      translatedText: "عدد <۲>",
      sourceText: "",
    });
    expect(exportCaptions([c], "source", "srt")).not.toContain("<img");
  });
  it("follows media pause/seek/rate clock and user offset without stale history", () => {
    const cues = [cue("a", 0, 1000), cue("b", 2000, 4000)];
    expect(activeCaptions(cues, 500).map((c) => c.id)).toEqual(["a"]);
    expect(activeCaptions(cues, 3000).map((c) => c.id)).toEqual(["b"]);
    expect(activeCaptions(cues, 1500)).toEqual([]);
    expect(activeCaptions(cues, 2500, 1000)).toEqual([]);
    expect(activeCaptions(cues, 3500, 1000).map((c) => c.id)).toEqual(["b"]);
  });
  it("deduplicates overlap, trims repeated words and retains distinct overlapping speech", () => {
    const previous = cue("a", 0, 2000, "We learn the API today");
    expect(
      removeOverlap(previous, cue("b", 1900, 3000, "We learn the API today")),
    ).toBeNull();
    expect(
      removeOverlap(previous, cue("b", 1900, 4000, "API today with examples")),
    ).toMatchObject({ sourceText: "with examples", sourceStartMs: 2000 });
    expect(
      addCues([previous], [cue("c", 1800, 3200, "Another speaker"), previous]),
    ).toHaveLength(2);
  });
  it("never enables local-to-cloud fallback without consent; manual choices stay locked", () => {
    expect(candidates("stt", "auto-local", caps, false)).toEqual(["local"]);
    expect(candidates("stt", "auto-online", caps, true)).toEqual([
      "groq",
      "local",
    ]);
    expect(candidates("translation", "groq", caps, false)).toEqual([]);
    expect(candidates("translation", "local", caps, true)).toEqual(["local"]);
  });
});
