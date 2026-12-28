// The look of all of Gaide (Settings → Look): Glow or Terminal. It is one word on <html>, so looks.css can restyle this
// window (the app, the card and the notch, or the ⌥G panel). A change comes from the main process to every window.
import { useSyncExternalStore } from "react";
import type { AppLook } from "../../shared/ipc.ts";

let look: AppLook = window.api.look.first;
const listeners = new Set<() => void>();

const show = () => (document.documentElement.dataset.look = look);
show();
window.api.look.onChange((next) => {
  look = next;
  show();
  for (const l of listeners) l();
});

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

export const useLook = () => useSyncExternalStore(subscribe, () => look);
