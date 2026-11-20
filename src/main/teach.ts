// The teaching layer in the main process (PRD §5.5): explains each Claude Code change with the arrow on the file,
// keeps a Claude Code prompt ready for every step, runs the hint ladder, asks predict / explain-back questions,
// and notices when the learner seems stuck.
import { basename, dirname } from "node:path";
import type { AiClient } from "../core/ai/client.ts";
import type { GuideDb } from "../core/db.ts";
import { memoryFor, memoryText } from "../core/memory.ts";
import { diffPriority } from "../core/observe/snapshot.ts";
import { isStarter } from "../core/setup/starter.ts";
import { firstSentence, worthPredicting, type HintLevel } from "../core/prompts/teach.ts";
import { checkExplainBack, explainBackQuestion, explainChange, hint, plainExplanation, predictQuestion, missedStep, promptHelp, saveFirst, StuckDetector, wantsPrompt, type Predict, type PromptHelp } from "../core/teach.ts";
import type { CardTutor, Dial, TeachView, TutorAction } from "../shared/ipc.ts";
import { nextStepAfter, type Plan, type Step } from "../shared/plan.ts";
import type { GuideService } from "./guide.ts";
import type { TurnChanges } from "./observer.ts";

const DIAL = "teach.dial";
const VSCODE = "com.microsoft.VSCode";

export class TeachService {
  private db: GuideDb;
  private ai: AiClient;
  private aiReady: () => boolean;
  private guide: GuideService;
  private send: (v: TeachView) => void;
  /** Two minutes without progress: soon enough to help before they give up, not so soon that it interrupts thinking. */
  private stuck = new StuckDetector({ slowMs: 2 * 60_000 });
  private state: Omit<TeachView, "dial" | "aiReady"> = { explanation: null, prompt: null, hint: null, predict: null, explainBack: null, stuck: null };
  /** The full predict question, including the answer (only shown after they pick). */
  private predictFull: Predict | null = null;
  private stepId: string | null = null;
  private pushTimer: NodeJS.Timeout | undefined;
  private tickTimer: NodeJS.Timeout;
  private thinking: (on: boolean) => void;

  constructor(o: {
    db: GuideDb;
    ai: AiClient;
    aiReady: () => boolean;
    guide: GuideService;
    send: (v: TeachView) => void;
    /** The AI started/finished a hint (the guide character thinks meanwhile). */
    thinking?: (on: boolean) => void;
  }) {
    this.thinking = o.thinking ?? (() => {});
    this.db = o.db;
    this.ai = o.ai;
    this.aiReady = o.aiReady;
    this.guide = o.guide;
    this.send = o.send;
    o.guide.setListener({
      stepShown: (_p, stepId) => void this.stepShown(stepId),
      milestoneDone: (_p, milestoneId) => void this.milestoneDone(milestoneId),
      checked: (detail) => this.checked(detail),
      activity: () => this.stuck.attempted(),
      turn: (c) => void this.turn(c),
    });
    this.tickTimer = setInterval(() => this.tick(), 30_000);
  }

  stop() {
    clearInterval(this.tickTimer);
  }

  dial(): Dial {
    const d = this.db.getState(DIAL);
    return d === "ship" || d === "line" ? d : "big";
  }

  setDial(d: Dial) {
    this.db.setState(DIAL, d);
    this.push();
  }

  view(): TeachView {
    return { dial: this.dial(), aiReady: this.aiReady(), ...this.state };
  }

  /** Sends now, or at most every 50 ms while text streams in. The card's tutor block follows at once. */
  private push(now = true) {
    this.syncTutor();
    if (now) {
      clearTimeout(this.pushTimer);
      this.pushTimer = undefined;
      this.send(this.view());
    } else if (!this.pushTimer) {
      this.pushTimer = setTimeout(() => {
        this.pushTimer = undefined;
        this.send(this.view());
      }, 50);
    }
  }

  // ---------- the tutor on the card ----------

  /** The hint and the stuck offer, as the card's tutor block (the window shows them too). */
  private tutorCard(): CardTutor | null {
    const h = this.state.hint;
    if (h?.error) return { state: "error", text: `Gaide couldn’t answer: ${h.error}` };
    if (h && !h.done) return { state: "thinking", text: h.text.trim() ? h.text : "Gaide is looking at your code and your screen" };
    if (h) return { state: "answer", text: h.text.trim(), more: h.level !== "show" };
    if (this.state.stuck && this.aiReady()) return { state: "offer", text: this.state.stuck };
    return null;
  }

