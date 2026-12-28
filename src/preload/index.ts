// The only bridge between the windows and the main process. Windows get `window.api` and nothing else:
// no file system or Node access.
import { contextBridge, ipcRenderer } from "electron";
import type { AiView, Api, AppLook, AskView, GuideView, HomeView, OverlayEvent, PlanView, TeachView } from "../shared/ipc.ts";

/** Subscribes to a main-process channel; returns the unsubscribe function. */
function on<T>(channel: string, callback: (v: T) => void) {
  const listener = (_e: unknown, v: T) => callback(v);
  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
}

const api: Api = {
  getStatus: () => ipcRenderer.invoke("status:get"),
  look: {
    first: ipcRenderer.sendSync("look:get") as AppLook,
    set: (look) => ipcRenderer.invoke("look:set", look),
    onChange: (callback) => on<AppLook>("look:change", callback),
  },
  onNavigate: (callback) => on<string>("app:navigate", callback),
  onOverlay: (callback) => on<OverlayEvent>("overlay:event", callback),
  overlayZones: (zones) => ipcRenderer.send("overlay:zones", zones),
  overlayCopy: () => ipcRenderer.invoke("overlay:copy"),
  overlayGuess: (choice) => ipcRenderer.invoke("overlay:guess", choice),
  overlayDone: () => ipcRenderer.invoke("overlay:done"),
  overlayTutor: (action) => ipcRenderer.invoke("overlay:tutor", action),
  overlayRelease: () => ipcRenderer.send("overlay:release"),
  overlayDrag: (on) => ipcRenderer.send("overlay:drag", on === true),
  overlayHidden: () => ipcRenderer.send("overlay:hidden"),
  guideAssets: () => ipcRenderer.invoke("guide:assets"),
  projects: {
    home: () => ipcRenderer.invoke("projects:home"),
    skills: () => ipcRenderer.invoke("projects:skills"),
    open: (id) => ipcRenderer.invoke("projects:open", id),
    remove: (id) => ipcRenderer.invoke("projects:remove", id),
    startSetup: () => ipcRenderer.invoke("projects:start-setup"),
    startStarter: () => ipcRenderer.invoke("projects:start-starter"),
    saveTestReport: () => ipcRenderer.invoke("projects:test-report"),
    onChange: (callback) => on<HomeView>("projects:home", callback),
  },
  guide: {
    view: () => ipcRenderer.invoke("guide:view"),
    start: () => ipcRenderer.invoke("guide:start"),
    pause: () => ipcRenderer.invoke("guide:pause"),
    skip: () => ipcRenderer.invoke("guide:skip"),
    confirm: () => ipcRenderer.invoke("guide:confirm"),
    recheck: () => ipcRenderer.invoke("guide:recheck"),
    setGithubUser: (name) => ipcRenderer.invoke("guide:github-user", name),
    copy: (text) => ipcRenderer.invoke("guide:copy", text),
    reveal: () => ipcRenderer.invoke("guide:reveal"),
    guess: (choice: number) => ipcRenderer.invoke("guide:guess", choice),
    doSetup: (always) => ipcRenderer.invoke("guide:do-setup", always === true),
    stopAutoSetup: () => ipcRenderer.invoke("guide:stop-auto-setup"),
    setLook: (look) => ipcRenderer.invoke("guide:set-look", look),
    openAccessibilitySettings: () => ipcRenderer.invoke("guide:accessibility-settings"),
    checkAccessibility: () => ipcRenderer.invoke("guide:check-accessibility"),
    fixAccessibility: () => ipcRenderer.invoke("guide:fix-accessibility"),
    accessibilityOwner: () => ipcRenderer.invoke("guide:accessibility-owner"),
    onView: (callback) => on<GuideView>("guide:view", callback),
  },
  plan: {
    setCodingAi: (id) => ipcRenderer.invoke("plan:coding-ai", id),
    setLiveUrl: (url) => ipcRenderer.invoke("plan:live-url", url),
    view: () => ipcRenderer.invoke("plan:view"),
    ideas: (profile, tweak) => ipcRenderer.invoke("plan:ideas", profile, tweak),
    pick: (index, mode) => ipcRenderer.invoke("plan:pick", index, mode),
    pickCourse: (id, mode) => ipcRenderer.invoke("plan:pickCourse", id, mode),
    preview: (index) => ipcRenderer.invoke("plan:preview", index),
    resumeWriting: () => ipcRenderer.invoke("plan:resumeWriting"),
    setMode: (mode) => ipcRenderer.invoke("plan:set-mode", mode),
    newIdeas: () => ipcRenderer.invoke("plan:new-ideas"),
    replanAfter: (milestoneId, note) => ipcRenderer.invoke("plan:replan", milestoneId, note),
    startChapter: () => ipcRenderer.invoke("plan:startChapter"),
    edit: (e) => ipcRenderer.invoke("plan:edit", e),
    onView: (callback) => on<PlanView>("plan:view", callback),
  },
  ask: {
    view: () => ipcRenderer.invoke("ask:view"),
    send: (question) => ipcRenderer.invoke("ask:send", question),
    close: () => ipcRenderer.invoke("ask:close"),
    onView: (callback) => on<AskView>("ask:view", callback),
    onOpen: (callback) => on<void>("ask:open", () => callback()),
  },
  teach: {
    view: () => ipcRenderer.invoke("teach:view"),
    setDial: (d) => ipcRenderer.invoke("teach:dial", d),
    hint: (level, question) => ipcRenderer.invoke("teach:hint", level, question),
    writePrompt: () => ipcRenderer.invoke("teach:prompt"),
    predict: (option) => ipcRenderer.invoke("teach:predict", option),
    turnGuess: (option) => ipcRenderer.invoke("teach:turn-guess", option),
    showMe: (what) => ipcRenderer.invoke("teach:show-me", what),
    reviewOk: () => ipcRenderer.invoke("teach:review-ok"),
    decidePick: (row, option) => ipcRenderer.invoke("teach:decide-pick", row, option),
    decideText: (text) => ipcRenderer.invoke("teach:decide-text", text),
    decideGaide: () => ipcRenderer.invoke("teach:decide-gaide"),
    setFollow: (on) => ipcRenderer.invoke("teach:follow", on),
    explainBack: (answer) => ipcRenderer.invoke("teach:explain-back", answer),
    dismiss: (what) => ipcRenderer.invoke("teach:dismiss", what),
    onView: (callback) => on<TeachView>("teach:view", callback),
  },
  ai: {
    view: () => ipcRenderer.invoke("ai:view"),
    saveKey: (key) => ipcRenderer.invoke("ai:save-key", key),
    deleteKey: () => ipcRenderer.invoke("ai:delete-key"),
    setGeminiModel: (name) => ipcRenderer.invoke("ai:set-gemini-model", name),
    onView: (callback) => on<AiView>("ai:view", callback),
  },
};

contextBridge.exposeInMainWorld("api", api);
