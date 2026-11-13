// The guide character's contract. The overlay decides where the character stands and what it's doing; a
// character only draws itself in its own box. To swap characters (another cartoon, a video of a person), write a
// new `Character` and export it from ./index.ts. Nothing else in the overlay changes.
import type { ComponentType } from "react";
import type { Point, Size } from "../../../shared/pointing.ts";

/**
 * What the character is doing.
 * - idle: standing, breathing.
 * - move: hopping to a new spot (the overlay slides the box; the character draws the hop, `moveMs` long).
 * - point: pointing at `target`.
 * - celebrate: a step just passed.
 * - think: the AI is working on an answer.
 */
export type Pose = "idle" | "move" | "point" | "celebrate" | "think";

export type CharacterProps = {
  pose: Pose;
  /** What to point at / look at, in px from the character box's top-left. null = look ahead. */
  target: Point | null;
  /** Which way to face (toward the target). Characters are drawn facing left and may mirror themselves. */
  turn: "left" | "right";
  /** Length of the current hop, so the jump lasts as long as the trip. */
  moveMs: number;
  /** Changes on every new move, so a character can restart its hop animation. */
  hop: number;
};

export type Character = {
  name: string;
  /** The box the character draws in (px). The overlay keeps it beside the target and on screen. */
  size: Size;
  /** Where its mouth is in the box, drawn facing left: the speech bubble's tail aims here. */
  mouth: Point;
  View: ComponentType<CharacterProps>;
};
