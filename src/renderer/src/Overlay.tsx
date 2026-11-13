// The guide on screen: a small arrow that glides from the cursor to its target, and the guide character standing
// beside it, pointing, with the step as a speech bubble. The arrow is the source of truth (it marks the exact spot
// and is never held up); the character follows it. The window is see-through and click-through.
import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { OverlayEvent } from "../../shared/ipc.ts";
import { stage, type Facing, type Point } from "../../shared/pointing.ts";
import { character, type Pose } from "./guide/index.ts";

/** Arrow glide time. Short enough to feel instant, long enough that the eye follows it. */
const GLIDE_MS = 380;
/** The arrow's tip within its 22×22 drawing. */
const TIP = 2;
/** A cheer when nothing comes next (matches CHEER_MS in src/main/overlay.ts). */
const CHEER_MS = 900;
/** When the next step is ready, the character cheers at least this long, then hops on. */
const CHEER_MIN = 340;
/** After this long pointing, the character relaxes (the arrow keeps marking the spot). */
const POINT_HOLD_MS = 6000;

const FLIP: Record<Facing, string> = { se: "scale(1,1)", sw: "scale(-1,1)", ne: "scale(1,-1)", nw: "scale(-1,-1)" };

type ArrowState = { at: Point; facing: Facing; visible: boolean; glide: boolean };
type BubbleState = { text: string; at: Point; shown: boolean; tail: "left" | "right"; tailY: number };
type GuyState = {
  at: Point;
  turn: "left" | "right";
  pose: Pose;
  target: Point | null;
  moveMs: number;
  hop: number;
  visible: boolean;
  slide: boolean;
};

/** A hop's length: longer trips take a little longer, never more than the arrow's budget (~0.5 s). */
const hopMs = (d: number) => Math.round(Math.min(460, Math.max(280, 240 + d * 0.12)));

