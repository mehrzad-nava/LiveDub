import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CaptionView } from "./CaptionView";
import { ProviderSettings } from "./ProviderSettings";
import { FloatingCaptions } from "./FloatingCaptions";
import { caps, cue } from "./test-fixtures";
import { api } from "../../services/api";
import { nextFa, nextEn } from "../../i18n/next";
vi.mock("../../services/api", () => ({ api: vi.fn().mockResolvedValue({}) }));
const style = { size: 24, lines: 4, opacity: 0.8, view: "both" as const };
beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => vi.unstubAllGlobals());
it("renders literal malicious subtitle text without HTML and sets direction per caption line", () => {
  const c = cue();
  c.sourceText = "<img src=x onerror=alert(1)>";
  render(<CaptionView cues={[c]} style={style} language="en" />);
  expect(screen.getByText(c.sourceText)).toHaveAttribute("dir", "auto");
  expect(screen.getByText("سلام دنیا")).toHaveAttribute("dir", "rtl");
  expect(document.querySelector("img")).toBeNull();
});
it("labels untranslated source explicitly without presenting it as Persian translation", () => {
  render(
    <CaptionView
      cues={[{ ...cue(), translatedText: "" }]}
      style={{ ...style, view: "target" }}
      language="fa"
    />,
  );
  expect(screen.getByText(nextFa.sourceUntranslated)).toBeInTheDocument();
  expect(screen.getByText("Hello world")).toHaveAttribute("dir", "auto");
});
it("includes every new locale key in both dictionaries", () =>
  expect(Object.keys(nextEn).sort()).toEqual(Object.keys(nextFa).sort()));
it("masks keys, clears UI input on submit and never persists credentials in browser storage", async () => {
  const refresh = vi.fn().mockResolvedValue(undefined);
  render(
    <ProviderSettings capabilities={caps} language="en" refresh={refresh} />,
  );
  const inputs = screen.getAllByLabelText("API key");
  const input = inputs[0] as HTMLInputElement;
  expect(input.type).toBe("password");
  fireEvent.change(input, { target: { value: "typed-test-secret" } });
  fireEvent.click(screen.getAllByRole("button", { name: "Show key" })[0]);
  expect(input.type).toBe("text");
  fireEvent.click(screen.getAllByRole("checkbox")[0]);
  fireEvent.click(
    screen.getAllByRole("button", {
      name: "Save for running server session",
    })[0],
  );
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith(
      "credentials/groq",
      { action: "save", key: "typed-test-secret", freeConfirmed: true },
      undefined,
      "test-csrf",
    ),
  );
  expect(input.value).toBe("");
  expect(localStorage.length).toBe(0);
  expect(sessionStorage.length).toBe(0);
  expect(document.body.textContent).not.toContain("typed-test-secret");
  expect(refresh).toHaveBeenCalledOnce();
});
it("reports a blocked captions window without disrupting the main panel", async () => {
  vi.spyOn(window, "open").mockReturnValue(null);
  render(
    <FloatingCaptions
      cues={[cue()]}
      style={style}
      language="en"
      stopVersion={0}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Floating captions" }));
  expect(await screen.findByText(nextEn.pipBlocked)).toBeInTheDocument();
});
it("opens Document PiP via a gesture, updates its existing portal and closes it at Stop", async () => {
  const doc = document.implementation.createHTMLDocument();
  const close = vi.fn();
  const child = {
    document: doc,
    close,
    closed: false,
    addEventListener: vi.fn(),
  } as unknown as Window;
  const requestWindow = vi.fn().mockResolvedValue(child);
  vi.stubGlobal("documentPictureInPicture", { requestWindow });
  const result = render(
    <FloatingCaptions
      cues={[cue()]}
      style={style}
      language="en"
      stopVersion={0}
    />,
  );
  expect(requestWindow).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Floating captions" }));
  await waitFor(() => expect(doc.body.textContent).toContain("سلام دنیا"));
  result.rerender(
    <FloatingCaptions
      cues={[{ ...cue(), translatedText: "ترجمهٔ تازه" }]}
      style={style}
      language="fa"
      stopVersion={0}
    />,
  );
  expect(doc.body.textContent).toContain("ترجمهٔ تازه");
  expect(doc.documentElement.dir).toBe("rtl");
  result.rerender(
    <FloatingCaptions
      cues={[cue()]}
      style={style}
      language="fa"
      stopVersion={1}
    />,
  );
  expect(close).toHaveBeenCalledOnce();
  expect(doc.body.textContent).not.toContain("سلام دنیا");
});
