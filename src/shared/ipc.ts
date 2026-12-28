// The contract between the windows (renderer) and the main process. Windows only get `window.api`.
import type { SkillView } from "../core/skills.ts";
import type { ConceptId } from "./concepts.ts";
import type { Copyable } from "./bubble.ts";
import type { CodingAiId } from "./codingAi.ts";
import type { Point, Rect } from "./pointing.ts";
import type { Check, OwnValue, Plan, Profile, ProjectIdea, Step, TargetRef } from "./plan.ts";

export type AppStatus = {
  appName: string;
  version: string;
  model: string;
};

/** Main → overlay window. Coordinates are relative to the overlay (= the display it covers). */
/** Settings → Guide: how the guide looks on screen. Both show the same steps, checks and words (PRD §5.9). */
/** How all of Gaide looks (Settings → Look): the app, the card and the notch together (renderer/src/looks.css). */
export const APP_LOOKS = ["glow", "terminal"] as const;
export type AppLook = (typeof APP_LOOKS)[number];
export const DEFAULT_APP_LOOK: AppLook = "glow";
export const isAppLook = (v: unknown): v is AppLook => (APP_LOOKS as readonly unknown[]).includes(v);

export const GUIDE_LOOKS = ["cursor", "character"] as const;
export type GuideLook = (typeof GUIDE_LOOKS)[number];
export const DEFAULT_GUIDE_LOOK: GuideLook = "cursor";

/**
 * The cursor guide's card: the step on screen, in three numbered callouts. (1) `text` (the point event's words: what
 * to do, here), (2) `type`: what to type (or what Gaide runs), (3) `why`: one line on why it matters.
 */
/** A guess before a step, on the cursor guide's card: what's about to happen, the question, and the choices. */
/** `label`: the block's name in place of "Guess first" (a review question from last time). */
export type CardGuess = { about: string; question: string; options: string[]; picked: number | null; label?: string };
/** How the guess before the last step went (shown with the next step). `right` null: it can't be told (no score). */
export type GuessResult = { title: string; right: boolean | null; text: string };

export type StepCard = {
  title: string;
  /** Its place in the plan, from 1. */
  n: number;
  of: number;
  type?: string;
  /** `type` is what Gaide runs for the learner, not what they type. */
  gaideRuns?: boolean;
  /** `type` is lines the AI wrote: the learner pastes them (the card says so), and types only their own. */
  owner?: "ai" | "codingAi";
  /** Examples in `type` that the learner must change to their own (an email Gaide doesn't know): marked on the card. */
  own?: OwnValue[];
  why?: string;
  /** What the lines to type do (with the code, on its last part). */
  explain?: string;
  /** A short note for each line of `type` ("" for none), shown under the line. */
  notes?: string[];
  /** A step that changes one line: where it is in the learner's file now, and what changes ("change `50` to `150`"). */
  line?: { n: number; change: string };
  /** (1): what to do now, in the step's place. */
  say: string;
  /** The app the step happens in (Terminal, VS Code), for the card's action strip. Not while it says how to get there. */
  app?: string;
  /** The step happens in a browser, on a web page: the card waits in a bottom corner, not over the page (pointing.ts cornered). */
  browser?: boolean;
  /** The spot the arrow points at now (a named button, like "Install"): its chip on the strip is marked. */
  at?: string;
  /** A question to guess before the step ("predict, then check"), answered on the card. `picked`: their choice, null until then. */
  guess?: CardGuess;
  /** A line to read first (make a guess in Gaide's window). */
  note?: string;
  /** How the guess before the step just done went: the "check" of predict, then check. */
  result?: GuessResult;
  /** What to work out to fill in the blanks in `type` (gone once they asked to be shown). */
  think?: string;
  /** What is wrong in the learner's work now, and why (a check's hint, once they paused; or what Gaide saw when it ran their file). */
  hint?: string;
  /** What the learner's last run showed, in their own numbers (the step just done), at the top of the card. */
  ran?: { title: string; text: string };
  /** On a milestone's first step: what this part is for. `project`: on the first build part, what the whole project is. */
  intro?: CardIntro;
  /** Gaide's AI tutor, on the card (see CardTutor). */
  tutor?: CardTutor;
  /** Claude's turn (With Claude), see CardClaude. */
  claude?: CardClaude;
  /** With an AI and no tutor block yet: a check's hint (`hint`) gets a button to have Gaide look at the cause. */
  canAsk?: boolean;
  /** macOS doesn't let Gaide use Accessibility (never given, or lost after an update): no arrow, and a way to fix it. */
  noPermission?: boolean;
  /**
   * Gaide is doing this step itself (one-time setup): when it started (ms since 1970), and about how many minutes it
   * takes. The card counts up from it, so a long install doesn't look stuck.
   */
  running?: { since: number; minutes: number };
};

