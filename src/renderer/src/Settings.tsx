// Settings → AI: which model answers, the Gemini key (typed once, saved to the Keychain, never shown again),
// and the speed test for "first words in under 1.5 s".
import { useEffect, useState } from "react";
import type { AiView, Dial as DialValue } from "../../shared/ipc.ts";
import { useTeach } from "./Teach.tsx";

const DIALS: { value: DialValue; label: string; about: string }[] = [
  { value: "ship", label: "Just ship it", about: "One sentence per change. No quiz questions." },
  { value: "big", label: "Big picture", about: "A few sentences: what changed, where and why. A question now and then." },
  { value: "line", label: "Line by line", about: "Walks through the important parts of each change." },
];

/** The understanding dial (PRD §5.5). */
function Dial() {
  const teach = useTeach();
  if (!teach) return null;
  const current = DIALS.find((d) => d.value === teach.dial)!;
  return (
    <div className="card flex flex-col gap-2">
      <p className="eyebrow">How much to explain</p>
      <div className="flex rounded-md bg-hover p-0.5 text-[12px]" role="radiogroup" aria-label="How much to explain">
        {DIALS.map((d) => (
          <button
            key={d.value}
            role="radio"
            aria-checked={teach.dial === d.value}
            className={`flex-1 rounded-[5px] py-1 ${teach.dial === d.value ? "bg-card font-medium shadow-sm" : "text-muted"}`}
            onClick={() => void window.api.teach.setDial(d.value)}
          >
            {d.label}
          </button>
        ))}
      </div>
      <p className="text-[11px] text-muted">{current.about}</p>
    </div>
  );
}

export default function Settings() {
  const [view, setView] = useState<AiView | null>(null);
  const [key, setKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [model, setModel] = useState("");

  useEffect(() => {
    void window.api.ai.view().then((v) => {
      setView(v);
      setModel(v.ollamaModel);
    });
    return window.api.ai.onView(setView);
  }, []);

  if (!view) return null;
  const speed = view.lastSpeed;

  return (
    <section className="flex flex-col gap-3">
      <div className="card flex flex-col gap-3">
        <p className="eyebrow">AI</p>
        <div className="flex rounded-md bg-hover p-0.5 text-[12px]" role="radiogroup" aria-label="Which AI answers">
          {(["gemini", "ollama"] as const).map((p) => (
            <button
              key={p}
              role="radio"
              aria-checked={view.provider === p}
              className={`flex-1 rounded-[5px] py-1 ${view.provider === p ? "bg-card font-medium shadow-sm" : "text-muted"}`}
              onClick={() => void window.api.ai.setProvider(p)}
            >
              {p === "gemini" ? "Gemini (cloud)" : "Ollama (this Mac)"}
            </button>
          ))}
        </div>

        {view.provider === "gemini" ? (
          <>
            {view.hasKey ? (
              <div className="flex items-center gap-2 text-[12px]">
                <span className="text-good">●</span>
                <span className="flex-1">Key saved in the Keychain · {view.model}</span>
                <button className="btn-ghost" onClick={() => void window.api.ai.deleteKey()}>
                  Remove
                </button>
              </div>
            ) : (
              <form
                className="flex flex-col gap-1"
                onSubmit={(e) => {
                  e.preventDefault();
                  setSaving(true);
                  void window.api.ai
                    .saveKey(key)
                    .then((ok) => ok && setKey(""))
                    .finally(() => setSaving(false));
                }}
              >
                <label className="text-[12px] text-muted" htmlFor="key">
                  Gemini API key (from Google AI Studio)
                </label>
                <div className="flex gap-2">
                  <input
                    id="key"
                    className="field flex-1"
                    type="password"
                    autoComplete="off"
                    spellCheck={false}
                    value={key}
                    onChange={(e) => setKey(e.target.value)}
                    placeholder="Paste your key"
                  />
                  <button className="btn-primary" disabled={!key || saving || !view.keychainAvailable}>
                    {saving ? "Checking…" : "Save"}
                  </button>
                </div>
              </form>
            )}
            {view.keyNote && <p className="text-[11px] leading-snug text-muted">{view.keyNote}</p>}
            <p className="text-[11px] leading-snug text-muted">
              Free tier: Google may use what's sent to improve its products, so it's for your own testing only (PRD §10).
            </p>
          </>
        ) : (
          <>
            <label className="flex flex-col gap-1 text-[12px] text-muted">
              Model
              <input
                className="field"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                onBlur={() => void window.api.ai.setOllamaModel(model)}
                spellCheck={false}
              />
            </label>
            <p className="text-[11px] text-muted">
              {view.ollamaRunning === null ? "Checking Ollama…" : view.ollamaRunning ? "Ollama is running." : "Ollama isn't running: open the Ollama app."}{" "}
              Local models are private but slower.
            </p>
          </>
        )}
      </div>

      <Dial />

      <div className="card flex items-center gap-2 text-[12px]">
        <span className="flex-1">Ask about what's on screen</span>
        <kbd className="rounded bg-hover px-1.5 py-0.5 text-[11px]">⌥G</kbd>
      </div>

      <div className="card flex flex-col gap-2">
        <div className="flex items-center">
          <p className="eyebrow flex-1">Speed</p>
          <button
            className="btn-secondary"
            disabled={view.testing || (view.provider === "gemini" && !view.hasKey)}
            onClick={() => void window.api.ai.speedTest()}
          >
            {view.testing ? "Testing…" : "Test speed"}
          </button>
        </div>
        <p className="text-[12px] leading-snug text-muted">Five questions with a full-size context (~3.5k tokens). Goal: first words in under 1.5 s.</p>
        {speed &&
          (speed.error ? (
            <p className="text-[12px] text-bad">{speed.error}</p>
          ) : (
            <p className="text-[12px] tabular-nums">
              <span className={speed.medianFirstMs! < 1500 ? "text-good" : "text-bad"}>●</span> {speed.model}: first words{" "}
              {(speed.medianFirstMs! / 1000).toFixed(2)} s median, {(speed.worstFirstMs! / 1000).toFixed(2)} s worst · {speed.under1500}/{speed.runs}{" "}
              under 1.5 s
            </p>
          ))}
      </div>
    </section>
  );
}