  private syncTutor() {
    this.guide.setTutor(this.stepId, this.tutorCard(), this.aiReady());
  }

  /** A button in the card's tutor block: look now, one level deeper, or close it. */
  tutorAction(action: TutorAction) {
    if (action === "close") {
      this.state.hint = null;
      this.state.stuck = null;
      return this.push();
    }
    if (!this.aiReady()) return;
    const h = this.state.hint;
    if (h && !h.done) return; // still answering
    // First the cause and the idea behind it; "more" gives the fix itself.
    const level: HintLevel = action === "more" && h ? (h.level === "nudge" ? "hint" : "show") : "hint";
    this.state.stuck = null;
    void this.askHint(level);
  }

  private planAndStep(): { plan: Plan; step: Step | null } | null {
    const plan = this.guide.activePlan();
    if (!plan) return null;
    const step = plan.milestones.flatMap((m) => m.steps).find((s) => s.id === this.stepId) ?? null;
    return { plan, step };
  }

  private log(kind: "hint_shown" | "explanation_given" | "understanding" | "error_seen" | "stuck", text: string, data: Record<string, unknown>) {
    const ps = this.planAndStep();
    this.db.logEvent({ projectId: ps?.plan.id ?? null, stepId: this.stepId, kind, text, data });
  }

  // ---------- a new step ----------

  private async stepShown(stepId: string | null) {
    this.stepId = stepId;
    this.stuck.step(stepId);
    this.state.hint = null;
    this.state.stuck = null;
    this.state.predict = null;
    this.predictFull = null;
    this.state.prompt = null;
    const ps = this.planAndStep();
    if (!ps?.step) return this.push();
    const step = ps.step;
    const isBuild = ps.plan.milestones.find((m) => m.steps.some((s) => s.id === step.id))?.kind === "build";
    // The Claude Code prompt: cached (often written while the step before was on), or written now.
    const forClaude = wantsPrompt(ps.plan, step);
    const cached = this.db.getCached<PromptHelp>("prompt", step.id);
    if (forClaude) this.state.prompt = { stepId: step.id, loading: false };
    if (cached && forClaude) {
      this.state.prompt = { stepId: step.id, ...cached, loading: false };
      this.guide.setStepPrompt(step.id, cached.prompt); // the guide's bubble offers it to copy
    } else if (forClaude && this.aiReady()) void this.writePrompt();
    // The next step's prompt is written now, so its Copy button is there the moment that step comes up.
    const next = nextStepAfter(ps.plan, step.id);
    if (next && wantsPrompt(ps.plan, next) && !this.db.getCached("prompt", next.id) && this.aiReady()) void this.promptFor(ps.plan, next).catch(() => {});
    // Predict before you run (not when they just want to ship).
    // Not in the starter: its questions are pre-written (predict.ts: the guess on the card), and it makes no AI calls but
    // the ones the learner asks for (PRD §10). An AI plan's step named like a starter step still gets its own question.
    if (isBuild && this.dial() !== "ship" && worthPredicting(step) && !isStarter(ps.plan) && this.aiReady())
      void this.preparePredict(ps.plan, step);
    this.push();
  }

  /** Prompts on their way, by step id: a step that comes up while its prompt is being written waits for that one. */
  private writing = new Map<string, Promise<PromptHelp>>();

  /** Writes a step's Claude Code prompt (once at a time per step), saves it, and hands it to the guide's bubble. */
  private promptFor(plan: Plan, step: Step): Promise<PromptHelp> {
    let p = this.writing.get(step.id);
    if (!p) {
      p = promptHelp(this.ai, plan, step)
        .then((r) => {
          this.db.setCached("prompt", step.id, r);
          this.guide.setStepPrompt(step.id, r.prompt);
          return r;
        })
        .finally(() => this.writing.delete(step.id));
      this.writing.set(step.id, p);
    }
    return p;
  }

  async writePrompt() {
    const ps = this.planAndStep();
    if (!ps?.step || this.state.prompt?.loading) return;
    const stepId = ps.step.id;
    this.state.prompt = { stepId, loading: true };
    this.push();
    try {
      const r = await this.promptFor(ps.plan, ps.step);
      if (this.stepId === stepId) this.state.prompt = { stepId, ...r, loading: false };
    } catch (e) {
      if (this.stepId === stepId) this.state.prompt = { stepId, loading: false, error: (e as Error).message };
    }
    this.push();
  }