export type CardIntro = { part: string; goal: string; project?: string };

/** A button in the tutor block on the card: ask Gaide's AI to look, go one level deeper, or close the block. */
/** `line`: open the learner's file in VS Code at the line a step changes (not the AI: a link to VS Code). */
/** `see`: bring Gaide's window forward at the step, where its interactive picture is (shared/concepts.ts). */
/** `permission`: open System Settings at Accessibility, and Gaide's window at its help (the permission is off). */
/** `showme`, `follow`, `turn-N`/`turn-unsure`, `claude-close`: the Claude block (CardClaude): open the file, Follow
 * Along on or off, a pick in the guess after Claude's turn, and closing the turn's explanation. */
export const TUTOR_ACTIONS = ["help", "more", "close", "line", "see", "permission", "showme", "follow", "turn-0", "turn-1", "turn-2", "turn-3", "turn-unsure", "claude-close", "review-ok", "picture", "picture-close", "picture-try", "pick-0-0", "pick-0-1", "pick-0-2", "pick-1-0", "pick-1-1", "pick-1-2", "pick-2-0", "pick-2-1", "pick-2-2", "decide-gaide", "decide-open", "walk-next", "walk-back"] as const;
export type TutorAction = (typeof TUTOR_ACTIONS)[number];

/**
 * The tutor on the card: Gaide's AI looks at the learner's file and screen and answers there, where they look.
 * `offer`: Gaide thinks they're stuck and offers to look (`text` says why). `thinking`: it's looking. `answer`: what it
 * found (`more`: a deeper level is there). `error`: the AI didn't answer (`text` says why).
 */
/**
 * Claude's turn, on the card (With Claude): what it writes now (`live`), the guess on one key line after the turn
 * (`guess`; `answer` and `why` once picked), then what it changed (`explained`). The same as Gaide's window shows.
 */
export type CardClaude =
  /** `spot`: where Claude's line is on screen (global points), when VS Code shows it: the card stands under it. */
  | { state: "live"; text: string; file: string; line?: number; words?: string; part?: string; follow: boolean; picture?: { label: string }; spot?: Rect; hidden?: boolean }
  /**
   * After Claude's turn, at the learner's own speed: each part Claude wrote, one at a time (`at` of `of`). VS Code
   * boxes its words in pink; Next goes on, and after the last part come the review and the guess.
   */
  | { state: "walk"; at: number; of: number; part: string; words?: string; file: string; line?: number; text: string; spot?: Rect; hidden?: boolean }
  /** Step 6: the picture of an idea Claude's code just added (a ReLU, a Conv2d, a split), the card opened wider. */
  | { state: "picture"; id: ConceptId; label: string }
  | { state: "guess"; file: string; line: string; question: string; options: string[]; picked: number | "not sure" | null; answer?: number; why?: string; label?: string }
  /** A problem Gaide's plain-code review found in Claude's line, shown and explained (the first time; no question). */
  | { state: "review"; title: string; file: string; line: number; code: string; why: string; fix: string }
  /**
   * Step 5, Decide: the learner makes the request. "choices": each setting picked on the card (with why); "gaps" and
   * "write": the text is typed in Gaide's window (the card can't take keys). Copy waits until every check is ok.
   */
  | { state: "decide"; level: "choices" | "gaps" | "write"; choices: { name: string; options: string[]; picked: number; why: string }[]; checks: { label: string; ok: boolean }[]; ok: boolean }
  /** Training now: the live loss chart (metrics.jsonl), with the overfitting alert when the rule saw it. */
  | { state: "chart"; points: { epoch: number; train?: number; test?: number }[]; overfit: { best: number; text: string } | null }
  | { state: "explained"; ai: string; files: { path: string; added: number; removed: number }[]; text: string; done: boolean; error?: string; picture?: { label: string } };

