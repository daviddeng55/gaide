// Settings, laid out like System Settings: the AI (Gemini), how much Gaide explains,
// the shortcut, permissions.
import { useEffect, useState } from "react";
import AccessibilityHelp from "../AccessibilityHelp.tsx";
import { KEY_PAGE, KeyForm } from "../KeyForm.tsx";
import type { AppLook, Dial } from "../../../shared/ipc.ts";
import { useAi, useGuide, useStatus, useTeach } from "../hooks.ts";
import { useLook } from "../look.ts";
import { Button, Dot, FormRow, Group, Input, Kbd, Lead, Logo, Page, Row, Segmented, Toolbar } from "../ui.tsx";

const DIALS: { value: Dial; label: string; about: string }[] = [
  { value: "ship", label: "Just Ship It", about: "One sentence per change, and no quiz questions." },
  { value: "big", label: "Big Picture", about: "A few sentences on what changed, where and why, and a quick question now and then." },
  { value: "line", label: "Line by Line", about: "Walks through the important parts of every change." },
];

export default function Settings() {
  const ai = useAi();
  const teach = useTeach();
  const guide = useGuide();
  const status = useStatus();
  const [geminiModel, setGeminiModel] = useState<string | null>(null);
  const [report, setReport] = useState<{ busy: boolean; note: string }>({ busy: false, note: "" });
  // Ask macOS for the Accessibility status now, and again when Gaide comes back to the front (after System Settings).
  useEffect(() => {
    void window.api.guide.checkAccessibility();
    const onFocus = () => void window.api.guide.checkAccessibility();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);

  const toolbar = <Toolbar title="Settings" />;
  if (!ai || !teach) return toolbar;
  const dial = DIALS.find((d) => d.value === teach.dial)!;

  return (
    <>
      {toolbar}
      <Page className="max-w-[680px]">
        <Lead>Connect the free AI, and choose how Gaide guides you.</Lead>
        <div className="flex flex-col gap-7">
          <Group
            title="AI"
            footer={
              <>
                {ai.keyNote && <span className="mb-1 block text-label">{ai.keyNote}</span>}
                {ai.modelNote && <span className="mb-1 block text-label">{ai.modelNote}</span>}
                Get a free key at{" "}
                <a href={KEY_PAGE} target="_blank" rel="noreferrer" className="underline underline-offset-2">
                  Google AI Studio
                </a>{" "}
                (sign in, then Create API key), and paste it here. Gaide checks yours with Google once, then keeps it in your Mac’s Keychain, never in a file. On
                Gemini’s free tier Google may use what’s sent to improve its products. Passwords and card numbers on screen are blanked out
                before anything is sent.
              </>
            }
          >
            <FormRow label="API key">
              {(id) =>
                ai.hasKey ? (
                  <div className="flex items-center gap-2">
                    <Dot state="good" />
                    <span id={id} className="min-w-0 flex-1 text-[13px]">
                      {ai.keychainAvailable ? "Saved in your Keychain" : "Kept in memory for this run (development)"}
                    </span>
                    <Button size="small" onClick={() => void window.api.ai.deleteKey()}>
                      Remove
                    </Button>
                  </div>
                ) : (
                  <KeyForm id={id} />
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
          </Group>

          <Group title="Look" footer="The app, the card on your screen and the notch change together.">
            <LookPicker />
          </Group>

          <Group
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
          </Group>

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
                <p className="text-[13px] text-label-2">Version {status?.version}</p>
              </div>
            </Row>
          </Group>
        </div>
      </Page>
    </>
  );
}

const LOOKS: { value: AppLook; name: string; about: string }[] = [
  { value: "glow", name: "Glow", about: "Black, with a rainbow edge" },
  { value: "terminal", name: "Terminal", about: "Green on black, in pixels" },
];

/** Two small pictures of Gaide, one in each look (drawn in looks.css): the app window, the notch and a card. */
function LookPicker() {
  const look = useLook();
  return (
    <div className="look-picker" role="radiogroup" aria-label="Look">
      {LOOKS.map((l) => (
        <button key={l.value} type="button" role="radio" aria-checked={look === l.value} className="look-choice" onClick={() => void window.api.look.set(l.value)}>
          <span className="look-mini" data-mini={l.value} aria-hidden>
            <i className="mini-win">
              <b />
              <u />
              <u />
            </i>
            <i className="mini-notch" />
            <i className="mini-card">
              <b />
              <u />
              <em />
            </i>
          </span>
          <b>{l.name}</b>
          <span>{l.about}</span>
        </button>
      ))}
    </div>
  );
}
