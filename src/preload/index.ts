// The only bridge between the windows and the main process. Windows get `window.api` and nothing else:
// no file system or Node access.
import { contextBridge, ipcRenderer } from "electron";
import type { AiView, Api, AskView, GuideView, OverlayEvent, PlanView, TeachView } from "../shared/ipc.ts";

const api: Api = {
  getStatus: () => ipcRenderer.invoke("status:get"),
  closeWindow: () => ipcRenderer.invoke("window:close"),
  quit: () => ipcRenderer.invoke("app:quit"),
  onOverlay: (callback) => {
    const listener = (_e: unknown, ev: OverlayEvent) => callback(ev);
    ipcRenderer.on("overlay:event", listener);
    return () => ipcRenderer.removeListener("overlay:event", listener);
  },
  guide: {
    view: () => ipcRenderer.invoke("guide:view"),
    startSetup: (name) => ipcRenderer.invoke("guide:start", name),
    resume: () => ipcRenderer.invoke("guide:resume"),
    pause: () => ipcRenderer.invoke("guide:pause"),
    skip: () => ipcRenderer.invoke("guide:skip"),
    recheck: () => ipcRenderer.invoke("guide:recheck"),
    setGithubUser: (name) => ipcRenderer.invoke("guide:github-user", name),
    reset: () => ipcRenderer.invoke("guide:reset"),
    copy: (text) => ipcRenderer.invoke("guide:copy", text),
    openAccessibilitySettings: () => ipcRenderer.invoke("guide:accessibility-settings"),
    onView: (callback) => {
      const listener = (_e: unknown, v: GuideView) => callback(v);
      ipcRenderer.on("guide:view", listener);
      return () => ipcRenderer.removeListener("guide:view", listener);
    },
  },
  plan: {
    setLiveUrl: (url) => ipcRenderer.invoke("plan:live-url", url),
    draftWrapUp: () => ipcRenderer.invoke("plan:wrapup"),
    saveReadme: (overwrite) => ipcRenderer.invoke("plan:save-readme", overwrite),
    view: () => ipcRenderer.invoke("plan:view"),
    ideas: (profile, tweak) => ipcRenderer.invoke("plan:ideas", profile, tweak),
    pick: (index) => ipcRenderer.invoke("plan:pick", index),
    newIdeas: () => ipcRenderer.invoke("plan:new-ideas"),
    replanAfter: (milestoneId, note) => ipcRenderer.invoke("plan:replan", milestoneId, note),
    edit: (e) => ipcRenderer.invoke("plan:edit", e),
    open: () => ipcRenderer.invoke("plan:open"),
    onView: (callback) => {
      const listener = (_e: unknown, v: PlanView) => callback(v);
      ipcRenderer.on("plan:view", listener);
      return () => ipcRenderer.removeListener("plan:view", listener);
    },
  },
  ask: {
    view: () => ipcRenderer.invoke("ask:view"),
    send: (question) => ipcRenderer.invoke("ask:send", question),
    close: () => ipcRenderer.invoke("ask:close"),
    onView: (callback) => {
      const listener = (_e: unknown, v: AskView) => callback(v);
      ipcRenderer.on("ask:view", listener);
      return () => ipcRenderer.removeListener("ask:view", listener);
    },
    onOpen: (callback) => {
      const listener = () => callback();
      ipcRenderer.on("ask:open", listener);
      return () => ipcRenderer.removeListener("ask:open", listener);
    },
  },
  teach: {
    view: () => ipcRenderer.invoke("teach:view"),
    setDial: (d) => ipcRenderer.invoke("teach:dial", d),
    hint: (level, question) => ipcRenderer.invoke("teach:hint", level, question),
    writePrompt: () => ipcRenderer.invoke("teach:prompt"),
    predict: (option) => ipcRenderer.invoke("teach:predict", option),
    explainBack: (answer) => ipcRenderer.invoke("teach:explain-back", answer),
    dismiss: (what) => ipcRenderer.invoke("teach:dismiss", what),
    onView: (callback) => {
      const listener = (_e: unknown, v: TeachView) => callback(v);
      ipcRenderer.on("teach:view", listener);
      return () => ipcRenderer.removeListener("teach:view", listener);
    },
  },
  ai: {
    view: () => ipcRenderer.invoke("ai:view"),
    saveKey: (key) => ipcRenderer.invoke("ai:save-key", key),
    deleteKey: () => ipcRenderer.invoke("ai:delete-key"),
    setProvider: (p) => ipcRenderer.invoke("ai:set-provider", p),
    setOllamaModel: (name) => ipcRenderer.invoke("ai:set-ollama-model", name),
    speedTest: () => ipcRenderer.invoke("ai:speed-test"),
    onView: (callback) => {
      const listener = (_e: unknown, v: AiView) => callback(v);
      ipcRenderer.on("ai:view", listener);
      return () => ipcRenderer.removeListener("ai:view", listener);
    },
  },
};

contextBridge.exposeInMainWorld("api", api);