export type CardTutor =
  | { state: "offer"; text: string }
  | { state: "thinking"; text: string }
  | { state: "answer"; text: string; more: boolean }
  | { state: "error"; text: string };

export type OverlayEvent =
  /**
   * `typing`: the tip is where you type (a text cursor): the guide keeps that line clear. `copy`: the step's command
   * (or link): the bubble gets a Copy button for it.
   */
  | { type: "point"; tip: Point; from: Point; display: Rect; text: string; arrow: boolean; typing?: boolean; area?: Rect | null; copy?: Copyable | null; look: GuideLook; card?: StepCard | null }
  | { type: "hide" }
  | { type: "reset" }
  /** A step just passed: the guide character cheers (the next "point" may follow right away). */
  | { type: "celebrate" }
  /** The AI is (or has stopped) working on an answer: the character shows a thinking pose. */
  | { type: "think"; on: boolean }
  /**
   * The cursor is on the bubble or the character: that part turns see-through, so it doesn't hide your work. On the
   * Copy button (`copy`), the bubble stays as it is and the button takes the click.
   */
  /** `choice`: the guess choice on the card the cursor is on (-1: none). */
  | { type: "peek"; bubble: boolean; guy: boolean; copy: boolean; choice: number; done: boolean };

/**
 * Overlay window → main: where the bubble, its Copy button and the character's body are (overlay coordinates;
 * null = not shown). The overlay lets clicks through and gets no mouse events, so the main process watches the cursor
 * for it. Only while the cursor is on the Copy button does the overlay take clicks.
 */
/** `choices`: the card's guess choices, which take clicks like the Copy button (empty: none to answer). */
/** `done`: the card's Done button, which takes clicks like the Copy button. */
/** `pages`: the card's Back and Next buttons (a step in parts), which take clicks like Done. */
/** `terms`: the card's hard words, each a button that shows what it means. */
/** `grip`: the card's top bar, to drag it by (it takes the press like a button). */
export type OverlayZones = { bubble: Rect | null; guy: Rect | null; copy: Rect | null; choices: Rect[]; done: Rect | null; tutor: (Rect & { action: TutorAction })[]; pages: Rect[]; terms: Rect[]; grip: Rect | null };

/** The step runner's state (src/core/runner.ts), for the project page. */
export type RunnerView = {
  projectId: string;
  title: string;
  steps: { id: string; title: string; status: Step["status"]; milestone: string }[];
  current: null | {
    id: string;
    title: string;
    instructions: string;
    /** In plain words, what "done" looks like (shown while waiting). */
    doneWhen: string;
    /** What shows on screen right after the action, when it worked. */
    expect?: string;
    /** Why this step matters (one or two sentences). */
    why: string;
    /** Plain code can't tell whether this step is done: the learner says so (the Done button). */
    ask: boolean;
    bubble: string;
    copyText?: string;
    /** Why the check hasn't passed yet. */
    detail: string;
    /** `detail` is a hint about the learner's own work: shown in the window, not only on hover. */
    hinted?: boolean;
    needs?: "project" | "githubUser" | "liveUrl";
    targetFound: boolean;
    /** The step's lines are the AI's (the learner pastes them). */
    owner?: "ai" | "codingAi";
    /** Skipping this step breaks a later one: which, said before Skip Step skips it. */
    skipWarning?: string;
  };
  paused: boolean;
  finished: boolean;
  /** A project has been picked (the plan goes past setup). */
  hasBuild: boolean;
  /** Milliseconds from the last check passing to the next arrow being shown. */
  lastAdvanceMs?: number;
};

