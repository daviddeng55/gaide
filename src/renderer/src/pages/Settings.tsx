// Settings, laid out like System Settings: the AI (Gemini or a model on this Mac), how much Gaide explains,
// the shortcut, permissions.
import { useEffect, useState } from "react";
import AccessibilityHelp from "../AccessibilityHelp.tsx";
import { ML_ONLY } from "../../../shared/focus.ts";
import type { Dial } from "../../../shared/ipc.ts";
import { useAi, useGuide, useStatus, useTeach } from "../hooks.ts";
import { Button, cx, Dot, FormRow, Group, Input, Kbd, Logo, Page, Row, Segmented, Toolbar } from "../ui.tsx";

const DIALS: { value: Dial; label: string; about: string }[] = [
  { value: "ship", label: "Just Ship It", about: "One sentence per change, and no quiz questions." },
  { value: "big", label: "Big Picture", about: "A few sentences on what changed, where and why, and a quick question now and then." },
  { value: "line", label: "Line by Line", about: "Walks through the important parts of every change." },
];

const secs = (ms: number | null | undefined) => `${((ms ?? 0) / 1000).toFixed(2)} s`;

export default function Settings() {
  const ai = useAi();
  const teach = useTeach();
  const guide = useGuide();
  const status = useStatus();
  const [key, setKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [model, setModel] = useState("");
  const [geminiModel, setGeminiModel] = useState<string | null>(null);
  const [report, setReport] = useState<{ busy: boolean; note: string }>({ busy: false, note: "" });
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

  const toolbar = <Toolbar title="Settings" />;
  if (!ai || !teach) return toolbar;
  const speed = ai.lastSpeed;
  const dial = DIALS.find((d) => d.value === teach.dial)!;
  // Gemini only while Gaide is only for ML (main counts a saved Ollama choice as Gemini).
  const gemini = ML_ONLY || ai.provider === "gemini";

  return (
    <>
      {toolbar}
      <Page className="max-w-[680px]">
        <div className="flex flex-col gap-7">
          <Group
            title="AI"
            footer={
              gemini ? (
                <>
                  {ai.keyNote && <span className="mb-1 block text-label">{ai.keyNote}</span>}
                  {ai.modelNote && <span className="mb-1 block text-label">{ai.modelNote}</span>}
                  Get a free key at{" "}
                  <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer" className="text-accent hover:underline">
                    Google AI Studio
                  </a>{" "}
                  (sign in, then Create API key), and paste it here. Gaide checks yours with Google once, then keeps it in your Mac’s Keychain, never in a file. On
                  Gemini’s free tier Google may use what’s sent to improve its products. Passwords and card numbers on screen are blanked out
                  before anything is sent.
                </>
              ) : (
                "Any model you’ve downloaded with Ollama. Nothing leaves your Mac, but answers are slower than Gemini’s."
              )
            }
          >
            {!ML_ONLY && <FormRow label="Answers come from">
              {() => (
                <Segmented
                  label="Answers come from"
                  value={ai.provider}
                  onChange={(p) => void window.api.ai.setProvider(p)}
                  options={[
                    { value: "gemini", label: "Gemini" },
                    { value: "ollama", label: "Ollama on This Mac" },
                  ]}
                />
              )}
            </FormRow>}
            {gemini ? (
              <>
                <FormRow label="API key">
                  {(id) =>
                    ai.hasKey ? (
                      <div className="flex items-center gap-2">
                        <Dot state="good" />
                        <span id={id} className="min-w-0 flex-1 text-[13px]">
                          Saved in your Keychain
                        </span>
                        <Button size="small" onClick={() => void window.api.ai.deleteKey()}>
                          Remove
                        </Button>
                      </div>
                    ) : (
                      <form
                        className="flex gap-2"
                        onSubmit={(e) => {
                          e.preventDefault();
                          setSaving(true);
                          void window.api.ai
                            .saveKey(key)
                            .then((ok) => ok && setKey(""))
                            .finally(() => setSaving(false));
                        }}
                      >
                        <Input id={id} type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder="Paste your key" />
                        <Button type="submit" variant="primary" busy={saving} disabled={!key || !ai.keychainAvailable}>
                          Save
                        </Button>
                      </form>
                    )
                  }
                </FormRow>
                <FormRow label="Model">
                  {(id) => (
                    <form
                      className="flex gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        // On a name Google doesn't know, the field goes back to the model in use (the note says why).
                        void window.api.ai.setGeminiModel(geminiModel ?? ai.geminiModel).then(() => setGeminiModel(null));
                      }}
                    >
                      <Input
                        id={id}
                        value={geminiModel ?? ai.geminiModel}
                        onChange={(e) => setGeminiModel(e.target.value)}
                        placeholder={ai.defaultGeminiModel}
                        spellCheck={false}
                        autoComplete="off"
                        className="max-w-[240px]"
                      />
                      <Button type="submit" disabled={geminiModel === null || geminiModel.trim() === ai.geminiModel}>
                        Use
                      </Button>
                      {ai.geminiModel !== ai.defaultGeminiModel && (
                        <Button type="button" variant="plain" onClick={() => void window.api.ai.setGeminiModel("").then(() => setGeminiModel(null))}>
                          Use Default
                        </Button>
                      )}
                    </form>
                  )}
                </FormRow>
              </>
            ) : (
              <>
                <FormRow label="Model">
                  {(id) => <Input id={id} value={model} onChange={(e) => setModel(e.target.value)} onBlur={() => void window.api.ai.setOllamaModel(model)} className="max-w-[240px]" />}
                </FormRow>
                <FormRow label="Ollama">
                  {(id) => (
                    <span id={id} className="flex items-center gap-2 text-[13px]">
                      <Dot state={ai.ollamaRunning === null ? "off" : ai.ollamaRunning ? "good" : "warn"} />
                      {ai.ollamaRunning === null ? "Checking…" : ai.ollamaRunning ? "Running" : "Not running. Open the Ollama app."}
                    </span>
                  )}
                </FormRow>
              </>
            )}
          </Group>

          {!ML_ONLY && <Group title="Speed" footer="Gaide aims for the first words of an answer in under 1.5 seconds. The test asks five questions with a full-size project behind them.">
            <Row>
              <p className="min-w-0 flex-1 text-[13px]">{speed && !speed.error ? `Last tested with ${speed.model}` : "Not tested yet"}</p>
              <Button busy={ai.testing} disabled={gemini && !ai.hasKey} onClick={() => void window.api.ai.speedTest()}>
                {ai.testing ? "Testing…" : "Test Speed"}
              </Button>
            </Row>
            {speed?.error && <Row className="text-[12.5px] text-red">{speed.error}</Row>}
            {speed && !speed.error && (
              <>
                <Measure label="First words, typical" value={secs(speed.medianFirstMs)} good={(speed.medianFirstMs ?? 9e9) < 1500} />
                <Measure label="First words, slowest" value={secs(speed.worstFirstMs)} good={(speed.worstFirstMs ?? 9e9) < 1500} />
                <Measure label="Under 1.5 seconds" value={`${speed.under1500} of ${speed.runs}`} good={speed.under1500 === speed.runs} />
              </>
            )}
          </Group>}

          {!ML_ONLY && <Group
            title="Guide"
            footer={
              (guide?.look ?? "cursor") === "cursor"
                ? "A pointer moves to the exact spot to click or type. A small card beside it shows the step, what to type and why it matters. A green check when the step is done."
                : "A 3D person walks to the spot, points, and says the step in a speech bubble. Same steps, same checks."
            }
          >
            <FormRow label="Guide on screen">
              {() => (
                <Segmented
                  label="Guide on screen"
                  value={guide?.look ?? "cursor"}
                  onChange={(look) => void window.api.guide.setLook(look)}
                  options={[
                    { value: "cursor", label: "Cursor" },
                    { value: "character", label: "Character" },
                  ]}
                />
              )}
            </FormRow>
          </Group>}

          <Group title="Explanations" footer={dial.about}>
            <FormRow label="How much to explain">
              {() => <Segmented label="How much to explain" value={teach.dial} onChange={(d) => void window.api.teach.setDial(d)} options={DIALS.map((d) => ({ value: d.value, label: d.label }))} />}
            </FormRow>
          </Group>

          <Group title="Keyboard Shortcut" footer="Works in any app. Gaide reads the text in the window you’re looking at, so you can ask about an error without copying it.">
            <FormRow label="Ask about your screen">
              {(id) => (
                <span id={id} className="flex gap-1">
                  <Kbd>⌥</Kbd>
                  <Kbd>G</Kbd>
                </span>
              )}
            </FormRow>
          </Group>

          <Group title="Permissions" footer="Accessibility lets the arrow find buttons on your screen and lets ⌥G read the error you’re looking at.">
            <FormRow label="Accessibility">
              {(id) => (
                <div className="flex items-center gap-2">
                  <Dot state={guide?.accessibility ? "good" : "warn"} />
                  <span id={id} className="min-w-0 flex-1 text-[13px]">
                    {guide?.accessibility ? "Allowed" : "Not allowed yet"}
                  </span>
                </div>
              )}
            </FormRow>
          </Group>
          {guide && <AccessibilityHelp allowed={guide.accessibility} />}

          <Group
            title="Testing Gaide"
            footer="A summary of the project you have open: how long each step took, the hints, the errors and the questions you typed into Gaide. No code, no screen text, no API key. Passwords and card numbers are blanked out."
          >
            <Row>
              <p className="min-w-0 flex-1 text-[13px]">{report.note || "Helping test Gaide? Save this when you stop, and send it."}</p>
              <Button
                busy={report.busy}
                onClick={() => {
                  setReport({ busy: true, note: report.note });
                  void window.api.projects
                    .saveTestReport()
                    .then((note) => setReport({ busy: false, note }))
                    .catch((e: Error) => setReport({ busy: false, note: e.message }));
                }}
              >
                Save Test Report…
              </Button>
            </Row>
          </Group>

          <Group>
            <Row className="gap-3 py-3">
              <Logo size={32} />
              <div>
                <p className="text-[13px] font-semibold">{status?.appName ?? "Gaide"}</p>
                <p className="text-[12px] text-label-2">Version {status?.version}</p>
              </div>
            </Row>
          </Group>
        </div>
      </Page>
    </>
  );
}

function Measure({ label, value, good }: { label: string; value: string; good: boolean }) {
  return (
    <Row className="min-h-[34px] py-1.5">
      <span className="min-w-0 flex-1 text-[13px] text-label-2">{label}</span>
      <span className={cx("text-[13px] font-medium tabular-nums", good ? "text-green" : "text-orange")}>{value}</span>
    </Row>
  );
}
