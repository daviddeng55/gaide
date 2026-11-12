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
    <div className="flex h-screen flex-col bg-panel text-ink">
      <form
        className="flex items-center gap-2 border-b border-line px-3 py-2.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (!q.trim() || busy) return;
          void window.api.ask.send(q);
          setQ("");
        }}
      >
        <svg width="14" height="14" viewBox="0 0 22 22" aria-hidden>
          <path d="M2 2 L20 9.2 L12.2 11.9 L9.4 19.8 Z" fill="var(--accent)" />
        </svg>
        <input
          ref={input}
          autoFocus
          className="min-w-0 flex-1 bg-transparent text-[15px] outline-none select-text placeholder:text-muted"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={view?.turns.length ? "Ask a follow-up…" : "Ask about what's on your screen…"}
          disabled={!view?.aiReady}
        />
        <Kbd>esc</Kbd>
      </form>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
        {!view?.aiReady && <p className="text-[12px] text-muted">Set up the AI first: Gaide → Settings (⌘,).</p>}
        {s && (
          <p className="mb-2 text-[11px] text-muted">
            Looking at {s.app}
            {s.window ? ` — ${s.window}` : ""}
            {s.hasText ? "" : " (no text to read here)"}
          </p>
        )}
        {view?.turns.map((t, i) => (
          <div key={i} className={`flex flex-col gap-1.5 py-2.5 ${i > 0 ? "border-t border-line" : ""}`}>
            <p className="text-[12.5px] font-semibold text-ink-2">{t.question}</p>
            {t.answer ? (
              <p className="text-[13px] leading-snug whitespace-pre-wrap select-text">{t.answer}</p>
            ) : (
              !t.error && <span className="typing" aria-label="Thinking" />
            )}
            {t.error && <p className="text-[12px] text-bad">{t.error}</p>}
          </div>
        ))}
        <div ref={end} />
      </div>
    </div>
  );
}
