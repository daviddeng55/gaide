// Watches the active project (PRD §5.4 "Observe"): file changes make the current step's check run at once, and
// Claude Code's hooks mark the start and end of each turn so the guide knows exactly what Claude changed.
import { existsSync, mkdirSync, watch, writeFileSync, type FSWatcher } from "node:fs";
import { dirname, join } from "node:path";
import { hooksInstalled, installHooks, readEvents } from "../core/observe/claudeHooks.ts";
import { changesBetween, snapshot, type Changes } from "../core/observe/snapshot.ts";
import { ProjectWatcher, throttle } from "../core/observe/watch.ts";

export type TurnChanges = Changes & { at: string };

export class ProjectObserver {
  private dir: string | null = null;
  private files: ProjectWatcher | null = null;
  private eventsWatcher: FSWatcher | null = null;
  private offset = 0;
  /** The project's contents when Claude's current turn started (or when watching began). */
  private baseline: string | null = null;
  private readonly eventsFile: string;
  private readonly onActivity: () => void;
  private readonly onTurn: (c: TurnChanges) => void;
  private connected = false;

  constructor(o: { eventsFile: string; onActivity: () => void; onTurn: (c: TurnChanges) => void }) {
    this.eventsFile = o.eventsFile;
    // Many changes in a burst (an install, Claude writing several files) → at most one check per 100 ms.
    this.onActivity = throttle(o.onActivity, 100);
    this.onTurn = o.onTurn;
  }

  get claudeConnected() {
    return this.connected;
  }

  /** Called often (every guide update): starts whatever can start now that the folder or repo exists. */
  async ensure(dir: string | undefined) {
    if (!dir) return this.stop();
    if (dir !== this.dir) {
      this.stop();
      this.dir = dir;
    }
    if (!this.files?.running && existsSync(dir)) {
      this.files = new ProjectWatcher(dir, () => this.onActivity());
      this.files.start();
    }
    if (!this.connected && existsSync(join(dir, ".git"))) {
      try {
        if (!hooksInstalled(dir)) installHooks(dir, this.eventsFile);
        this.connected = true;
        this.baseline = await snapshot(dir);
        this.watchEvents();
      } catch {
        this.connected = false; // e.g. the learner's settings file isn't valid JSON: leave it alone
      }
    }
  }

  private watchEvents() {
    if (this.eventsWatcher) return;
    mkdirSync(dirname(this.eventsFile), { recursive: true });
    if (!existsSync(this.eventsFile)) writeFileSync(this.eventsFile, "");
    this.offset = readEvents(this.eventsFile, 0).offset; // only new events from here on
    this.eventsWatcher = watch(this.eventsFile, () => void this.drain());
  }

  private draining = false;
  private async drain() {
    if (this.draining || !this.dir) return;
    this.draining = true;
    try {
      const r = readEvents(this.eventsFile, this.offset);
      this.offset = r.offset;
      for (const e of r.events) {
        if (e.event === "prompt") this.baseline = await snapshot(this.dir);
        else if (e.event === "edit") this.onActivity();
        else if (e.event === "stop") await this.turnEnded();
      }
    } finally {
      this.draining = false;
    }
  }

  private async turnEnded() {
    const dir = this.dir!;
    const after = await snapshot(dir);
    if (!after) return;
    if (this.baseline) {
      const c = await changesBetween(dir, this.baseline, after);
      if (c.files.length) this.onTurn({ ...c, at: new Date().toISOString() });
    }
    this.baseline = after;
    this.onActivity();
  }

  stop() {
    this.files?.stop();
    this.files = null;
    this.eventsWatcher?.close();
    this.eventsWatcher = null;
    this.connected = false;
    this.dir = null;
  }
}