/** Guiding the active project: what the project page and the sidebar show. */
export type GuideView = {
  /** The active project's steps, or null before setup starts. */
  run: RunnerView | null;
  /** Guiding has been started (or continued) since the app opened. */
  started: boolean;
  githubUser: string | null;
  liveUrl: string | null;
  projectDir: string | null;
  projectsDir: string;
  accessibility: boolean;
  /** The guide sees each turn of the coding AI in this project (Claude Code's hooks, or the files for Codex). */
  aiConnected: boolean;
  /** What Claude Code changed in its last turn (file names and line counts only). */
  lastChange: { at: string; files: { path: string; status: string; added: number; removed: number }[] } | null;
  /** Steps whose checks already passed when guiding started (done on this Mac before), and the step it landed on. */
  alreadyDone: { projectId: string; stepId: string; count: number } | null;
  /** The coach (core/coach.ts), for the step on screen. */
  coach: CoachView;
  /** Settings → Guide: the cursor and its card, or the 3D character. */
  look: GuideLook;
};

/** Who does the current step, and how much help the learner gets. */
export type CoachView = {
  /**
   * One-time setup that Gaide can do itself, once the learner says yes. `state`: "offer" (waiting for the yes),
   * "running", "ran" (the step's check has the last word), "failed" (the learner does it; `output` says what happened).
   */
  setup: { command: string; state: "offer" | "running" | "ran" | "failed"; output: string } | null;
  /** The learner said yes to every setup step of this kind: Gaide does them as they come up. */
  autoSetup: boolean;
  /** The learner's own step: how much help it gets from their record. Null: no skill to get better at (the step shows as written). */
  help: { skill: string; level: "show" | "type" | "recall"; note: string; revealed: boolean; /** What to type, shown without a Copy button. */ typed?: string } | null;
  /** What happened at the last step they did themselves (shown once, with the next step). */
  lastWin: { title: string; text: string } | null;
  /** A question before this step ("predict, then check"): `guess` is their choice, null until they answer. */
  predict: { about: string; question: string; options: string[]; guess: number | null } | null;
  /** How their guess at the last step went (shown once, with the next step). `right` null: it couldn't be told. */
  lastGuess: { title: string; text: string; right: boolean | null } | null;
  /** Their record: each skill they have practised, and how much help it gets now. */
  skills: { label: string; level: "show" | "type" | "recall"; solo: number; helped: number }[];
};

/** Settings → AI. Never contains the key itself. */
export type AiView = {
  /** An AI can answer now (a key is saved): ⌥G and the hint buttons work. */
  ready: boolean;
  model: string;
  hasKey: boolean;
  keyNote: string;
  /** The Gemini model in use (set in Settings, or the default), and what the last change to it came to. */
  geminiModel: string;
  defaultGeminiModel: string;
  modelNote: string;
  /** False in development runs with a throwaway database. */
  keychainAvailable: boolean;
};

/** The new-project picker, and the active project's plan editor and finish line. */
export type IdeaPreview = { state: "loading" } | { state: "ready"; html: string } | { state: "none" };

/** A picture the learner's code drew, kept when its step was done (src/core/pictures.ts). */
export type Picture = {
  stepId: string;
  /** The step that drew it ("Train for 10 rounds"). */
  title: string;
  /** The file's name in the project ("loss.png"). Pictures of the same file are runs to compare. */
  file: string;
  /** What to look for in it: the step's `look`, else what the step said to expect. */
  look: string;
  /** The kept copy, as a data: URL the page can show. */
  src: string;
};

