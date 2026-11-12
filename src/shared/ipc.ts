// The contract between the windows (renderer) and the main process. Windows only get `window.api`.
import type { Point, Rect } from "./pointing.ts";
import type { Step } from "./plan.ts";

export type AppStatus = {
  appName: string;
  version: string;
  model: string;
};

/** Main → overlay window. Coordinates are relative to the overlay (= the display it covers). */
export type OverlayEvent =
  | { type: "point"; tip: Point; from: Point; display: Rect; text: string; arrow: boolean }
  | { type: "hide" }
  | { type: "reset" };

/** The step runner's state (src/core/runner.ts), for the popover. */
export type RunnerView = {
  projectId: string;
  title: string;
  steps: { id: string; title: string; status: Step["status"]; milestone: string }[];
  current: null | {
    id: string;
    title: string;
    instructions: string;
    bubble: string;
    copyText?: string;
    /** Why the check hasn't passed yet. */
    detail: string;
    needs?: "project" | "githubUser";
    targetFound: boolean;
  };
  paused: boolean;
  finished: boolean;
  /** Milliseconds from the last check passing to the next arrow being shown. */
  lastAdvanceMs?: number;
};

/** What the popover shows about guiding. */
export type GuideView = {
  /** The active project's steps, or null before setup starts. */
  run: RunnerView | null;
  /** Guiding has been started (or continued) since the app opened. */
  started: boolean;
  githubUser: string | null;
  projectDir: string | null;
  projectsDir: string;
  accessibility: boolean;
};

export type SpeedSummary = {
  at: string;
  provider: "gemini" | "ollama";
  model: string;
  medianFirstMs?: number | null;
  worstFirstMs?: number | null;
  under1500?: number;
  runs?: number;
  error?: string | null;
};

/** Settings → AI. Never contains the key itself. */
export type AiView = {
  provider: "gemini" | "ollama";
  model: string;
  hasKey: boolean;
  keyNote: string;
  /** False in development runs with a throwaway database. */
  keychainAvailable: boolean;
  ollamaModel: string;
  ollamaRunning: boolean | null;
  testing: boolean;
  lastSpeed: SpeedSummary | null;
};

export type Api = {
  getStatus: () => Promise<AppStatus>;
  closeWindow: () => Promise<void>;
  quit: () => Promise<void>;
  onOverlay: (callback: (ev: OverlayEvent) => void) => () => void;
  guide: {
    view: () => Promise<GuideView>;
    startSetup: (projectName: string) => Promise<void>;
    resume: () => Promise<void>;
    pause: () => Promise<void>;
    skip: () => Promise<void>;
    recheck: () => Promise<void>;
    setGithubUser: (name: string) => Promise<boolean>;
    reset: () => Promise<void>;
    copy: (text: string) => Promise<void>;
    openAccessibilitySettings: () => Promise<void>;
    onView: (callback: (view: GuideView) => void) => () => void;
  };
  ai: {
    view: () => Promise<AiView>;
    saveKey: (key: string) => Promise<boolean>;
    deleteKey: () => Promise<void>;
    setProvider: (p: "gemini" | "ollama") => Promise<void>;
    setOllamaModel: (name: string) => Promise<void>;
    speedTest: () => Promise<void>;
    onView: (callback: (view: AiView) => void) => () => void;
  };
};
