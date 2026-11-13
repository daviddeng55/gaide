// The 3D guide's box and where the person stands in it. Kept apart from the engine, so the overlay can place the
// character before three.js (a large download) has loaded.
import type { Figure } from "../../../../shared/pointing.ts";

// ---------- size and shape ----------

/** The canvas box (CSS px) and the person in it: 250 px tall, feet near the bottom, room above for a hop. */
export const W = 280;
export const H = 330;
export const FIG_H = 250;
export const FEET = 318;
const TOP = FEET - FIG_H;

/** Where things are in the box, facing left (see Figure in src/shared/pointing.ts). Measured from the rig. */
export const FIGURE: Figure = {
  size: { w: W, h: H },
  hand: { x: 30, y: TOP + 48 },
  mouth: { x: 134, y: TOP + 24 },
  headR: 32,
  top: TOP,
  feet: FEET,
  bodyR: 34,
};