  private async preparePredict(plan: Plan, step: Step) {
    if (this.db.getCached("predicted", step.id)) return; // already answered once
    try {
      const q = this.db.getCached<Predict>("predict", step.id) ?? (await predictQuestion(this.ai, plan, step));
      this.db.setCached("predict", step.id, q);
      if (this.stepId !== step.id) return;
      this.predictFull = q;
      this.state.predict = { stepId: step.id, question: q.question, options: q.options, picked: null };
      this.push();
    } catch {
      /* a missing question is fine */
    }
  }

  predict(option: number) {
    const p = this.state.predict;
    const q = this.predictFull;
    if (!p || !q || p.picked !== null || !Number.isInteger(option) || option < 0 || option >= q.options.length) return;
    this.state.predict = { ...p, picked: option, answer: q.answer, why: q.why };
    this.db.setCached("predicted", p.stepId, { option });
    this.log("understanding", q.question, { kind: "predict", correct: option === q.answer, picked: q.options[option] });
    this.push();
  }

  // ---------- Claude Code changed files: explain it, arrow on the file ----------

  private async turn(c: TurnChanges) {
    this.stuck.attempted();
    const ps = this.planAndStep();
    if (!ps) return;
    const files = c.files.map((f) => ({ path: f.path, added: f.added, removed: f.removed }));
    const plain = plainExplanation(c.files);
    if (plain) {
      this.state.explanation = { at: c.at, files, text: plain, done: true };
      this.log("explanation_given", plain, { files: files.map((f) => f.path), plain: true });
      return this.push();
    }
    if (!this.aiReady()) {
      // Still show what changed; the explanation needs the AI.
      this.state.explanation = { at: c.at, files, text: "", done: true, error: "Connect the AI in Settings to have changes like this explained." };
      return this.push();
    }
    const explanation = { at: c.at, files, text: "", done: false };
    this.state.explanation = explanation;
    this.push();
    let pointed = false;
    // The arrow goes to the learner's code that changed most (never a lockfile or an icon).
    const main = [...c.files].sort((a, b) => diffPriority(a.path) - diffPriority(b.path) || b.added + b.removed - (a.added + a.removed))[0];
    try {
      await explainChange(this.ai, {
        plan: ps.plan,
        step: ps.step,
        files: c.files,
        diff: c.diff,
        truncated: c.truncated,
        dial: this.dial(),
        memory: memoryText(memoryFor(this.db, ps.plan.id)),
        onText: (piece) => {
          if (this.state.explanation !== explanation) return false; // a newer change replaced this one
          explanation.text += piece;
          const first = !pointed && firstSentence(explanation.text);
          if (first) {
            pointed = true;
            void this.pointAtFile(main?.path, first);
          }
          this.push(false);
        },
      });
      explanation.done = true;
      if (!pointed && explanation.text) void this.pointAtFile(main?.path, firstSentence(explanation.text + ".") ?? explanation.text.slice(0, 120));
      this.log("explanation_given", explanation.text, { files: files.map((f) => f.path) });
    } catch (e) {
      Object.assign(explanation, { done: true, error: (e as Error).message });
    }
    this.push();
  }

  /** Arrow on the file in VS Code's file list (or the closest folder that's showing), with the first sentence. */
  private async pointAtFile(path: string | undefined, text: string) {
    let tip: { x: number; y: number } | null = null;
    if (path) {
      const names = [basename(path)];
      for (let d = dirname(path); d !== "." && d !== "/"; d = dirname(d)) names.push(basename(d));
      for (const name of names) {
        const found = await this.guide.locate({ bundleId: VSCODE, query: { role: "AXRow", subrole: "AXOutlineRow", text: name, match: "exact" } });
        if ("tip" in found) {
          tip = found.tip;
          break;
        }
      }
    }
    await this.guide.lendArrow(tip, text, 7000);
  }

  // ---------- the hint ladder ----------

