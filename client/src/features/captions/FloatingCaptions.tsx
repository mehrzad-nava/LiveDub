import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { CaptionCue } from "../../../../shared/pipeline";
import type { Language } from "../../../../shared/types";
import { nextText } from "../../i18n/next";
import { CaptionView, type CaptionStyle } from "./CaptionView";
interface PipApi {
  requestWindow(options: { width: number; height: number }): Promise<Window>;
}
export function FloatingCaptions({
  cues,
  style,
  language,
  stopVersion,
}: {
  cues: CaptionCue[];
  style: CaptionStyle;
  language: Language;
  stopVersion: number;
}) {
  const [floating, setFloating] = useState<Window | null>(null);
  const [message, setMessage] = useState("");
  const mounted = useRef(true);
  const ref = useRef<Window | null>(null);
  const t = nextText[language];
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      ref.current?.close();
    };
  }, []);
  useEffect(() => {
    ref.current?.close();
    ref.current = null;
    setFloating(null);
  }, [stopVersion]);
  useEffect(() => {
    if (floating) {
      floating.document.title = t.floating;
      floating.document.documentElement.lang = language;
      floating.document.documentElement.dir = language === "fa" ? "rtl" : "ltr";
    }
  }, [floating, language, t.floating]);
  const open = async () => {
    ref.current?.close();
    setMessage("");
    try {
      const api = (window as Window & { documentPictureInPicture?: PipApi })
        .documentPictureInPicture;
      const child = api
        ? await api.requestWindow({ width: 640, height: 240 })
        : window.open("", "livedub-captions", "popup,width=640,height=240");
      if (!child) throw new Error("blocked");
      if (!mounted.current) {
        child.close();
        return;
      }
      child.document.body.replaceChildren();
      const css = child.document.createElement("style");
      css.textContent =
        "body{margin:0;background:#101218;color:#fff;font-family:Tahoma,Segoe UI,sans-serif;padding:12px}.caption-screen{padding:14px;border-radius:12px;overflow:auto}.caption-unit p{margin:0}.caption-unit+.caption-unit{margin-top:12px}.source-caption{font-size:.8em;color:#c6cddd}small{font-size:10px;color:#b4bdd4}.caption-empty{font-size:14px;color:#b4bdd4}";
      child.document.head.append(css);
      ref.current = child;
      child.addEventListener(
        "pagehide",
        () => {
          if (mounted.current) {
            setFloating((current) => (current === child ? null : current));
          }
          if (ref.current === child) ref.current = null;
        },
        { once: true },
      );
      setFloating(child);
      if (!api) setMessage(t.pipUnsupported);
    } catch {
      if (mounted.current) setMessage(t.pipBlocked);
    }
  };
  return (
    <>
      <button
        className="secondary-button"
        onClick={() => {
          if (floating) {
            floating.close();
            setFloating(null);
          } else void open();
        }}
      >
        {floating ? t.closeFloating : t.floating}
      </button>
      {message && (
        <p className="fine-print" role="status">
          {message}
        </p>
      )}
      {floating &&
        !floating.closed &&
        createPortal(
          <CaptionView cues={cues} style={style} language={language} />,
          floating.document.body,
        )}
    </>
  );
}
