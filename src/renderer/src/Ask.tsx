// The hotkey panel (PRD §5.8): one line to type a question, the answer streaming in below, follow-ups in the same place.
import { useEffect, useRef, useState } from "react";
import type { AskView } from "../../shared/ipc.ts";
import { Kbd } from "./ui.tsx";

export default function Ask() {
  const [view, setView] = useState<AskView | null>(null);
  const [q, setQ] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void window.api.ask.view().then(setView);
    const offView = window.api.ask.onView(setView);
    const offOpen = window.api.ask.onOpen(() => {
      setQ("");
      requestAnimationFrame(() => input.current?.focus());
    });
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && void window.api.ask.close();
    window.addEventListener("keydown", onKey);
    return () => {
      offView();
      offOpen();
      window.removeEventListener("keydown", onKey);
    };
  }, []);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [view]);

  const busy = !!view?.turns.some((t) => !t.done);
  const s = view?.screen;

  return (
    <div className="ask relative flex h-screen flex-col bg-panel text-label">
      <div className="app-rim" aria-hidden />
      <form
        className="flex items-center gap-2.5 border-b border-sep px-3.5 py-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!q.trim() || busy) return;
          void window.api.ask.send(q);
          setQ("");
        }}
      >
        <svg width="15" height="15" viewBox="0 0 22 22" aria-hidden className="shrink-0">
          <path d="M2 2 L20 9.2 L12.2 11.9 L9.4 19.8 Z" fill="var(--brand)" />
        </svg>
        <input
          ref={input}
          autoFocus
          className="min-w-0 flex-1 bg-transparent text-[13px] outline-none select-text placeholder:text-label-3"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={view?.turns.length ? "Ask a follow-up…" : "Ask about what's on your screen…"}
          disabled={!view?.aiReady}
        />
        <Kbd>esc</Kbd>
      </form>
      <div className="min-h-0 flex-1 overflow-y-auto px-3.5 py-2.5">
        {!view?.aiReady && <p className="text-[13px] text-label-2">Connect an AI first, in Gaide → Settings (⌘,).</p>}
        {s && (
          <p className="mb-2 text-[13px] text-label-2">
            Looking at {s.app}
            {s.window ? `: ${s.window}` : ""}
            {s.hasText ? "" : " (no text to read here)"}
          </p>
        )}
        {view?.turns.map((t, i) => (
          <div key={i} className={`flex flex-col gap-1.5 py-2.5 ${i > 0 ? "border-t border-sep" : ""}`}>
            <p className="text-[13px] font-semibold text-label-2">{t.question}</p>
            {t.answer ? (
              <p className="selectable text-[13px] leading-relaxed whitespace-pre-wrap">{t.answer}</p>
            ) : (
              !t.error && <span className="typing" aria-label="Thinking" />
            )}
            {t.error && <p className="text-[13px] text-red">{t.error}</p>}
          </div>
        ))}
        <div ref={end} />
      </div>
    </div>
  );
}