  async askHint(level: HintLevel, question?: string, auto?: { sameError: string }) {
    const ps = this.planAndStep();
    if (!ps?.step || !this.aiReady()) return;
    const current: NonNullable<TeachView["hint"]> = { level, question: question?.trim() || undefined, text: "", done: false, auto: !!auto };
    this.state.hint = current;
    this.push();
    this.thinking(true);
    try {
      // What the tutor looks at: their files for this step, and the window in front (often the terminal's error).
      const { unsaved, ...looks } = await this.guide.tutorLooks(ps.step);
      if (this.state.hint !== current) return;
      // Lines typed but not saved: the AI would see an empty or old file. Plain code says to save first.
      // A step skipped earlier left out the lines this one needs: say which (plain code knows; an AI would guess).
      const missed = unsaved.length ? null : missedStep(ps.plan, ps.step, looks.code);
      if (unsaved.length || missed) {
        current.text = missed ?? saveFirst(unsaved);
        current.done = true;
        this.log("hint_shown", current.text, { level, question: current.question ?? null, auto: !!auto, plain: missed ? "missed-step" : "unsaved" });
        this.push();
        return;
      }
      await hint(this.ai, {
        ...looks,
        plan: ps.plan,
        step: ps.step,
        level,
        dial: this.dial(),
        waiting: this.guide.view().run?.current?.detail ?? "",
        minutesOnStep: this.stuck.minutesOnStep(),
        lastChangeFiles: this.state.explanation?.files.map((f) => f.path) ?? [],
        question: current.question,
        sameErrorTwice: auto?.sameError,
        memory: memoryText(memoryFor(this.db, ps.plan.id)),
        onText: (piece) => {
          if (this.state.hint !== current) return false;
          current.text += piece;
          this.push(false);
        },
      });
      current.done = true;
      this.log("hint_shown", current.text, { level, question: current.question ?? null, auto: !!auto });
    } catch (e) {
      Object.assign(current, { done: true, error: (e as Error).message });
    } finally {
      this.thinking(false);
    }
    this.push();
  }

  // ---------- stuck ----------

  private checked(detail: string) {
    const r = this.stuck.checked(detail);
    if (r?.kind !== "same-error") return;
    // PRD: "the same error twice triggers an explanation first".
    this.state.stuck = `The same problem came back: ${detail}`;
    this.log("error_seen", detail, { twice: true });
    // With an AI, the card itself shows the explanation (its tutor block): nothing else to say first.
    if (!this.aiReady()) return void this.guide.lendArrow(null, "Same problem twice: Gaide's window shows what its check sees", 5000);
    void this.askHint("hint", undefined, { sameError: detail });
  }

  private tick() {
    const r = this.stuck.tick();
    if (r?.kind !== "slow" || !this.stepId) return;
    // Without an AI the nudge buttons are off (the starter needs none): point to what's there, the step in full and
    // what Gaide's check sees.
    const ai = this.aiReady();
    this.state.stuck = ai
      ? `Stuck for ${r.minutes} minutes? Gaide can look at your code and your screen and tell you what it sees.`
      : `No progress for ${r.minutes} minutes. Read the step again in full, and what "Gaide checked" says under it.`;
    this.log("stuck", "", { minutes: r.minutes });
    // With an AI, the offer is on the card (its tutor block), where they're looking.
    if (!ai) void this.guide.lendArrow(null, "Stuck? Gaide's window has the step in full, and what its check sees", 6000);
    this.push();
  }

  // ---------- explain it back ----------

  private async milestoneDone(milestoneId: string) {
    const plan = this.guide.activePlan();
    const m = plan?.milestones.find((x) => x.id === milestoneId);
    // Not in the starter: it makes no AI calls but the ones the learner asks for (PRD §10).
    if (!plan || !m || m.kind !== "build" || this.dial() === "ship" || isStarter(plan) || !this.aiReady()) return;
    this.state.explainBack = { milestoneId, milestone: m.title, loading: true };
    this.push();
    try {
      const question = this.db.getCached<string>("explain-back", m.id) ?? (await explainBackQuestion(this.ai, plan, m));
      this.db.setCached("explain-back", m.id, question);
      this.state.explainBack = { milestoneId, milestone: m.title, question, loading: false };
      void this.guide.lendArrow(null, `${m.title} is done! One quick question in Gaide`, 5000);
    } catch (e) {
      this.state.explainBack = { milestoneId, milestone: m.title, loading: false, error: (e as Error).message };
    }
    this.push();
  }

  async explainBack(answer: string) {
    const eb = this.state.explainBack;
    const plan = this.guide.activePlan();
    if (!eb?.question || !plan || !answer.trim()) return;
    this.state.explainBack = { ...eb, answer, loading: true };
    this.push();
    try {
      const v = await checkExplainBack(this.ai, plan, eb.question, answer);
      this.state.explainBack = { ...eb, answer, loading: false, ...v };
      this.log("understanding", eb.question, { kind: "explain_back", verdict: v.verdict, milestoneId: eb.milestoneId });
    } catch (e) {
      this.state.explainBack = { ...eb, answer, loading: false, error: (e as Error).message };
    }
    this.push();
  }

  dismiss(what: "explanation" | "hint" | "explainBack" | "stuck") {
    this.state[what] = null;
    this.push();
  }
}
