// The guide on screen: one small arrow that glides from the cursor to its target, and one short bubble.
// The window is see-through and click-through; this draws nothing else.
import { useEffect, useRef, useState } from "react";
import type { OverlayEvent } from "../../shared/ipc.ts";
import { place, type Facing, type Point } from "../../shared/pointing.ts";

/** Arrow glide time. Short enough to feel instant, long enough that the eye follows it. */
const GLIDE_MS = 380;
/** The arrow's tip within its 22×22 drawing. */
const TIP = 2;

const FLIP: Record<Facing, string> = { se: "scale(1,1)", sw: "scale(-1,1)", ne: "scale(1,-1)", nw: "scale(-1,-1)" };

type ArrowState = { at: Point; facing: Facing; visible: boolean; glide: boolean };
type BubbleState = { text: string; at: Point; shown: boolean };

export default function Overlay() {
  const [arrow, setArrow] = useState<ArrowState>({ at: { x: -100, y: -100 }, facing: "se", visible: false, glide: false });
  const [bubble, setBubble] = useState<BubbleState>({ text: "", at: { x: 0, y: 0 }, shown: false });
  const measure = useRef<HTMLDivElement>(null);
  const seq = useRef(0);
  const visible = useRef(false);

  useEffect(() => {
    const timers: number[] = [];
    const later = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms));

    const off = window.api.onOverlay((ev: OverlayEvent) => {
      if (ev.type === "celebrate" || ev.type === "think") return; // drawn by the guide character (next commit)
      const n = ++seq.current;
      if (ev.type === "reset") {
        visible.current = false;
        setArrow((a) => ({ ...a, visible: false, glide: false }));
        setBubble((b) => ({ ...b, shown: false }));
        return;
      }
      if (ev.type === "hide") {
        visible.current = false;
        setArrow((a) => ({ ...a, visible: false }));
        setBubble((b) => ({ ...b, shown: false }));
        return;
      }
      // Measure the bubble with the real text, then place arrow + bubble so both stay on screen.
      const m = measure.current!;
      m.textContent = ev.text;
      const size = { w: m.offsetWidth, h: m.offsetHeight };
      const p = place(ev.tip, ev.display, size);
      setBubble({ text: ev.text, at: p.bubble, shown: false });
      if (!ev.arrow) {
        // Bubble only: no arrow, the bubble sits where the arrow would have been.
        setArrow((a) => ({ ...a, visible: false }));
        visible.current = false;
        later(0, () => n === seq.current && setBubble((b) => ({ ...b, shown: true })));
        return;
      }
      if (!visible.current) {
        // Appear at the cursor without animating, then glide on the next frame.
        setArrow({ at: ev.from, facing: p.facing, visible: true, glide: false });
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            if (n === seq.current) setArrow({ at: p.tip, facing: p.facing, visible: true, glide: true });
          }),
        );
      } else {
        setArrow({ at: p.tip, facing: p.facing, visible: true, glide: true });
      }
      visible.current = true;
      later(GLIDE_MS - 80, () => {
        if (n === seq.current) setBubble((b) => ({ ...b, shown: true }));
      });
    });
    return () => {
      off();
      timers.forEach(clearTimeout);
    };
  }, []);

  return (
    <div className="pointer-events-none fixed inset-0 overflow-hidden">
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
        className="guide-bubble absolute left-0 top-0"
        style={{
          transform: `translate(${bubble.at.x}px, ${bubble.at.y + (bubble.shown ? 0 : 4)}px)`,
          opacity: bubble.shown ? 1 : 0,
          transition: "opacity 160ms ease-out, transform 160ms ease-out",
        }}
      >
        {bubble.text}
      </div>
      {/* Invisible copy used to measure the bubble before placing it. */}
      <div ref={measure} className="guide-bubble absolute left-0 top-0" style={{ visibility: "hidden" }} aria-hidden />
    </div>
  );
}
