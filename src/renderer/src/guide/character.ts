// The guide character's contract. The overlay decides where the character stands, what it's doing and what it points
// at; a character only draws itself in its own box. To swap characters (a cartoon later, another person), write a new
// `Character` and export it from ./index.ts. Nothing else in the overlay changes.
import type { ComponentType } from "react";
import type { Figure, Point, Travel } from "../../../shared/pointing.ts";

/**
 * What the character is doing.
 * - idle: standing, breathing, shifting its weight; looks at `target` if there is one.
 * - move: walking or hopping to a new spot (the overlay slides the box; the character animates the trip, `move.ms` long).
 * - point: pointing at `target`, looking at it.
 * - celebrate: a step just passed.
 * - think: the AI is working on an answer.
 * - wave: saying hello (a step with nothing to point at).
 */
export type Pose = "idle" | "move" | "point" | "celebrate" | "think" | "wave";

export type Move = Travel & {
  /** Which way the box is sliding, and how far (px). */
  dir: "left" | "right";
  dist: number;
};

export type CharacterProps = {
  pose: Pose;
  /** What to point at / look at, in px from the character box's top-left (may be outside the box). null = nothing. */
  target: Point | null;
  /** Which way to face: toward the target. A figure is described facing left and mirrors itself to face right. */
  turn: "left" | "right";
  /** The current (or last) trip. */
  move: Move;
  /** Changes on every new trip, so a character can restart its walk or hop. */
  hop: number;
  /** On screen. A character stops all work while hidden. */
  visible: boolean;
};

export type Character = {
  name: string;
  /** The box it draws in and where its hand, mouth, head and feet are (see Figure). */
  figure: Figure;
  /** Gets the character ready ahead of time. False when it can't be shown (e.g. its files are missing). */
  load: () => Promise<boolean>;
  View: ComponentType<CharacterProps>;
};
