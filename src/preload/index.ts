// The only bridge between the windows and the main process. Windows get `window.api` and nothing else:
// no file system or Node access.
import { contextBridge, ipcRenderer } from "electron";
import type { Api, OverlayEvent } from "../shared/ipc.ts";

const api: Api = {
  getStatus: () => ipcRenderer.invoke("status:get"),
  closeWindow: () => ipcRenderer.invoke("window:close"),
  quit: () => ipcRenderer.invoke("app:quit"),
  onOverlay: (callback) => {
    const listener = (_e: unknown, ev: OverlayEvent) => callback(ev);
    ipcRenderer.on("overlay:event", listener);
    return () => ipcRenderer.removeListener("overlay:event", listener);
  },
};

contextBridge.exposeInMainWorld("api", api);
