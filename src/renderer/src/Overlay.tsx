// The guide on screen: a small arrow that glides from the cursor to its target, and the guide character (a 3D person)
// standing beside it, pointing, with the step as a speech bubble. The arrow is the source of truth (it marks the
// exact spot and is never held up); the character walks or hops after it. The window is see-through and click-through.
// If the character can't be shown (its files aren't downloaded yet), the arrow and bubble work on their own.
// Settings → Guide picks the look: the cursor guide (the default) draws only the arrow, a ring on the exact spot, and a
// small card beside it (guide/CursorCard.tsx), joined by a thin leader line. Both looks get the same events.
// A step with a command has a Copy button in its bubble: the one place the window takes a click (src/main/overlay.ts).
import { Check, Copy, Eye, Play } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { flushSync } from "react-dom";
import type { OverlayEvent, StepCard, TutorAction } from "../../shared/ipc.ts";
import { bubbleParts, copyNote, type Copyable } from "../../shared/bubble.ts";
import { cornered, leader, offLine, parked, place, stage, travel, underLine, type Facing, type Point, type Rect } from "../../shared/pointing.ts";
import { CursorCard, widthAt, type CardLayout } from "./guide/CursorCard.tsx";
import { cardHome, pageHome, type CardHome } from "../../shared/cardHome.ts";
import { character, type Move, type Pose } from "./guide/index.ts";
import { useAi } from "./hooks.ts";

/** Arrow glide time. Short enough to feel instant, long enough that the eye follows it. */
const GLIDE_MS = 380;
/** The arrow's tip within its 22×22 drawing. */
const TIP = 2;
/** A cheer when nothing comes next (matches CHEER_MS in src/main/overlay.ts). */
const CHEER_MS = 1400;
/** When the next step is ready, the character cheers at least this long, then moves on. */
const CHEER_MIN = 450;
/** The first time, the character walks in from this far off to the side. */
const ENTER_PX = 110;
/** Where you type, the guide stands this far below the line, so your text isn't covered. */
const TYPING_CLEAR = 80;
/** A wave hello (a step with nothing to point at). */
const WAVE_MS = 1700;
/** After this long pointing, the character relaxes (the arrow keeps marking the spot). */
const POINT_HOLD_MS = 15000;
/** New words: the old ones fade out this long first (matches .guide-speech's opacity time in index.css). */
const BUBBLE_OUT_MS = 130;
/** The cursor guide's card fades out this long before the next one shows (matches .cc-pop's opacity time). */
const CARD_OUT_MS = 90;
/** After a copy, the button says "Copied" and how to paste for this long. */
const COPIED_MS = 6000;
/**
 * The cursor guide: the green check shows at least this long before the arrow glides on and the card fades out (the
 * check's pop in index.css takes 220 ms; it stays on during the fade). PRD §4: the next step on screen in under 0.5 s.
 */
const CHECK_MS = 220;

const FLIP: Record<Facing, string> = { se: "scale(1,1)", sw: "scale(-1,1)", ne: "scale(1,-1)", nw: "scale(-1,-1)" };

type ArrowState = { at: Point; facing: Facing; visible: boolean; glide: boolean };
type BubbleState = {
  text: string;
  /** What the Copy button copies (null = no button). */
  copy: BubbleCopy | null;
  /** Where the Copy button is, from the bubble's top-left corner (null = no button). */
  copyBox: Rect | null;
  /** Where the card's guess choices are, from its top-left corner. */
  choiceBoxes?: Rect[];
  /** The card's Done button (null: none). */
  doneBox?: Rect | null;
  /** The buttons of the card's tutor block, and what each does. */
  tutorBoxes?: (Rect & { action: TutorAction })[];
  /** The card's Back and Next buttons (its parts). */
  pageBoxes?: Rect[];
  /** The card's hard words (a click shows what one means). */
  termBoxes?: Rect[];
  /** The card's top bar (to drag it by). */
  gripBox?: Rect | null;
  at: Point;
  /** Size in px. The width is the widest line of the text plus the padding (0 = not measured yet). */
  w: number;
  h: number;
  shown: boolean;
  tail: "left" | "right" | "none";
  tailY: number;
  /** The character stands beside the bubble, so the tail has a mouth to aim at. */
  tailOn: boolean;
  /** The cursor guide: a card in place of the speech bubble (`card` null: words that aren't a step). */
  cursor: boolean;
  card: StepCard | null;
  /** The step's check passed: the card shows a green check. */
  done: boolean;
  /** Where the card goes (shared/cardHome.ts): beside the arrow (terminal), from the notch, or none (the arrow alone). */
  home: CardHome;
};
type Words = Omit<BubbleState, "shown">;

/** A speech bubble, not the cursor guide's card. */
const SPEECH = { cursor: false, card: null, done: false, home: "terminal" as CardHome } as const;

/** Which step a card is for: a new step slides in, new words for the same step only change in place. */
/** The macOS menu bar's height: a target this high up, and this small, is in it. */
const MENU_BAR_H = 40;
const stepKey = (card: StepCard | null, text: string) => (card ? `${card.n}:${card.title}` : `t:${text}`);

const PART_TAG = { code: "code", key: "kbd", strong: "strong" } as const;
const PART_CLASS = { code: "guide-code", key: "guide-key", strong: "guide-strong" } as const;

/** The bubble's words, with commands and keys set apart (src/shared/bubble.ts). */
function BubbleWords({ text }: { text: string }) {
  return bubbleParts(text, { strong: true }).map((p, i) => {
    if (p.kind === "text") return p.text;
    const Tag = PART_TAG[p.kind];
    return (
      <Tag key={i} className={PART_CLASS[p.kind]}>
        {p.text}
      </Tag>
    );
  });
}

