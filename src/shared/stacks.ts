// The kinds of project Gaide can guide (PRD §7). Each idea names one. The prompts, the tool steps, the step checks,
// the arrow targets and the wrap-up all follow it. Shared: the renderer shows the label and the "live link" wording.

export const STACK_IDS = ["web", "python", "data", "streamlit", "game", "docker", "ml", "ios", "extension"] as const;
export type StackId = (typeof STACK_IDS)[number];

/** PRD v2: new projects are beginner ML projects only. The idea writer picks one of these; the other kinds stay readable for old projects. */
export const ML_STACKS = ["ml", "data"] as const satisfies readonly StackId[];

export const isStackId = (s: unknown): s is StackId => typeof s === "string" && (STACK_IDS as readonly string[]).includes(s);

/** Shown on the project card. */
export const STACK_LABEL: Record<StackId, string> = {
  web: "Website",
  python: "Python program",
  data: "Data and charts",
  streamlit: "Data web app",
  game: "Game",
  docker: "Server in Docker",
  ml: "Machine learning",
  ios: "iPhone app",
  extension: "Chrome extension",
};

/**
 * Where the finished project lives for others to see. `host` deploys it to a public address; without one, the
 * public GitHub repository is the link.
 */
export const SHARE: Record<StackId, { host?: string; example: string }> = {
  web: { host: "Vercel", example: "https://your-project.vercel.app" },
  streamlit: { host: "Streamlit Community Cloud", example: "https://your-project.streamlit.app" },
  python: { example: "https://github.com/you/your-project" },
  data: { example: "https://github.com/you/your-project" },
  game: { example: "https://github.com/you/your-project" },
  docker: { example: "https://github.com/you/your-project" },
  ml: { example: "https://github.com/you/your-project" },
  ios: { example: "https://github.com/you/your-project" },
  extension: { example: "https://github.com/you/your-project" },
};
