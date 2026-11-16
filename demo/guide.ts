// The app's real 3D guide (src/renderer/src/guide/human/engine.ts), driven frame by frame for the demo video.
// Bundled by `npm run demo` into demo/out/guide.js. The engine's own loop never runs: seek(t) moves a fake clock,
// steps the engine and draws, so every render of the video is the same.
import { Human, loadHuman } from "../src/renderer/src/guide/human/engine.ts";
import { FIGURE, H, W } from "../src/renderer/src/guide/human/figure.ts";
import type { Pose } from "../src/renderer/src/guide/character.ts";

let clock = 0;
performance.now = () => clock;
let seed = 7;
Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** The model's "agree" nod plays as the step-passed cheer. */
function renameClips(glb: Uint8Array): Uint8Array {
  const view = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
  const jsonLen = view.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + jsonLen)));
  for (const a of json.animations ?? []) if (a.name === "agree") a.name = "celebrate";
  let text = JSON.stringify(json);
  while (text.length % 4) text += " ";
  const head = new TextEncoder().encode(text);
  const rest = glb.subarray(20 + jsonLen);
  const out = new Uint8Array(20 + head.length + rest.length);
  const o = new DataView(out.buffer);
  out.set(glb.subarray(0, 12));
  o.setUint32(8, out.length, true);
  o.setUint32(12, head.length, true);
  o.setUint32(16, 0x4e4f534a, true); // "JSON"
  out.set(head, 20);
  out.set(rest, 20 + head.length);
  return out;
}

(window as unknown as { api: unknown }).api = {
  guideAssets: async () => {
    const res = await fetch("../resources/guide/character.glb");
    return [{ name: "character.glb", data: renameClips(new Uint8Array(await res.arrayBuffer())) }];
  },
};

export type Shot = {
  pose: Pose;
  /** What to point at, in page px (null = nothing). */
  target: { x: number; y: number } | null;
  /** A number that changes on each new hop. */
  hop: number;
  hopMs: number;
  dir: "left" | "right";
};

type Engine = {
  set: Human["set"];
  update(dt: number, now: number): void;
  renderer: { render(s: unknown, c: unknown): void; setPixelRatio(r: number): void; setSize(w: number, h: number, u: boolean): void };
  scene: unknown;
  camera: unknown;
};

/** Page px per figure px. */
export const SCALE = 1.4;
let human: Engine | null = null;
let last = -1;

async function start(canvas: HTMLCanvasElement) {
  const loaded = await loadHuman();
  if (!loaded) throw new Error("No resources/guide/character.glb");
  human = new Human(canvas, loaded) as unknown as Engine;
  human.renderer.setPixelRatio(2);
  human.renderer.setSize(W, H, false);
}

/** Steps the engine to time t (s) with the character box's top-left at (bx, by), and draws. */
function draw(t: number, shot: Shot, bx: number, by: number) {
  if (!human) return;
  // A jump in time (a still, or a new scene): replay the last second so the pose has settled.
  if (last < 0 || t < last || t - last > 0.2) last = t - 1;
  while (last < t - 1e-6) {
    const next = Math.min(t, last + 1 / 30);
    clock = next * 1000;
    const target = shot.target && { x: (shot.target.x - bx) / SCALE, y: (shot.target.y - by) / SCALE };
    human.set({
      pose: shot.pose,
      target,
      turn: "left",
      move: { kind: "jump", ms: shot.hopMs, dir: shot.dir, dist: 120 },
      hop: shot.hop,
      visible: false, // keeps the engine's own loop asleep; this page drives it
    });
    human.update(next - last, clock);
    last = next;
  }
  human.renderer.render(human.scene, human.camera);
}

Object.assign(window, { guide3d: { start, draw, SCALE, FIGURE, W, H } });