/** How to paste: where the guide points (click there first: the app in front may be another), or anywhere. */
const PASTE = { there: "Click there, then ", anywhere: "Paste with ", key: "⌘V" };
/** What the bubble's Copy button copies, and whether the guide points at where it goes (`there`). */
type BubbleCopy = Copyable & { there: boolean };
/** The button's label: before a click (a command or link, or a prompt for Claude Code) and after. */
const copyLabel = (copy: BubbleCopy, copied: boolean) =>
  copy.action === "show" ? "Show me" : copy.action === "do" ? "Do it for me" : copied ? "Copied" : copy.prompt ? "Copy prompt" : "Copy";

/**
 * The Copy button under the words (the whole row, so it's easy to hit). It shows what it copies, unless the words
 * already show it; once clicked, it says how to paste. The overlay doesn't take focus, so the app the arrow points at
 * keeps it, and ⌘V pastes there.
 */
function CopyRow({ copy, note, copied, hot, onCopy }: { copy: BubbleCopy; note: string | null; copied: boolean; hot: boolean; onCopy: () => void }) {
  const Icon = copy.action === "show" ? Eye : copy.action === "do" ? Play : copied ? Check : Copy;
  return (
    <button
      type="button"
      tabIndex={-1}
      className="guide-copy"
      data-hot={hot ? "" : undefined}
      data-copied={copied ? "" : undefined}
      data-prompt={copy.prompt ? "" : undefined}
      onMouseDown={(e) => {
        e.preventDefault();
        onCopy();
      }}
      onMouseLeave={() => window.api.overlayRelease()}
    >
      <Icon size={13} strokeWidth={2.3} className="guide-copy-icon" aria-hidden />
      <span>{copyLabel(copy, copied)}</span>
      {copied ? (
        <span className="guide-copy-note guide-copy-paste">
          {copy.there ? PASTE.there : PASTE.anywhere}
          <kbd className="guide-key">{PASTE.key}</kbd>
        </span>
      ) : (
        note && <span className="guide-copy-note">{note}</span>
      )}
    </button>
  );
}

/** The Copy row as plain elements, for measuring (the same parts as CopyRow; the icon is a box of its size). */
function copyRowForMeasure(copy: BubbleCopy, note: string | null, copied: boolean): HTMLElement {
  const b = document.createElement("button");
  b.className = "guide-copy";
  if (copy.prompt) b.dataset.prompt = "";
  b.style.width = "max-content"; // its own width, to know how wide the bubble must be
  const icon = document.createElement("span");
  icon.className = "guide-copy-icon";
  const label = document.createElement("span");
  label.textContent = copyLabel(copy, copied);
  b.append(icon, label);
  const n = document.createElement("span");
  n.className = "guide-copy-note";
  if (copied) {
    const key = document.createElement("kbd");
    key.className = "guide-key";
    key.textContent = PASTE.key;
    n.className += " guide-copy-paste";
    n.append(copy.there ? PASTE.there : PASTE.anywhere, key);
  } else n.textContent = note ?? "";
  if (copied || note) b.append(n);
  return b;
}

/**
 * The size the bubble will have with `text` (and a Copy button for `copy`): drawn in the hidden copy `m`, then made
 * only as wide as its widest line (the lines are of even length, so a box at the full width would have empty space
 * on the right), or as the Copy button, if that is wider.
 */
function measureBubble(m: HTMLElement, text: string, copy: BubbleCopy | null): { w: number; h: number; copyBox: Rect | null } {
  const words = document.createElement("span");
  words.replaceChildren(
    ...bubbleParts(text, { strong: true }).map((p) => {
      if (p.kind === "text") return p.text;
      const el = document.createElement(PART_TAG[p.kind]);
      el.className = PART_CLASS[p.kind];
      el.textContent = p.text;
      return el;
    }),
  );
  // Both looks of the button (before and after a click), so the bubble doesn't change size when it's clicked.
  const rows = copy ? [copyRowForMeasure(copy, copyNote(text, copy.text), false), copyRowForMeasure(copy, null, true)] : [];
  m.replaceChildren(words, ...rows);
  const style = getComputedStyle(m);
  const pad = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
  const inner = Math.max(words.getBoundingClientRect().width, ...rows.map((r) => r.offsetWidth));
  const w = Math.min(m.offsetWidth, Math.ceil(inner + pad) + 1);
  if (!rows.length) return { w, h: m.offsetHeight, copyBox: null };
  // With a button, the words can wrap differently at the bubble's own width: lay it out as it will be, then read it.
  rows[1].remove(); // the bubble holds one button, as wide as the bubble
  const row = rows[0];
  row.style.width = "";
  m.style.width = `${w}px`;
  const out = { w, h: m.offsetHeight, copyBox: { x: row.offsetLeft, y: row.offsetTop, w: row.offsetWidth, h: row.offsetHeight } };
  m.style.width = "";
  return out;
}

type GuyState = {
  at: Point;
  turn: "left" | "right";
  pose: Pose;
  target: Point | null;
  move: Move;
  hop: number;
  visible: boolean;
  slide: boolean;
};

/** The slide that carries the box: steady for a walk, eased for a hop. */
const SLIDE = { walk: "cubic-bezier(0.3, 0, 0.7, 1)", jump: "cubic-bezier(0.45, 0, 0.4, 1)" };