export default function Overlay() {
  const C = character;
  const [arrow, setArrow] = useState<ArrowState>({ at: { x: -100, y: -100 }, facing: "se", visible: false, glide: false });
  const [bubble, setBubble] = useState<BubbleState>({ text: "", at: { x: 0, y: 0 }, shown: false, tail: "left", tailY: 18 });
  const [guy, setGuy] = useState<GuyState>({
    at: { x: -200, y: -200 },
    turn: "left",
    pose: "idle",
    target: null,
    moveMs: 300,
    hop: 0,
    visible: false,
    slide: false,
  });
  const measure = useRef<HTMLDivElement>(null);
  const seq = useRef(0);
  // Mirrors of state the event handler needs synchronously.
  const arrowShown = useRef(false);
  const guyAt = useRef<Point | null>(null); // null = not on screen
  const pointing = useRef(false); // the current step has a target (vs. bubble only)
  const thinking = useRef(false);
  const cheerStart = useRef(-Infinity);
  const busy = useRef(false); // hopping or cheering: a "think" waits until it's done
  // The handler reads the bubble's latest state through this ref.
  const bubbleRef = useRef(bubble);
  bubbleRef.current = bubble;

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

    const hideAll = (instant: boolean) => {
      arrowShown.current = false;
      guyAt.current = null;
      pointing.current = false;
      busy.current = false;
      setArrow((a) => ({ ...a, visible: false, glide: instant ? false : a.glide }));
      setBubble((b) => ({ ...b, shown: false }));
      setGuy((g) => ({ ...g, visible: false, slide: false, pose: "idle" }));
    };

    const off = window.api.onOverlay((ev: OverlayEvent) => {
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
        if (!guyAt.current) return;
        cheerStart.current = now;
        busy.current = true;
        setBubble((b) => ({ ...b, shown: false }));
        setGuy((g) => ({ ...g, pose: "celebrate", slide: false }));
        later(CHEER_MS, () => {
          if (n !== seq.current) return;
          busy.current = false;
          setGuy((g) => ({ ...g, pose: settled() }));
        });
        return;
      }

      // ---- point ----
      // Measure the bubble with the real text, then stage arrow, character and bubble so all stay on screen.
      const m = measure.current!;
      m.textContent = ev.text;
      const size = { w: m.offsetWidth, h: m.offsetHeight };
      const s = stage(ev.tip, ev.display, size, C.size, C.mouth);
      const target = ev.arrow ? { x: s.tip.x - s.character.x, y: s.tip.y - s.character.y } : null;
      pointing.current = ev.arrow;

      // The arrow goes straight there, as before: nothing about the character slows it down.
      if (!ev.arrow) {
        arrowShown.current = false;
        setArrow((a) => ({ ...a, visible: false }));
      } else if (!arrowShown.current) {
        // Appear at the cursor without animating, then glide on the next frame.
        setArrow({ at: ev.from, facing: s.facing, visible: true, glide: false });
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            if (n === seq.current) setArrow({ at: s.tip, facing: s.facing, visible: true, glide: true });
          }),
        );
        arrowShown.current = true;
      } else {
        setArrow({ at: s.tip, facing: s.facing, visible: true, glide: true });
      }

      const was = guyAt.current;
      const sameSpot = !!was && Math.hypot(was.x - s.character.x, was.y - s.character.y) < 6;
      const keepBubble = sameSpot && bubbleRef.current.shown && bubbleRef.current.text === ev.text;
      const nextBubble = { text: ev.text, at: s.bubble, tail: s.tail, tailY: s.tailY };
      setBubble((b) => ({ ...b, ...nextBubble, shown: keepBubble }));
      const showBubble = (ms: number) => later(ms, () => n === seq.current && setBubble((b) => ({ ...b, shown: true })));
      const relaxLater = (ms: number) =>
        later(ms, () => {
          if (n === seq.current && !thinking.current) setGuy((g) => (g.pose === "point" ? { ...g, pose: "idle" } : g));
        });
      guyAt.current = s.character;

      if (sameSpot) {
        // Same place (the target nudged a little, or the step was re-shown): turn and point again, no hop.
        busy.current = false;
        setGuy((g) => ({ ...g, at: s.character, turn: s.turn, target, slide: false, pose: settled() }));
        if (!keepBubble) showBubble(60);
        relaxLater(POINT_HOLD_MS);
        return;
      }

      // Pop in beside the cursor the first time; afterwards hop over from where it stands.
      const from = was ?? { x: ev.from.x - C.size.w / 2, y: ev.from.y - C.size.h / 2 };
      if (!was && !ev.arrow) {
        // Bubble only (nothing to point at): appear in place.
        busy.current = false;
        setGuy((g) => ({ ...g, at: s.character, turn: s.turn, target: null, visible: true, slide: false, pose: settled() }));
        showBubble(40);
        return;
      }
      if (!was) setGuy((g) => ({ ...g, at: from, turn: s.turn, visible: true, slide: false, pose: "idle", target: null }));
      const moveMs = hopMs(Math.hypot(from.x - s.character.x, from.y - s.character.y));
      const wait = Math.max(0, cheerStart.current + CHEER_MIN - now); // let a cheer play a moment first
      busy.current = true;
      later(Math.max(wait, was ? 0 : 32), () => {
        if (n !== seq.current) return;
        setGuy((g) => ({ ...g, at: s.character, turn: s.turn, target, visible: true, slide: true, moveMs, hop: g.hop + 1, pose: "move" }));
        later(moveMs, () => {
          if (n !== seq.current) return;
          busy.current = false;
          setGuy((g) => ({ ...g, slide: false, pose: settled() }));
          relaxLater(POINT_HOLD_MS);
        });
        showBubble(Math.max(0, moveMs - 70));
      });
    });
    return () => {
      off();
      timers.forEach(clearTimeout);
    };
  }, [C]);

  const shown = arrow.visible || guy.visible;
  const View = C.View;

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
          <path d="M2 2 L20 9.2 L12.2 11.9 L9.4 19.8 Z" fill="var(--brand)" stroke="white" strokeWidth="1.6" strokeLinejoin="round" />
        </svg>
      </div>
      <div
        className="guide-stand absolute left-0 top-0"
        style={{
          transform: `translate(${guy.at.x}px, ${guy.at.y}px)`,
          transition: guy.slide ? `transform ${guy.moveMs}ms cubic-bezier(0.45, 0, 0.35, 1)` : "none",
        }}
      >
        <div className="guide-pop" data-on={guy.visible ? "" : undefined}>
          <View pose={guy.pose} target={guy.target} turn={guy.turn} moveMs={guy.moveMs} hop={guy.hop} />
        </div>
      </div>
      <div
        className="guide-bubble guide-speech absolute left-0 top-0"
        data-tail={bubble.tail}
        style={
          {
            "--tail-y": `${bubble.tailY}px`,
            transform: `translate(${bubble.at.x}px, ${bubble.at.y}px) scale(${bubble.shown ? 1 : 0.92})`,
            opacity: bubble.shown ? 1 : 0,
            transition: "opacity 150ms ease-out, transform 180ms cubic-bezier(0.34, 1.4, 0.6, 1)",
          } as CSSProperties
        }
      >
        {bubble.text}
      </div>
      {/* Invisible copy used to measure the bubble before placing it. */}
      <div ref={measure} className="guide-bubble absolute left-0 top-0" style={{ visibility: "hidden" }} aria-hidden />
    </div>
  );
}