export type PlanView = {
  profile: Profile | null;
  ideas: ProjectIdea[];
  /** The picture of each idea's finished project (same order as `ideas`): still coming, a cleaned page, or none (the card shows its sketch). */
  previews: IdeaPreview[];
  busy: "ideas" | "plan" | "replan" | null;
  error: string;
  /** The active project's course while Gaide writes its parts (the learner already works on the first ones). */
  writing: { projectId: string; done: number; total: number; error: string } | null;
  /** The active project's plan (setup milestone included). */
  plan: Plan | null;
  /** Who writes the active project's code (shared/mode.ts), or null: it can't switch (the starter, older plans). */
  mode: "hand" | "claude" | null;
  /** The active project's chapters, when it comes from a course in chapters; else null. */
  chapters: ChapterView[] | null;
  /** A project has been picked (the plan has build milestones). */
  picked: boolean;
  aiReady: boolean;
  /** Tested courses (src/core/courses): fixed plans played step by step with real data. They need no AI to start. */
  courses: CourseCard[];
  /** Wrap-up (PRD §5.7). */
  wrapup: {
    liveUrl: string | null;
    /** null = not checked yet. */
    liveOk: boolean | null;
    liveNote: string;
  };
  /** What the guide remembers about the learner (src/core/memory.ts). */
  memory: { stepsDone: number; understood: string[]; struggled: string[]; hardSteps: string[]; predictions: { right: number; total: number } } | null;
  /** The pictures the learner's code drew, kept when each step was done, in plan order (src/core/pictures.ts). */
  pictures: Picture[];
  /** The learner's scores, run by run (core/scores.ts): each run step's saved error or accuracy, oldest first. */
  scores: { step: string; label: string; value: number; lowerIsBetter: boolean; unit?: string }[];
};

/**
 * One chapter of a course in chapters. `added`: its parts are in the project (`milestoneIds`, in order). `written`:
 * its parts exist, so it can be added; a chapter not written yet is "coming".
 */
export type ChapterView = { title: string; goal: string; hours: number; milestoneIds: string[]; added: boolean; written: boolean };

/** A tested course on the new-project page. */
export type CourseCard = {
  id: string;
  title: string;
  pitch: string;
  /** Why this project teaches well, and what the learner has at the end: the overview page (Pick.tsx). */
  whyItFits: string;
  finished: string;
  skills: string[];
  parts: number;
  steps: number;
  hours: number;
  /** Each part's title, goal and step titles: the plan page. In a course in chapters: chapter 1's. */
  outline: { title: string; goal: string; steps: string[] }[];
  /** A course in chapters: each chapter (written, or still coming); null for a one-piece course. */
  chapters: { title: string; goal: string; hours: number; written: boolean }[] | null;
};

export type StepPatch = Partial<{
  title: string;
  instructions: string;
  whyItMatters: string;
  doneWhen: string;
  expect: string;
  estimatedMinutes: number;
  bubble: string;
  check: Check;
  target: TargetRef;
}>;

export type NewStepInput = {
  title: string;
  instructions: string;
  whyItMatters: string;
  doneWhen: string;
  estimatedMinutes: number;
  searchTerms: string[];
  check: Check;
  bubble: string;
};

export type PlanEdit =
  | { op: "updateStep"; stepId: string; patch: StepPatch }
  | { op: "addStep"; milestoneId: string; step: NewStepInput; position?: number }
  | { op: "deleteStep"; stepId: string }
  /** A skipped step back on the list: it becomes the step to do if it's the first open one. */
  | { op: "reopenStep"; stepId: string }
  | { op: "moveStep"; stepId: string; milestoneId: string; position: number }
  | { op: "updateMilestone"; milestoneId: string; patch: { title?: string; goal?: string } }
  | { op: "addMilestone"; title: string; position?: number }
  | { op: "deleteMilestone"; milestoneId: string }
  | { op: "moveMilestone"; milestoneId: string; position: number };

export type Dial = "ship" | "big" | "line";
export type HintLevel = "nudge" | "hint" | "show";