export default function Overlay() {
  const C = character;
  const fig = C.figure;
  const figH = fig.feet - fig.top;
  const [arrow, setArrow] = useState<ArrowState>({ at: { x: -100, y: -100 }, facing: "se", visible: false, glide: false });
  const [bubble, setBubble] = useState<BubbleState>({
    text: "",
    copy: null,
    copyBox: null,
    at: { x: 0, y: 0 },
    w: 0,
    h: 0,
    shown: false,
    tail: "left",
    tailY: 18,
    tailOn: false,
    cursor: false,
    card: null,
    done: false,
    home: "terminal",
  });
  const [guy, setGuy] = useState<GuyState>({
    at: { x: -200, y: -200 },
    turn: "left",
    pose: "idle",
    target: null,
    move: { kind: "walk", ms: 300, dir: "left", dist: 0 },
    hop: 0,
    visible: false,
    slide: false,
  });
  // The cursor is on the bubble or the character (the main process watches it): that part turns see-through. On the
  // Copy button, the button lights up instead.
  const [peek, setPeek] = useState({ bubble: false, guy: false, copy: false, choice: -1, done: false });
  // The words whose command was just copied (the button says "Copied" for a while; new words reset it).
  const [copied, setCopied] = useState<{ text: string; at: number } | null>(null);
  const bubbleText = useRef("");
  bubbleText.current = bubble.text;

  // macOS can leave this window on another Space (a full-screen app's, say), and then nothing of the guide is seen.
  // The page notices (it goes "hidden"), and the main process shows the window again where you are. A Space switch
  // may still be under way, so it asks again a little later if it's still hidden (the main process ignores this
  // while the guide is off).
  useEffect(() => {
    const timers: number[] = [];
    const onChange = () => {
      timers.forEach(clearTimeout);
      timers.length = 0;
      if (!document.hidden) return;
      window.api.overlayHidden();
      for (const ms of [700, 2000]) timers.push(window.setTimeout(() => document.hidden && window.api.overlayHidden(), ms));
    };
    document.addEventListener("visibilitychange", onChange);
    return () => {
      document.removeEventListener("visibilitychange", onChange);
      timers.forEach(clearTimeout);
    };
  }, []);
  const measure = useRef<HTMLDivElement>(null);
  // The cursor guide's card, drawn hidden first to know its height (and where its Copy button is).
  // ⌥G answers only with an AI: without one, the card doesn't offer it (the starter needs none).
  const askable = !!useAi()?.ready;
  // The page open on the card shown ("before", "idea", "do-0"…), as it says (CursorCard onPage).
  const [cardPage, setCardPage] = useState<string | null>(null);
  const [measuring, setMeasuring] = useState<{ card: StepCard | null; text: string; copy: BubbleCopy | null; notch: boolean } | null>(null);
  const cardMeasure = useRef<HTMLDivElement>(null);
  const cardShown = useRef(false); // the cursor guide's card is the one on screen
  const seq = useRef(0);
  // Mirrors of state the event handler needs synchronously.
  const arrowShown = useRef(false);
  const guyAt = useRef<Point | null>(null); // null = not on screen
  const pointing = useRef(false); // the current step has a target (vs. bubble only)
  const thinking = useRef(false);
  const cheerStart = useRef(-Infinity);
  const busy = useRef(false); // moving, waving or cheering: a "think" waits until it's done
  // Whether the character can be shown: null while it loads (ahead of time, with the window hidden).
  const ready = useRef<boolean | null>(null);
  // The bubble: the words on screen (null = none), and when words that are fading out will be gone.
  const said = useRef<string | null>(null);
  /** Where the learner put the card by dragging it (kept for the next steps; null: Gaide places it). */
  const placedAt = useRef<Point | null>(readPlaced());
  const bubbleClear = useRef(0);

  useEffect(() => {
    void C.load().then((ok) => {
      ready.current = ok;
    });
  }, [C]);

  useEffect(() => {
    const timers = new Set<number>();
    const later = (ms: number, fn: () => void) => {
      const id = window.setTimeout(() => {
        timers.delete(id);
        fn();
      }, ms);
      timers.add(id);
    };
    /** The pose to settle in once a move or cheer is over. */
    const settled = (): Pose => (thinking.current ? "think" : pointing.current ? "point" : "idle");

    /** Fades the bubble (or the card, `outMs`) out where it is. */
    const hush = (outMs = BUBBLE_OUT_MS) => {
      if (said.current !== null) bubbleClear.current = performance.now() + outMs;
      said.current = null;
      setBubble((b) => ({ ...b, shown: false }));
    };
    /**
     * Shows new words at once: they don't wait for the character, which may still be on its way. Words already on
     * screen fade out first, so nothing is seen sliding or changing.
     */
    const say = (n: number, words: Words) => {
      hush();
      later(Math.max(0, bubbleClear.current - performance.now()), () => {
        if (n !== seq.current) return;
        said.current = words.text;
        setBubble({ ...words, shown: true });
      });
    };

    const hideAll = (instant: boolean) => {
      arrowShown.current = false;
      cardShown.current = false;
      guyAt.current = null;
      pointing.current = false;
      busy.current = false;
      setArrow((a) => ({ ...a, visible: false, glide: instant ? false : a.glide }));
      hush();
      setGuy((g) => ({ ...g, visible: false, slide: false, pose: "idle" }));
    };

    const off = window.api.onOverlay((ev: OverlayEvent) => {
      if (ev.type === "peek") return setPeek({ bubble: ev.bubble, guy: ev.guy, copy: ev.copy, choice: ev.choice, done: ev.done });
      if (ev.type === "think") {
        thinking.current = ev.on;
        if (guyAt.current && !busy.current) setGuy((g) => ({ ...g, pose: settled() }));
        return;
      }
      const n = ++seq.current;
      const now = performance.now();
      if (ev.type === "reset") return hideAll(true);
      if (ev.type === "hide") {
        // Let a cheer for the last step finish, then fade out.
        const left = cheerStart.current + CHEER_MS - now;
        if (left > 0) later(left, () => n === seq.current && hideAll(false));
        else hideAll(false);
        return;
      }
      if (ev.type === "celebrate") {
        if (cardShown.current) {
          // The cursor guide: a green check on the card. The next card waits a moment for it (pointCursor).
          cheerStart.current = now;
          setBubble((b) => ({ ...b, done: true }));
          return;
        }
        if (!guyAt.current) return;
        cheerStart.current = now;
        busy.current = true;
        hush();
        setGuy((g) => ({ ...g, pose: "celebrate", slide: false }));
        later(CHEER_MS, () => {
          if (n !== seq.current) return;
          busy.current = false;
          setGuy((g) => ({ ...g, pose: settled() }));
        });
        return;
      }

      // ---- point ----
      if (ev.look === "cursor") return pointCursor(ev, n);
      cardShown.current = false;
      const copy = ev.copy ? { ...ev.copy, there: ev.arrow } : null;
      const size = measureBubble(measure.current!, ev.text, copy);
      if (!ready.current) return pointAlone(ev, size, n);

      // Stage arrow, character and bubble so all stay on screen and nothing covers the target.
      const s = stage(ev.tip, ev.display, size, fig, { clearLine: ev.typing ? TYPING_CLEAR : 0, area: ev.area });
      const target = ev.arrow ? { x: s.tip.x - s.character.x, y: s.tip.y - s.character.y } : null;
      pointing.current = ev.arrow;
      showArrow(ev, s.tip, s.facing, n);

      const was = guyAt.current;
      const sameSpot = !!was && Math.hypot(was.x - s.character.x, was.y - s.character.y) < 6;
      const words: Words = { text: ev.text, copy, at: s.bubble, ...size, tail: s.tail, tailY: s.tailY, tailOn: true, ...SPEECH };
      const relaxLater = (ms: number) =>
        later(ms, () => {
          if (n === seq.current && !thinking.current) setGuy((g) => (g.pose === "point" ? { ...g, pose: "idle" } : g));
        });
      guyAt.current = s.character;

      if (sameSpot) {
        // Same place (the target nudged a little, or the step was re-shown): turn and point again, no trip.
        busy.current = false;
        setGuy((g) => ({ ...g, at: s.character, turn: s.turn, target, slide: false, pose: settled() }));
        // The same words stay up (they only follow a small nudge); other words take their place.
        if (said.current === ev.text) setBubble({ ...words, shown: true });
        else say(n, words);
        relaxLater(POINT_HOLD_MS);
        return;
      }

      if (!was && !ev.arrow) {
        // Nothing to point at: appear in place and wave hello.
        busy.current = true;
        setGuy((g) => ({ ...g, at: s.character, turn: s.turn, target: null, visible: true, slide: false, pose: "wave" }));
        say(n, words);
        later(WAVE_MS, () => {
          if (n !== seq.current) return;
          busy.current = false;
          setGuy((g) => ({ ...g, pose: settled() }));
        });
        return;
      }

      // The first time, fade in a short way off (on the far side from the target) and walk in; afterwards walk or
      // hop over from where it stands.
      const out = s.turn === "left" ? 1 : -1;
      const from = was ?? { x: s.character.x + out * ENTER_PX, y: s.character.y };
      if (!was) setGuy((g) => ({ ...g, at: from, turn: s.turn, visible: true, slide: false, pose: "idle", target: null }));
      const dist = Math.hypot(from.x - s.character.x, from.y - s.character.y);
      const trip = travel(dist, figH);
      const move: Move = { ...trip, dir: s.character.x < from.x ? "left" : s.character.x > from.x ? "right" : s.turn, dist };
      const wait = Math.max(0, cheerStart.current + CHEER_MIN - now); // let a cheer play a moment first
      busy.current = true;
      // The words go up now, where the character will stand: reading starts while it's on its way. The tail comes
      // when it gets there.
      say(n, { ...words, tailOn: false });
      later(Math.max(wait, was ? 0 : 40), () => {
        if (n !== seq.current) return;
        setGuy((g) => ({ ...g, at: s.character, turn: s.turn, target, visible: true, slide: true, move, hop: g.hop + 1, pose: "move" }));
        later(move.ms, () => {
          if (n !== seq.current) return;
          busy.current = false;
          setGuy((g) => ({ ...g, slide: false, pose: settled() }));
          setBubble((b) => ({ ...b, tailOn: true }));
          relaxLater(POINT_HOLD_MS);
        });
      });
    });

    /** The arrow goes straight to the tip, as before: nothing about the character slows it down. */
    function showArrow(ev: Extract<OverlayEvent, { type: "point" }>, tip: Point, facing: Facing, n: number) {
      if (!ev.arrow) {
        arrowShown.current = false;
        setArrow((a) => ({ ...a, visible: false }));
      } else if (!arrowShown.current) {
        // Appear at the cursor without animating, then glide on the next frame.
        setArrow({ at: ev.from, facing, visible: true, glide: false });
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            if (n === seq.current) setArrow({ at: tip, facing, visible: true, glide: true });
          }),
        );
        arrowShown.current = true;
      } else {
        setArrow({ at: tip, facing, visible: true, glide: true });
      }
    }

    /**
     * The cursor guide: the arrow glides to the exact spot, and the card stands beside it, clear of the target. A new
     * step waits for the last one's green check, then slides in; the same step only moves or changes its words.
     */
    function pointCursor(given: Extract<OverlayEvent, { type: "point" }>, n: number) {
      // The card is about words Claude is writing, boxed in pink in VS Code: that box is the link, so no arrow.
      const cl = given.card?.claude;
      const boxed = (cl?.state === "live" || cl?.state === "walk") && !!cl.words;
      const ev = boxed ? { ...given, arrow: false } : given;
      if (guyAt.current) {
        guyAt.current = null; // the character steps aside
        setGuy((g) => ({ ...g, visible: false, slide: false, pose: "idle" }));
      }
      busy.current = false;
      const card = ev.card ?? null;
      const copy = ev.copy ? { ...ev.copy, there: ev.arrow } : null;
      // Code to type or explained: the terminal card by the arrow. Else the card hangs from the notch; on a web page
      // with only a click, the arrow guides alone (draft I).
      const home = cardHome(card, !!copy);
      const notch = home === "notch";
      flushSync(() => setMeasuring({ card, text: ev.text, copy, notch }));
      const m = cardMeasure.current!;
      const btn = m.querySelector<HTMLElement>(".guide-copy");
      const size = { w: widthAt(card, notch), h: m.offsetHeight };
      const copyBox = btn ? { x: btn.offsetLeft, y: btn.offsetTop, w: btn.offsetWidth, h: btn.offsetHeight } : null;
      // The guess choices (their offset parent is the card, like the Copy button's).
      const choiceBoxes = [...m.querySelectorAll<HTMLElement>(".cc-choice")].map((b) => ({ x: b.offsetLeft, y: b.offsetTop, w: b.offsetWidth, h: b.offsetHeight }));
      const doneBtn = m.querySelector<HTMLElement>(".cc-done-btn");
      const doneBox = doneBtn ? { x: doneBtn.offsetLeft, y: doneBtn.offsetTop, w: doneBtn.offsetWidth, h: doneBtn.offsetHeight } : null;
      // In VS Code the learner types in the editor or reads the terminal: the card waits at the screen's right edge.
      const inVsCode = !!card && (card.app === "VS Code" || (!card.app && /^In VS Code\b/.test(card.say)));
      // Where you type (Terminal's line, Claude Code's box): the arrow points at the line from just below it (or above,
      // near the screen's bottom), so the arrow and the leader line never cover the text you type.
      const aim = ev.typing ? offLine(ev.tip, ev.area, ev.display, size) : ev.tip;
      // Claude's line, found on screen: the card stands right under it (it moves when Claude moves on to a new part).
      const spot = boxed && cl && "spot" in cl && cl.spot ? { ...cl.spot, x: cl.spot.x - ev.display.x, y: cl.spot.y - ev.display.y } : null;
      // On a web page the card waits in a bottom corner, away from the arrow: beside it, it covered the page. So it
      // does for the menu bar (Spotlight's icon): under it, the card covered Spotlight's search box once it opened
      // (tester, 2026-12-04), and a menu opens down from there too.
      const inMenuBar = !!ev.area && ev.area.y < MENU_BAR_H && ev.area.h < MENU_BAR_H;
      const auto = spot
        ? underLine(spot, ev.display, size)
        : inVsCode
          ? parked(aim, ev.display, size, ev.area)
          : card?.browser || inMenuBar
            ? cornered(aim, ev.display, size, ev.area)
            : place(aim, ev.display, size, ev.area);
      // Put somewhere by the learner: there (kept on screen), whatever the step. The notch card has one place: the
      // top of the screen, in the middle, under the notch.
      const mine = spot || notch ? null : placedAt.current;
      const p = notch
        ? { ...auto, bubble: { x: Math.round((ev.display.w - size.w) / 2), y: 0 } }
        : mine
          ? { ...auto, bubble: { x: Math.max(8, Math.min(ev.display.w - size.w - 8, mine.x)), y: Math.max(8, Math.min(ev.display.h - size.h - 8, mine.y)) } }
          : auto;
      // The tutor's buttons sit inside a block: add up the offsets to the card's own corner.
      const tutorBoxes = [...m.querySelectorAll<HTMLElement>(".cc-tutor-btn")].map((b) => {
        let [x, y] = [0, 0];
        for (let e: HTMLElement | null = b; e && !e.classList.contains("cc"); e = e.offsetParent as HTMLElement | null) [x, y] = [x + e.offsetLeft, y + e.offsetTop];
        return { x, y, w: b.offsetWidth, h: b.offsetHeight, action: b.dataset.action as TutorAction };
      });
      const words: Words = { text: ev.text, copy, copyBox, choiceBoxes, doneBox, tutorBoxes, at: p.bubble, ...size, tail: "none", tailY: 18, tailOn: false, cursor: true, card, done: false, home };
      pointing.current = ev.arrow;
      const key = stepKey(card, ev.text);
      if (cardShown.current && said.current === key) {
        showArrow(ev, p.tip, p.facing, n);
        setBubble({ ...words, shown: true });
        return;
      }
      later(Math.max(0, cheerStart.current + CHECK_MS - performance.now()), () => {
        if (n !== seq.current) return;
        showArrow(ev, p.tip, p.facing, n);
        hush(CARD_OUT_MS);
        later(Math.max(0, bubbleClear.current - performance.now()), () => {
          if (n !== seq.current) return;
          said.current = key;
          cardShown.current = true;
          setBubble({ ...words, shown: true });
        });
      });
    }

    /** No character (its files aren't there): the arrow and a bubble beside it, as before there was one. */
    function pointAlone(ev: Extract<OverlayEvent, { type: "point" }>, size: ReturnType<typeof measureBubble>, n: number) {
      const p = place(ev.tip, ev.display, size, ev.area);
      pointing.current = ev.arrow;
      showArrow(ev, p.tip, p.facing, n);
      const words: Words = { text: ev.text, copy: ev.copy ? { ...ev.copy, there: ev.arrow } : null, at: p.bubble, ...size, tail: "none", tailY: 18, tailOn: false, ...SPEECH };
      if (said.current === ev.text) setBubble({ ...words, shown: true });
      else say(n, words);
    }

    return () => {
      off();
      timers.forEach(clearTimeout);
    };
  }, [C, fig, figH]);

  // Tell the main process where the bubble, its Copy button and the character's body are, whenever that changes.
  // The card is placed by its measured height, but it can grow after that (a "Gaide sees" box, the next part): kept on
  // the screen by its real height, so its buttons never hang off the bottom (it was placed above the Dock).
  // The page open on a code step's card decides too: what came before and the idea show from the notch, the lines to
  // type by the arrow (shared/cardHome.ts pageHome). The card keeps its place in the tree, so its page is kept.
  const home: CardHome = bubble.cursor ? pageHome(bubble.home, cardPage) : bubble.home;
  const cardW = bubble.cursor ? widthAt(bubble.card, home === "notch") : bubble.w;
  const atNotch = bubble.cursor && home === "notch";
  const bubbleAt = {
    x: atNotch ? Math.round((window.innerWidth - cardW) / 2) : Math.round(bubble.at.x),
    y: atNotch ? 0 : Math.round(bubble.cursor ? Math.max(8, Math.min(window.innerHeight - bubble.h - 8, bubble.at.y)) : bubble.at.y),
  };
  // On a web page with only a click, no card is shown (the arrow guides alone): nothing to click.
  const cardOn = bubble.shown && !(bubble.cursor && home === "arrow");
  const cb = cardOn && bubble.copy ? bubble.copyBox : null;
  const zones = JSON.stringify({
    bubble: cardOn ? { ...bubbleAt, w: cardW, h: bubble.h } : null,
    guy: guy.visible ? { x: Math.round(guy.at.x + fig.size.w / 2 - fig.bodyR), y: Math.round(guy.at.y + fig.top), w: fig.bodyR * 2, h: figH } : null,
    copy: cb ? { x: bubbleAt.x + cb.x, y: bubbleAt.y + cb.y, w: cb.w, h: cb.h } : null,
    // The guess choices take clicks only until one is picked.
    choices:
      cardOn && bubble.cursor && bubble.card?.guess?.picked === null
        ? (bubble.choiceBoxes ?? []).map((b) => ({ x: bubbleAt.x + b.x, y: bubbleAt.y + b.y, w: b.w, h: b.h }))
        : [],
    done: cardOn && bubble.cursor && !bubble.done && bubble.doneBox ? { x: bubbleAt.x + bubble.doneBox.x, y: bubbleAt.y + bubble.doneBox.y, w: bubble.doneBox.w, h: bubble.doneBox.h } : null,
    tutor: cardOn && bubble.cursor && !bubble.done ? (bubble.tutorBoxes ?? []).map((b) => ({ ...b, x: bubbleAt.x + b.x, y: bubbleAt.y + b.y })) : [],
    pages: cardOn && bubble.cursor && !bubble.done ? (bubble.pageBoxes ?? []).map((b) => ({ x: bubbleAt.x + b.x, y: bubbleAt.y + b.y, w: b.w, h: b.h })) : [],
    terms: cardOn && bubble.cursor ? (bubble.termBoxes ?? []).map((b) => ({ x: bubbleAt.x + b.x, y: bubbleAt.y + b.y, w: b.w, h: b.h })) : [],
    grip: cardOn && bubble.cursor && bubble.gripBox ? { x: bubbleAt.x + bubble.gripBox.x, y: bubbleAt.y + bubble.gripBox.y, w: bubble.gripBox.w, h: bubble.gripBox.h } : null,
  });
  useEffect(() => window.api.overlayZones(JSON.parse(zones)), [zones]);

  // "Copied" shows for a while, then the button can be used again.
  useEffect(() => {
    if (!copied) return;
    const id = window.setTimeout(() => setCopied(null), COPIED_MS);
    return () => clearTimeout(id);
  }, [copied]);
  const copyNow = () => {
    const text = bubbleText.current;
    void window.api.overlayCopy().then((ok) => ok && setCopied({ text, at: performance.now() }));
  };

  // The card shown is measured where it is (its parts change its buttons and size): the overlay takes clicks there.
  const onCardLayout = (l: CardLayout) =>
    setBubble((b) => {
      const next = { h: l.h, copyBox: l.copy, choiceBoxes: l.choices, doneBox: l.done, tutorBoxes: l.tutor, pageBoxes: l.pages, termBoxes: l.terms, gripBox: l.grip };
      const now = { h: b.h, copyBox: b.copyBox, choiceBoxes: b.choiceBoxes, doneBox: b.doneBox, tutorBoxes: b.tutorBoxes, pageBoxes: b.pageBoxes, termBoxes: b.termBoxes, gripBox: b.gripBox };
      return JSON.stringify(next) === JSON.stringify(now) ? b : { ...b, ...next }; // the same: no new render (no loop)
    });

  // Dragging the card by its top bar: the overlay takes the mouse until the button is let go (main process: drag).
  const startDrag = (from: { x: number; y: number }) => {
    const start = { ...bubbleAt };
    window.api.overlayDrag(true);
    const move = (e: MouseEvent) => setBubble((b) => ({ ...b, at: { x: start.x + e.clientX - from.x, y: start.y + e.clientY - from.y } }));
    const up = (e: MouseEvent) => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      document.removeEventListener("mouseleave", up);
      placedAt.current = { x: Math.round(start.x + e.clientX - from.x), y: Math.round(start.y + e.clientY - from.y) };
      savePlaced(placedAt.current);
      window.api.overlayDrag(false);
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
    document.addEventListener("mouseleave", up); // off this screen: the drag ends where it was
  };
  // Double-click on the top bar: Gaide places the card again (from the next step on).
  const unplace = () => {
    placedAt.current = null;
    savePlaced(null);
    window.api.overlayRelease();
  };

  const shown = arrow.visible || guy.visible || (bubble.cursor && bubble.shown);
  // The cursor guide's leader line, from the card's edge to the spot (drawn once the arrow is there).
  const lead = bubble.cursor && bubble.shown && arrow.visible && home === "terminal" ? leader(arrow.at, { x: bubbleAt.x, y: bubbleAt.y, w: cardW, h: bubble.h }) : null;
  const View = C.View;
  // Draft I: the notch card marks the spot with a glowing ring (no line across the screen); on a web page the arrow
  // carries one short label; while the terminal card is out, or on a web page, the notch only shows the step.
  const cursorOn = bubble.cursor && bubble.shown;
  const ring = cursorOn && arrow.visible && home === "notch";
  const label = cursorOn && arrow.visible && home === "arrow" ? shortSay(bubble.card?.say ?? bubble.text) : null;
  const rest = cursorOn && !!bubble.card && home !== "notch" ? bubble.card : null;
  const asks = cursorOn && home === "notch" && asksNow(bubble.card);
  // The card's glow is always there, on only from the notch: mounted and unmounted as the card moved between the
  // notch and the terminal card, old glows were left behind and piled up (a haze round the terminal card). A new
  // step from the notch grows its glow again with the card.
  const glowRef = useRef<HTMLDivElement>(null);
  const glowStep = stepKey(bubble.card, bubble.text);
  useLayoutEffect(() => {
    if (home !== "notch") return;
    for (const a of glowRef.current?.getAnimations() ?? []) {
      if ((a as CSSAnimation).animationName !== "cc-notch-in") continue;
      a.cancel();
      a.play();
    }
  }, [glowStep, home]);

  return (
    <div className="pointer-events-none fixed inset-0 overflow-hidden" data-shown={shown ? "" : undefined}>
      <div
        className="absolute left-0 top-0"
        style={{
          transform: `translate(${arrow.at.x - TIP}px, ${arrow.at.y - TIP}px)`,
          opacity: arrow.visible ? 1 : 0,
          transition: arrow.glide
            ? `transform ${GLIDE_MS}ms cubic-bezier(0.22, 1, 0.36, 1), opacity 160ms ease-out`
            : "opacity 160ms ease-out",
        }}
      >
        <svg
          width="22"
          height="22"
          viewBox="0 0 22 22"
          className="guide-arrow"
          style={{ transform: FLIP[arrow.facing], transformOrigin: `${TIP}px ${TIP}px` }}
        >
          {/* Filled with the Apple Intelligence colours (draft I), with a white edge; the glow is in index.css. */}
          <defs>
            <linearGradient id="guide-arrow-fill" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#8d9fff" />
              <stop offset="0.4" stopColor="#bc82f3" />
              <stop offset="0.75" stopColor="#ff6778" />
              <stop offset="1" stopColor="#ffba71" />
            </linearGradient>
          </defs>
          <path d="M2 2 L20 9.2 L12.2 11.9 L9.4 19.8 Z" className="arrow-glow" fill="url(#guide-arrow-fill)" stroke="white" strokeWidth="1.4" strokeLinejoin="round" />
          {/* The Terminal look's arrow: the same tip, in square pixels (looks.css shows one of the two). */}
          <path className="arrow-pixels" d={PIXEL_ARROW} />
        </svg>
      </div>
      <div
        className="guide-stand absolute left-0 top-0"
        style={{
          transform: `translate(${guy.at.x}px, ${guy.at.y}px)`,
          transition: guy.slide ? `transform ${guy.move.ms}ms ${SLIDE[guy.move.kind]}` : "none",
        }}
      >
        <div className="guide-pop" data-on={guy.visible ? "" : undefined} data-peek={peek.guy ? "" : undefined}>
          <View pose={guy.pose} target={guy.target} turn={guy.turn} move={guy.move} hop={guy.hop} visible={guy.visible} />
        </div>
      </div>
      {lead && (
        <svg key={`${lead.to.x},${lead.to.y}`} className="cc-lead absolute inset-0" width="100%" height="100%" aria-hidden>
          <line x1={lead.from.x} y1={lead.from.y} x2={lead.to.x} y2={lead.to.y} />
          <circle cx={lead.to.x} cy={lead.to.y} r="7" />
        </svg>
      )}
      {ring && <div className="guide-ring" style={{ left: arrow.at.x, top: arrow.at.y }} aria-hidden />}
      {label && (
        <div className="guide-label" style={{ left: arrow.at.x + 26, top: arrow.at.y + 18 }}>
          <BubbleWords text={label} />
        </div>
      )}
      {rest && (
        <div className="notch-rest" style={{ left: Math.round((window.innerWidth - NOTCH_REST_W) / 2), width: NOTCH_REST_W }} aria-hidden>
          <div className="cc-glow" />
          <div className="notch-rest-body">
            <span className="notch-mark" />
            <span>{rest.of > 0 ? `${rest.n}/${rest.of}` : ""}</span>
          </div>
        </div>
      )}
      {asks && (
        <div key={stepKey(bubble.card, bubble.text)} className="screen-glow" aria-hidden>
          <i />
        </div>
      )}
      {/* The outer box only places the bubble (whole px, so the text stays sharp); the inner one pops in and out. */}
      <div className="guide-peek absolute left-0 top-0" data-peek={peek.bubble ? "" : undefined} style={{ transform: `translate(${bubbleAt.x}px, ${bubbleAt.y}px)` }}>
        {bubble.cursor ? (
          <div className="cc-pop" data-shown={bubble.shown ? "" : undefined} data-home={home}>
            <div ref={glowRef} className="cc-glow" data-on={home === "arrow" ? undefined : ""} data-asks={asks ? "" : undefined} aria-hidden />
            {home !== "arrow" && (
            <CursorCard
              key={stepKey(bubble.card, bubble.text)}
              card={bubble.card}
              text={bubble.text}
              done={bubble.done}
              askable={askable}
              hotChoice={peek.choice}
              onGuess={(i) => void window.api.overlayGuess(i)}
              hotDone={peek.done}
              onDone={() => void window.api.overlayDone()}
              onLayout={onCardLayout}
              onGrip={home === "notch" ? undefined : startDrag}
              onUngrip={unplace}
              notch={home === "notch"}
              onPage={setCardPage}
            >
              {bubble.copy && (
                <CopyRow
                  copy={bubble.copy}
                  note={bubble.card?.type ? null : copyNote(bubble.text, bubble.copy.text)}
                  copied={copied?.text === bubble.text}
                  hot={peek.copy}
                  onCopy={copyNow}
                />
              )}
            </CursorCard>
            )}
          </div>
        ) : (
        <div
          className="guide-bubble guide-speech"
          data-tail={bubble.tail}
          data-tail-on={bubble.tailOn ? "" : undefined}
          data-shown={bubble.shown ? "" : undefined}
          style={{ "--tail-y": `${bubble.tailY}px`, width: bubble.w || undefined } as CSSProperties}
        >
          <BubbleWords text={bubble.text} />
          {bubble.copy && (
            <CopyRow
              copy={bubble.copy}
              note={copyNote(bubble.text, bubble.copy.text)}
              copied={copied?.text === bubble.text}
              hot={peek.copy}
              onCopy={copyNow}
            />
          )}
        </div>
        )}
      </div>
      {/* Invisible copy used to measure the bubble before placing it. */}
      <div ref={measure} className="guide-bubble absolute left-0 top-0" style={{ visibility: "hidden" }} aria-hidden />
      <div ref={cardMeasure} className="absolute left-0 top-0" style={{ visibility: "hidden" }} aria-hidden>
        {measuring && (
          <CursorCard card={measuring.card} text={measuring.text} done={false} askable={askable} onDone={() => {}} all notch={measuring.notch}>
            {measuring.copy && <CopyRow copy={measuring.copy} note={measuring.card?.type ? null : copyNote(measuring.text, measuring.copy.text)} copied={false} hot={false} onCopy={() => {}} />}
          </CursorCard>
        )}
      </div>
    </div>
  );
}

