// Who writes a project's code (a tutor plan): the learner types it ("hand"), or Claude Code writes it and the card
// teaches it ("claude"). Picked before the project starts, and changed later from the project page: the steps still to
// do are made again for the other way (src/core/tutorPlan.ts, src/main/projects.ts setMode).
export type Mode = "hand" | "claude";

export const isMode = (v: unknown): v is Mode => v === "hand" || v === "claude";

/** What each way means for the learner, said where they choose it. */
export const MODE_WORDS: Record<Mode, string> = {
  hand: "You type every line, a few at a time. Gaide checks each line and helps when you’re stuck. Slower, and you learn the most.",
  claude:
    "Claude Code writes the code in Terminal. Before each piece, Gaide’s card says what it will write and why; while it writes, the card shows which part and where. You run the code and make the changes yourself.",
};
