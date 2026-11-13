// The guide character in use. Swap the import to change it (see ./character.ts for the contract).
import { human } from "./human/index.tsx";

export type { Character, CharacterProps, Move, Pose } from "./character.ts";
export const character = human;