/** An old cursor, row by row: how many 2 px squares from the left edge, [from, to]. Its first square is the tip. */
const PIXEL_ARROW = ([[0, 1], [0, 2], [0, 3], [0, 4], [0, 5], [0, 6], [0, 7], [0, 4], [2, 4], [2, 4]] as const).map(([a, b], y) => `M${2 + a * 2} ${2 + y * 2}H${2 + b * 2}v2H${2 + a * 2}z`).join("");

/** The notch at rest (the terminal card is out, or on a web page): a little wider than the notch itself. */
const NOTCH_REST_W = 240;

/** A question waits on the notch card (the screen edge glows once for it). */
function asksNow(card: StepCard | null): boolean {
  if (!card) return false;
  const cl = card.claude;
  return (!!card.guess && card.guess.picked === null) || (cl?.state === "guess" && cl.picked === null) || cl?.state === "decide";
}

/** The arrow's label on a web page: the first sentence of what to do, kept short. */
function shortSay(say: string): string {
  const first = say.split(/(?<=[.!?:])\s/)[0].replace(/[.:]$/, "");
  return first.length <= 48 ? first : `${first.slice(0, 46).replace(/\s+\S*$/, "")}…`;
}

/** Where the learner put the card, kept in this Mac's browser storage for the overlay page (null: Gaide places it). */
const PLACED_KEY = "gaide.cardPlacedAt";
function readPlaced(): Point | null {
  try {
    const v = JSON.parse(localStorage.getItem(PLACED_KEY) ?? "null") as Point | null;
    return v && Number.isFinite(v.x) && Number.isFinite(v.y) ? v : null;
  } catch {
    return null;
  }
}
function savePlaced(p: Point | null) {
  try {
    if (p) localStorage.setItem(PLACED_KEY, JSON.stringify(p));
    else localStorage.removeItem(PLACED_KEY);
  } catch {
    /* kept for this run only */
  }
}
