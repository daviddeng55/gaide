// The contract between the windows (renderer) and the main process. Windows only get `window.api`.
import type { Point, Rect } from "./pointing.ts";

export type AppStatus = {
  appName: string;
  version: string;
  model: string;
};

/** Main → overlay window. Coordinates are relative to the overlay (= the display it covers). */
export type OverlayEvent =
  | { type: "point"; tip: Point; from: Point; display: Rect; text: string }
  | { type: "hide" }
  | { type: "reset" };

export type Api = {
  getStatus: () => Promise<AppStatus>;
  closeWindow: () => Promise<void>;
  quit: () => Promise<void>;
  onOverlay: (callback: (ev: OverlayEvent) => void) => () => void;
};