/** The teaching layer, for the project page (PRD §5.5). */
export type TeachView = {
  dial: Dial;
  aiReady: boolean;
  /** What Claude Code just changed, explained (streams in). */
  explanation: { at: string; files: { path: string; added: number; removed: number }[]; text: string; done: boolean; error?: string } | null;
  /** While the coding AI writes: the ML part it is writing now, in plain words (core/observe/liveParts.ts, no AI). */
  /** `words`: the words on the line that make it this part (VS Code boxes them in pink; the card names them). */
  live: { part: string; what: string; text: string; file: string; line?: number; words?: string; spot?: Rect; hidden?: boolean } | null;
  /** After the coding AI's turn: its parts, one at a time, before the review and the guess (`at`: the one shown). */
  walk: { at: number; parts: { part: string; what: string; text: string; file: string; line?: number; words?: string }[]; spot?: Rect; hidden?: boolean } | null;
  /** Follow along (the learner turns it on): Gaide's helper in VS Code opens each file Claude writes, keyboard left where it is. */
  follow: boolean;
  /**
   * After the coding AI's turn: a guess on one key line it wrote, about a part whose live card they saw. `picked`: their
   * choice, or "not sure"; `answer` and `why` are only sent once they've picked. The explanation waits until then.
   */
  turnGuess: { part: string; file: string; line: string; question: string; options: string[]; picked: number | "not sure" | null; answer?: number; why?: string; label?: string } | null;
  /**
   * After the coding AI's turn: a problem the plain-code review (core/codeReview.ts) found on a line it added, shown
   * and explained. Later times the same problem comes as a question (in `turnGuess`, with a `label`).
   */
  review: { kind: string; title: string; file: string; line: number; code: string; why: string; fix: string } | null;
  /**
   * The live loss chart: metrics.jsonl in the project, one point per epoch (core/metrics.ts). `overfit`: the test loss
   * went up 2 epochs in a row while the train loss went down; `best` is the epoch to stop near.
   */
  /** Decide (core/decide.ts): the learner's request for the step on screen, its level, picks and checklist. */
  decide: {
    stepId: string;
    level: "choices" | "gaps" | "write";
    choices: { name: string; options: string[]; why: string[]; picked: number }[];
    text: string;
    checks: { label: string; ok: boolean }[];
    ok: boolean;
    /** They asked for Gaide's version: this request doesn't count toward the next level. */
    gaide: boolean;
  } | null;
  /** An idea with a picture that Claude's code added this turn (shared/concepts.ts pictureInCode): offered, or open. */
  picture: { id: ConceptId; label: string; open: boolean } | null;
  metrics: { points: { epoch: number; train?: number; test?: number }[]; overfit: { at: number; best: number; text: string } | null } | null;
  /** The Claude Code prompt for the current step. */
  prompt: { stepId: string; prompt?: string; tip?: string; loading: boolean; error?: string } | null;
  /** The latest answer from the hint ladder (streams in). */
  hint: { level: HintLevel; question?: string; text: string; done: boolean; auto?: boolean; error?: string } | null;
  /** Predict before you run. `answer` is only sent once they've picked. */
  predict: { stepId: string; question: string; options: string[]; picked: number | null; answer?: number; why?: string } | null;
  /** Explain it back, at the end of a milestone. */
  explainBack: { milestoneId: string; milestone: string; question?: string; answer?: string; verdict?: "solid" | "partly" | "not yet"; reply?: string; loading: boolean; error?: string } | null;
  /** Why the guide thinks they might be stuck. */
  stuck: string | null;
};

/** The hotkey panel (PRD §5.8). The screen text itself never goes to a window, only whether there was some. */
export type AskView = {
  screen: { app: string; window?: string; hasText: boolean } | null;
  turns: { question: string; answer: string; done: boolean; error?: string; firstMs?: number }[];
  aiReady: boolean;
};

/** One project on the home page. */
export type ProjectSummary = {
  id: string;
  title: string;
  pitch: string;
  /** Steps behind the learner: done or skipped. */
  done: number;
  /** A project from a course in chapters: the chapter it is in (1 = the first), of how many, and how much of that chapter's own steps are done (0 to 1; a skipped one isn't); else null. */
  chapter: { at: number; of: number; title: string; share: number } | null;
  /** Of those, the ones skipped (not done: the Plan can bring each one back). */
  skipped: number;
  total: number;
  /** The step they're on (null when every step is done). */
  currentStep: string | null;
  currentMilestone: string | null;
  /** Every step in plan order, so Home can draw the stack (a plate per milestone) when the guide is not running. */
  steps: { title: string; status: Step["status"]; milestone: string }[];
  updatedAt: string;
  active: boolean;
  /** The project's folder, with ~ for the home folder. */
  folder: string | null;
};

