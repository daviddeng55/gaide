// Pip: the default guide character. A small round helper drawn with plain CSS shapes, so every moving part is a
// separate element animated with `transform` only (the GPU does the work; nothing runs on the main thread while
// it breathes). Drawn facing left; mirrored to face right. Styles: ./pip.css.
import type { CSSProperties } from "react";
import type { Character, CharacterProps } from "./character.ts";
import "./pip.css";

const W = 48;
const H = 60;
/** The pointing arm's shoulder, in the box (facing left). */
const SHOULDER = { x: 11, y: 31 };
/** Arm angles (degrees, 0 = straight right, clockwise, as on screen). */
const REST = { front: 105, back: 78 };
const POSE: Record<Exclude<CharacterProps["pose"], "point">, { front: number; back: number }> = {
  idle: REST,
  move: { front: 150, back: 30 },
  celebrate: { front: 235, back: -55 },
  think: { front: 22, back: 95 }, // hand under the chin
};

/** Confetti for a passed step: where each piece flies to (px) and its colour. */
const CONFETTI = [
  [-22, -18, "#ff9f0a"],
  [-12, -30, "#34c759"],
  [0, -36, "#ff375f"],
  [13, -30, "#5ac8fa"],
  [23, -17, "#ffd60a"],
  [-26, -2, "#bf5af2"],
  [27, -1, "#ff9f0a"],
  [6, -24, "#34c759"],
] as const;

/** Keeps an angle within half a turn of `around`, so the arm swings the short way (not through the body). */
const near = (deg: number, around: number) => ((((deg - around + 180) % 360) + 360) % 360) - 180 + around;

function Pip({ pose, target, turn, moveMs, hop }: CharacterProps) {
  // Work in the drawing's own coordinates (facing left): mirror the target when facing right.
  const t = target && { x: turn === "right" ? W - target.x : target.x, y: target.y };
  let front = POSE[pose === "point" ? "idle" : pose].front;
  let back = POSE[pose === "point" ? "idle" : pose].back;
  if (pose === "point" && t) {
    front = near((Math.atan2(t.y - SHOULDER.y, t.x - SHOULDER.x) * 180) / Math.PI, REST.front);
    back = 84;
  }
  // Eyes look at the target (or up while thinking), at most 1.6 px off centre.
  let look = { x: -0.6, y: 0 };
  if (pose === "think") look = { x: 1.2, y: -1.4 };
  else if (t) {
    const dx = t.x - 24;
    const dy = t.y - 24;
    const d = Math.hypot(dx, dy) || 1;
    look = { x: (dx / d) * 1.6, y: (dy / d) * 1.6 };
  }
  const style = {
    "--move-ms": `${moveMs}ms`,
    "--front": `${front}deg`,
    "--back": `${back}deg`,
    "--look-x": `${look.x}px`,
    "--look-y": `${look.y}px`,
  } as CSSProperties;

  return (
    <div className="pip" data-pose={pose} data-hop={hop % 2 ? "a" : "b"} data-turn={turn} style={style}>
      <div className="pip-hop">
        <div className="pip-legs">
          <i />
          <i />
        </div>
        <div className="pip-torso">
          <div className="pip-arm pip-arm-back" />
          <div className="pip-sprout">
            <i />
          </div>
          <div className="pip-body">
            <div className="pip-belly" />
            <div className="pip-eyes">
              <i>
                <b />
              </i>
              <i>
                <b />
              </i>
            </div>
            <div className="pip-cheeks">
              <i />
              <i />
            </div>
            <div className="pip-mouth" />
          </div>
          <div className="pip-arm pip-arm-front">
            <div className="pip-jab" />
          </div>
        </div>
        {pose === "think" && (
          <div className="pip-think" aria-hidden>
            <i />
            <i />
            <i />
          </div>
        )}
      </div>
      {pose === "celebrate" && (
        <div className="pip-confetti" aria-hidden>
          {CONFETTI.map(([dx, dy, c], i) => (
            <i key={i} style={{ "--dx": `${dx}px`, "--dy": `${dy}px`, background: c } as CSSProperties} />
          ))}
        </div>
      )}
    </div>
  );
}

export const pip: Character = {
  name: "Pip",
  size: { w: W, h: H },
  mouth: { x: 22, y: 36 },
  View: Pip,
};
