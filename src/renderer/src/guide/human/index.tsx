// The 3D guide character: a realistic person (./engine.ts) behind the swappable Character contract (../character.ts).
// The engine (and three.js with it) is loaded only by the overlay, the first time it's needed.

const engine = () => import("./engine.ts");
import { useEffect, useRef } from "react";
import type { Character, CharacterProps } from "../character.ts";
import type { Human } from "./engine.ts";
import { FIGURE } from "./figure.ts";
import "./human.css";

function HumanView(props: CharacterProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef<Human | null>(null);
  const latest = useRef(props);
  latest.current = props;

  useEffect(() => {
    let alive = true;
    void engine().then(async ({ Human, loadHuman }) => {
      const loaded = await loadHuman();
      if (!alive || !loaded || !canvas.current) return;
      live.current = new Human(canvas.current, loaded);
      live.current.set(latest.current);
    });
    return () => {
      alive = false;
      live.current?.dispose();
      live.current = null;
    };
  }, []);

  const { pose, target, turn, move, hop, visible } = props;
  useEffect(() => {
    live.current?.set(latest.current);
  }, [pose, target?.x, target?.y, turn, move.kind, move.ms, move.dir, move.dist, hop, visible]);

  const { w, h } = FIGURE.size;
  // While the AI works, a small thought bubble rises from beside the head (on the side away from the target).
  const headX = turn === "left" ? FIGURE.mouth.x + 26 : w - FIGURE.mouth.x - 26 - 34;
  return (
    <div className="human" style={{ width: w, height: h }}>
      <canvas ref={canvas} width={w * 2} height={h * 2} style={{ width: w, height: h }} />
      {pose === "think" && (
        <div className="human-think" style={{ left: headX, top: FIGURE.top - 24 }} aria-hidden>
          <i />
          <i />
          <i />
        </div>
      )}
    </div>
  );
}

export const human: Character = {
  name: "Guide",
  figure: FIGURE,
  load: () =>
    engine()
      .then((e) => e.loadHuman())
      .then((l) => !!l)
      .catch(() => false),
  View: HumanView,
};