export type HomeView = {
  projects: ProjectSummary[];
  aiReady: boolean;
};

export type Api = {
  getStatus: () => Promise<AppStatus>;
  look: {
    /** The look when this window opened (known before the first draw, so no window flashes in the other one). */
    first: AppLook;
    set: (look: AppLook) => Promise<void>;
    onChange: (callback: (look: AppLook) => void) => () => void;
  };
  /** The app menu asks the window to show a page (e.g. "#/new"). */
  onNavigate: (callback: (route: string) => void) => () => void;
  onOverlay: (callback: (ev: OverlayEvent) => void) => () => void;
  /** The overlay says where its bubble and character are (see OverlayZones). */
  overlayZones: (zones: OverlayZones) => void;
  /** The bubble's Copy button was clicked: the main process puts the step's command on the clipboard. */
  overlayCopy: () => Promise<boolean>;
  /** A guess choice on the card was clicked (its number). */
  overlayGuess: (choice: number) => Promise<boolean>;
  /** The card's "Done" button was clicked. */
  overlayDone: () => Promise<void>;
  /** A button in the card's tutor block was clicked. */
  overlayTutor: (action: TutorAction) => Promise<void>;
  /** The cursor left the Copy button: clicks go through the overlay again at once. */
  overlayRelease: () => void;
  /** The card is being dragged (true) or was let go (false): the overlay takes the mouse the whole time. */
  overlayDrag: (on: boolean) => void;
  /** The overlay's page went out of sight (macOS left its window on another Space): show it here again. */
  overlayHidden: () => void;
  /** The 3D guide character's model files (resources/guide), for the overlay. Empty until they're downloaded. */
  guideAssets: () => Promise<{ name: string; data: Uint8Array }[]>;
  projects: {
    home: () => Promise<HomeView>;
    /** Your skills, from the done steps of every project (core/skills.ts). */
    skills: () => Promise<SkillView[]>;
    /** Makes it the active project (the one the guide follows). */
    open: (id: string) => Promise<void>;
    /** Setup first (no AI needed): a project with only "Get your Mac ready". Resolves to its id. */
    startSetup: () => Promise<string>;
    /** The starter project (fully scripted, no AI): the one not finished yet, or a new one. Resolves to its id. */
    startStarter: () => Promise<string>;
    /** Removes it from Gaide. The project's folder on disk is left alone. */
    remove: (id: string) => Promise<void>;
    /** Saves the open project's test report where the user picks (Desktop first). Resolves to what happened. */
    saveTestReport: () => Promise<string>;
    onChange: (callback: (view: HomeView) => void) => () => void;
  };
  guide: {
    view: () => Promise<GuideView>;
    /** Start (or continue) guiding the active project. */
    start: () => Promise<void>;
    pause: () => Promise<void>;
    skip: () => Promise<void>;
    /** "Done": for a step Gaide can't check by itself (RunnerView.current.ask). Resolves to false if it wasn't one. */
    confirm: () => Promise<boolean>;
    recheck: () => Promise<void>;
    setGithubUser: (name: string) => Promise<boolean>;
    copy: (text: string) => Promise<void>;
    /** "Show me": the full help for the current step (it then counts as done with help). */
    reveal: () => Promise<void>;
    /** Their answer to the question before the step on screen. */
    guess: (choice: number) => Promise<boolean>;
    /** The learner's yes: Gaide does the current setup step itself. `always`: and every setup step like it from now on. */
    doSetup: (always?: boolean) => Promise<boolean>;
    /** Gaide stops doing setup steps by itself (each one asks again). */
    stopAutoSetup: () => Promise<void>;
    /** Settings → Guide: the cursor (default) or the 3D character. The steps stay the same. */
    setLook: (look: GuideLook) => Promise<void>;
    openAccessibilitySettings: () => Promise<void>;
    /** Asks macOS whether Accessibility is allowed (no prompt). */
    checkAccessibility: () => Promise<boolean>;
    /** Removes Gaide's old Accessibility entry (packaged app only), adds a fresh one and opens System Settings on it. */
    fixAccessibility: () => Promise<boolean>;
    /** The name on the switch to turn on: Gaide, or in a development run the app that started it. */
    accessibilityOwner: () => Promise<string>;
    onView: (callback: (view: GuideView) => void) => () => void;
  };
  plan: {
    /** The AI tool the active project builds with (and new projects too). */
    setCodingAi: (id: CodingAiId) => Promise<void>;
    setLiveUrl: (url: string) => Promise<boolean>;
    view: () => Promise<PlanView>;
    ideas: (profile: Profile, tweak?: string) => Promise<void>;
    /** Picks idea `index`: a new project with its plan. Resolves to its id (null if it failed). */
    /** `mode`: who writes the code, the learner ("hand") or the coding AI ("claude"). */
    pick: (index: number, mode?: "hand" | "claude") => Promise<string | null>;
    /** Starts tested course `id` (src/core/courses): a new project with its fixed plan. Resolves to its id. */
    pickCourse: (id: string, mode?: "hand" | "claude") => Promise<string | null>;
    /** Draws the preview of one suggestion (the card that was clicked): one AI call, not one per card. */
    preview: (index: number) => Promise<void>;
    /** Goes on writing the course's parts after a failure or a restart. */
    resumeWriting: () => Promise<void>;
    /** Who writes the active project's code from now on: the steps still to do are made again. */
    setMode: (mode: "hand" | "claude") => Promise<void>;
    /** Clears the picker for a fresh start. */
    newIdeas: () => Promise<void>;
    replanAfter: (milestoneId: string, note: string) => Promise<void>;
    /** Adds the next chapter's parts to the active project (a course in chapters, every step before it done). */
    startChapter: () => Promise<void>;
    edit: (e: PlanEdit) => Promise<void>;
    onView: (callback: (view: PlanView) => void) => () => void;
  };
  ask: {
    view: () => Promise<AskView>;
    send: (question: string) => Promise<void>;
    close: () => Promise<void>;
    onView: (callback: (view: AskView) => void) => () => void;
    onOpen: (callback: () => void) => () => void;
  };
  teach: {
    view: () => Promise<TeachView>;
    setDial: (d: Dial) => Promise<void>;
    hint: (level: HintLevel, question?: string) => Promise<void>;
    writePrompt: () => Promise<void>;
    predict: (option: number) => Promise<void>;
    turnGuess: (option: number | "not sure") => Promise<void>;
    /** Show me: VS Code opens the file at the line, of the live card or of the guess. */
    showMe: (what: "live" | "guess" | "review") => Promise<void>;
    /** Decide: pick option `option` of setting `row`; the request's text (levels 2 and 3); Gaide's own version. */
    decidePick: (row: number, option: number) => Promise<void>;
    decideText: (text: string) => Promise<void>;
    decideGaide: () => Promise<void>;
    /** "Got It" on a review: the turn's explanation comes next. */
    reviewOk: () => Promise<void>;
    setFollow: (on: boolean) => Promise<void>;
    explainBack: (answer: string) => Promise<void>;
    dismiss: (what: "explanation" | "hint" | "explainBack" | "stuck") => Promise<void>;
    onView: (callback: (view: TeachView) => void) => () => void;
  };
  ai: {
    view: () => Promise<AiView>;
    saveKey: (key: string) => Promise<boolean>;
    deleteKey: () => Promise<void>;
    /** The Gemini model for every AI call ("" = the default). Resolves to false if the name isn't one Google knows. */
    setGeminiModel: (name: string) => Promise<boolean>;
    onView: (callback: (view: AiView) => void) => () => void;
  };
};
