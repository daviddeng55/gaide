// Settings: the AI (Gemini or a model on this Mac), how much Gaide explains, the shortcut, permissions.
import { Gauge, KeyRound, Lock, ShieldCheck } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import type { Dial } from "../../../shared/ipc.ts";
import { useAi, useGuide, useStatus, useTeach } from "../hooks.ts";
import { Badge, Button, Card, Field, Input, Kbd, PageHeader, Segmented, Skeleton } from "../ui.tsx";

function Section({ title, description, children }: { title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <section className="grid grid-cols-[220px_minmax(0,1fr)] gap-8 border-t border-line py-7 first:border-t-0 first:pt-0 max-[900px]:grid-cols-1 max-[900px]:gap-3">
      <div>
        <h2 className="text-[14px] font-semibold">{title}</h2>
        {description && <p className="mt-1 text-[12.5px] leading-relaxed text-muted">{description}</p>}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

const DIALS: { value: Dial; label: string; about: string }[] = [
  { value: "ship", label: "Just ship it", about: "One sentence per change. No quiz questions." },
  { value: "big", label: "Big picture", about: "A few sentences: what changed, where and why. A quick question now and then." },
  { value: "line", label: "Line by line", about: "Walks through the important parts of every change." },
];

export default function Settings() {
  const ai = useAi();
  const teach = useTeach();
  const guide = useGuide();
  const status = useStatus();
  const [key, setKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [model, setModel] = useState("");
  useEffect(() => {
    if (ai && !model) setModel(ai.ollamaModel);
  }, [ai, model]);
  // Ask macOS for the Accessibility status now, and again when Gaide comes back to the front (after System Settings).
  useEffect(() => {
    void window.api.guide.checkAccessibility();
    const onFocus = () => void window.api.guide.checkAccessibility();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);

  if (!ai || !teach) return <Skeleton className="h-96 w-full" />;
  const speed = ai.lastSpeed;
  const dial = DIALS.find((d) => d.value === teach.dial)!;

  return (
    <>
      <PageHeader title="Settings" />
      <Card className="px-7 py-7">
        <Section title="AI" description="Gaide uses it to suggest projects, write plans and explain your code.">
          <Segmented
            label="Which AI answers"
            value={ai.provider}
            onChange={(p) => void window.api.ai.setProvider(p)}
            options={[
              { value: "gemini", label: "Gemini (cloud)" },
              { value: "ollama", label: "A model on this Mac" },
            ]}
          />
          {ai.provider === "gemini" ? (
            <div className="mt-5 flex flex-col gap-3">
              {ai.hasKey ? (
                <div className="flex items-center gap-3 rounded-lg bg-well px-3.5 py-2.5">
                  <KeyRound size={15} className="text-good" />
                  <p className="flex-1 text-[13px]">
                    Key saved in your Keychain <span className="text-muted">· {ai.model}</span>
                  </p>
                  <Button size="sm" variant="ghost" onClick={() => void window.api.ai.deleteKey()}>
                    Remove
                  </Button>
                </div>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    setSaving(true);
                    void window.api.ai
                      .saveKey(key)
                      .then((ok) => ok && setKey(""))
                      .finally(() => setSaving(false));
                  }}
                >
                  <Field label="Gemini API key" hint="From Google AI Studio. It's checked with Google once, then kept in your Mac's Keychain, never in a file.">
                    {(id) => (
                      <div className="flex gap-2">
                        <Input id={id} type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder="Paste your key" className="max-w-md" />
                        <Button type="submit" variant="primary" busy={saving} disabled={!key || !ai.keychainAvailable}>
                          Save
                        </Button>
                      </div>
                    )}
                  </Field>
                </form>
              )}
              {ai.keyNote && <p className="text-[12.5px] text-muted">{ai.keyNote}</p>}
              <p className="flex items-start gap-2 text-[12px] leading-relaxed text-muted">
                <Lock size={12} className="mt-0.5 shrink-0" />
                On Gemini's free tier Google may use what's sent to improve its products, so keep it for your own testing. Passwords and card numbers
                on screen are blanked out before anything is sent.
              </p>
            </div>
          ) : (
            <div className="mt-5 flex flex-col gap-3">
              <Field label="Model" hint="Any model you've downloaded with Ollama. Private, but slower than Gemini.">
                {(id) => <Input id={id} value={model} onChange={(e) => setModel(e.target.value)} onBlur={() => void window.api.ai.setOllamaModel(model)} className="max-w-xs" />}
              </Field>
              <p className="text-[12.5px]">
                {ai.ollamaRunning === null ? (
                  <span className="text-muted">Checking Ollama…</span>
                ) : ai.ollamaRunning ? (
                  <Badge tone="good">Ollama is running</Badge>
                ) : (
                  <Badge tone="warn">Ollama isn't running: open the Ollama app</Badge>
                )}
              </p>
            </div>
          )}
        </Section>

        <Section title="Speed" description="Gaide aims for an answer's first words in under 1.5 seconds.">
          <div className="flex items-center gap-3">
            <Button icon={<Gauge size={14} />} busy={ai.testing} disabled={ai.provider === "gemini" && !ai.hasKey} onClick={() => void window.api.ai.speedTest()}>
              {ai.testing ? "Testing…" : "Test speed"}
            </Button>
            <p className="text-[12.5px] text-muted">Five questions with a full-size project behind them.</p>
          </div>
          {speed &&
            (speed.error ? (
              <p className="mt-3 text-[12.5px] text-bad">{speed.error}</p>
            ) : (
              <div className="mt-4 grid max-w-md grid-cols-3 gap-2">
                <Stat label="First words (median)" value={`${((speed.medianFirstMs ?? 0) / 1000).toFixed(2)} s`} good={(speed.medianFirstMs ?? 9e9) < 1500} />
                <Stat label="Slowest" value={`${((speed.worstFirstMs ?? 0) / 1000).toFixed(2)} s`} good={(speed.worstFirstMs ?? 9e9) < 1500} />
                <Stat label="Under 1.5 s" value={`${speed.under1500}/${speed.runs}`} good={speed.under1500 === speed.runs} />
              </div>
            ))}
        </Section>

        <Section title="How much to explain" description="How deep Gaide goes when Claude Code changes something.">
          <Segmented label="How much to explain" value={teach.dial} onChange={(d) => void window.api.teach.setDial(d)} options={DIALS.map((d) => ({ value: d.value, label: d.label }))} />
          <p className="mt-2.5 text-[12.5px] text-muted">{dial.about}</p>
        </Section>

        <Section title="Shortcut" description="Works in any app.">
          <p className="flex items-center gap-3 text-[13px]">
            <Kbd>⌥</Kbd>
            <Kbd>G</Kbd>
            <span className="text-ink-2">Ask about what's on your screen</span>
          </p>
        </Section>

        <Section title="Permissions" description="So the arrow can point at buttons, and ⌥G can read the error you're looking at.">
          <div className="flex items-center gap-3">
            <ShieldCheck size={16} className={guide?.accessibility ? "text-good" : "text-faint"} />
            <p className="flex-1 text-[13px]">{guide?.accessibility ? "Accessibility is allowed" : "Accessibility isn't allowed yet"}</p>
            <Button size="sm" onClick={() => void window.api.guide.openAccessibilitySettings()}>
              Open System Settings
            </Button>
          </div>
        </Section>

        <Section title="About">
          <p className="text-[13px] text-ink-2">
            {status?.appName} {status?.version}
          </p>
        </Section>
      </Card>
    </>
  );
}

function Stat({ label, value, good }: { label: string; value: string; good: boolean }) {
  return (
    <div className="rounded-lg bg-well px-3 py-2.5">
      <p className={`text-[16px] font-semibold tabular-nums ${good ? "text-good" : "text-warn"}`}>{value}</p>
      <p className="text-[11.5px] text-muted">{label}</p>
    </div>
  );
}
