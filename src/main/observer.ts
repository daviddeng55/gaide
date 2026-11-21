// Watches the active project (PRD §5.4 "Observe"): file changes make the current step's check run at once, and
// each turn of the coding AI is marked so the guide knows what it changed. Claude Code's hooks mark the start and
// end of a turn. A tool without hooks here (Codex) ends a turn when its files go quiet for a moment.
import { existsSync, mkdirSync, readdirSync, watch, writeFileSync, type FSWatcher } from "node:fs";
import { basename, dirname, join } from "node:path";
import { hooksInstalled, installHooks, readEvents } from "../core/observe/claudeHooks.ts";
import { changesBetween, snapshot, type Changes } from "../core/observe/snapshot.ts";
import { ProjectWatcher, throttle } from "../core/observe/watch.ts";

export type TurnChanges = Changes & { at: string };

/** Without hooks: this long with no file changes ends a turn (the tool writes its files in bursts, seconds apart). */
export const QUIET_TURN_MS = 4000;

/**
 * The project folder holds something besides Git's own folder. Until then Gaide writes nothing into it: tools that
 * set a project up (create-next-app) refuse a folder with files they don't know, and Gaide's hooks file would be one.
 */
export function hasOwnFiles(dir: string): boolean {
  try {
    return readdirSync(dir).some((n) => n !== ".git" && n !== ".DS_Store");
  } catch {
    return false;
  }
}

/** A turn with no event for this long lost its "stop". Claude Code can wait a while for a yes to a permission. */
export const TURN_LOST_MS = 10 * 60_000;

export class ProjectObserver {
  private dir: string | null = null;
  private files: ProjectWatcher | null = null;
  private eventsWatcher: FSWatcher | null = null;
  /** Until the project folder exists: its parent, so making it ("Make your project folder") is seen at once. */
  private parentWatcher: FSWatcher | null = null;
  private offset = 0;
  /** The project's contents when Claude's current turn started (or when watching began). */
  private baseline: string | null = null;
  /** When Claude Code's turn started or last edited, while it is in one (from its "prompt" event to its "stop"). */
  private turnSeen: number | null = null;
  private readonly eventsFile: string;
  private readonly onActivity: () => void;
  private readonly onTurn: (c: TurnChanges) => void;
  /** After each of Claude's edits (hooks only): what that edit changed. */
  private readonly onEdit?: (c: Changes) => void;
  /** Claude's new turn started (hooks only): the live cards of the last turn are done. */
  private readonly onTurnStart?: () => void;
  /** The project's contents after the last edit seen in this turn (each edit is diffed against it). */
  private lastEdit: string | null = null;
  private isConnected = false;
  /** Our hooks are in the project (only for a tool that has hooks, and only once the project has its first file). */
  private hooked = false;
  /** How turns are seen: the tool's hooks, or quiet moments in the file changes. */
  private hooks = true;
  private quiet: ReturnType<typeof setTimeout> | null = null;
  private readonly quietMs: number;

  constructor(o: { eventsFile: string; onActivity: () => void; onTurn: (c: TurnChanges) => void; onEdit?: (c: Changes) => void; onTurnStart?: () => void; quietMs?: number }) {
    this.quietMs = o.quietMs ?? QUIET_TURN_MS;
    this.eventsFile = o.eventsFile;
    // Many changes in a burst (an install, Claude writing several files) → at most one check per 100 ms.
    this.onActivity = throttle(o.onActivity, 100);
    this.onTurn = o.onTurn;
    this.onEdit = o.onEdit;
    this.onTurnStart = o.onTurnStart;
  }

  /** The guide sees each turn of the coding AI in this project. */
  get connected() {
    return this.isConnected;
  }

  /**
   * Called often (every guide update): starts whatever can start now that the folder or repo exists. `hooks`: the
   * project's coding AI has hooks (Claude Code); else turns end when the files go quiet.
   */
  async ensure(dir: string | undefined, hooks = true) {
    if (!dir) return this.stop();
    if (dir !== this.dir || hooks !== this.hooks) {
      this.stop();
      this.dir = dir;
      this.hooks = hooks;
    }
    if (!existsSync(dir)) this.watchParent(dir);
    else if (this.parentWatcher) {
      this.parentWatcher.close();
      this.parentWatcher = null;
    }
    if (!this.files?.running && existsSync(dir)) {
      this.files = new ProjectWatcher(dir, (c) => {
        this.onActivity();
        if (!this.hooks && c.files.length) this.quietTurn();
      });
      this.files.start();
    }
    if (!existsSync(join(dir, ".git"))) return;
    if (hooks && !this.hooked && hasOwnFiles(dir)) {
      try {
        if (!hooksInstalled(dir)) installHooks(dir, this.eventsFile);
        this.hooked = true;
        this.watchEvents();
      } catch {
        /* e.g. the learner's settings file isn't valid JSON: leave it alone, and try again at the next update */
      }
    }
    if (!this.isConnected) {
      this.isConnected = true;
      try {
        this.baseline = await snapshot(dir);
        this.lastEdit = this.baseline;
      } catch {
        this.isConnected = false;
      }
    }
  }

  /** Without hooks: each file change pushes the end of the turn back; a quiet moment ends it. */
  private quietTurn() {
    if (!this.isConnected) return;
    if (this.quiet) clearTimeout(this.quiet);
    this.quiet = setTimeout(() => {
      this.quiet = null;
      if (this.dir) void this.turnEnded();
    }, this.quietMs);
  }

  private watchEvents() {
    if (this.eventsWatcher) return;
    mkdirSync(dirname(this.eventsFile), { recursive: true });
    if (!existsSync(this.eventsFile)) writeFileSync(this.eventsFile, "");
    this.offset = readEvents(this.eventsFile, 0).offset; // only new events from here on
    this.eventsWatcher = watch(this.eventsFile, () => void this.drain());
  }

  private draining = false;
  /** Events came while the last ones were being read (a snapshot can take a while): read again when done. */
  private drainAgain = false;
  private async drain() {
    if (!this.dir) return;
    if (this.draining) {
      // Not dropped: a quick turn's "stop" often comes while the snapshot for its "prompt" still runs.
      this.drainAgain = true;
      return;
    }
    this.draining = true;
    try {
      do {
        this.drainAgain = false;
        const r = readEvents(this.eventsFile, this.offset);
        this.offset = r.offset;
        for (const [i, e] of r.events.entries()) {
          if (!this.dir) return;
          if (e.event === "prompt") {
            this.turnSeen = Date.now();
            this.onTurnStart?.();
            this.lastEdit = this.baseline = await snapshot(this.dir);
          }
          else if (e.event === "edit") {
            if (this.turnSeen !== null) this.turnSeen = Date.now();
            this.onActivity();
            // Edits that came together are diffed once.
            if (r.events[i + 1]?.event !== "edit") await this.editSeen();
          } else if (e.event === "stop") {
            this.turnSeen = null;
            await this.turnEnded();
          }
        }
      } while (this.drainAgain);
    } finally {
      this.draining = false;
    }
  }

  /** What the edits since the last one changed, for the live cards. */
  private async editSeen() {
    if (!this.onEdit || !this.dir) return;
    const from = this.lastEdit ?? this.baseline;
    const now = await snapshot(this.dir);
    if (!now) return;
    this.lastEdit = now;
    if (!from) return;
    const c = await changesBetween(this.dir, from, now);
    if (c.files.length) this.onEdit(c);
  }

  private async turnEnded() {
    const dir = this.dir!;
    const after = await snapshot(dir);
    if (!after) return;
    if (this.baseline) {
      const c = await changesBetween(dir, this.baseline, after);
      if (c.files.length) this.onTurn({ ...c, at: new Date().toISOString() });
    }
    this.lastEdit = this.baseline = after;
    this.onActivity();
  }

  private watchParent(dir: string) {
    if (this.parentWatcher || !existsSync(dirname(dir))) return;
    try {
      const name = basename(dir);
      this.parentWatcher = watch(dirname(dir), (_e, f) => {
        if (f === null || String(f) === name) this.onActivity();
      });
      this.parentWatcher.on("error", () => {
        this.parentWatcher?.close();
        this.parentWatcher = null;
      });
    } catch {
      this.parentWatcher = null; // the normal poll still sees it
    }
  }

  /**
   * Claude Code is in the middle of a turn (hooks only: Codex is never "in" one). A turn that went quiet for
   * TURN_LOST_MS lost its "stop" (Claude Code was closed): it no longer counts, so a step never waits for ever.
   */
  turning(now = Date.now()): boolean {
    return this.turnSeen !== null && now - this.turnSeen < TURN_LOST_MS;
  }

  stop() {
    this.turnSeen = null;
    this.parentWatcher?.close();
    this.parentWatcher = null;
    this.files?.stop();
    this.files = null;
    this.eventsWatcher?.close();
    this.eventsWatcher = null;
    if (this.quiet) clearTimeout(this.quiet);
    this.quiet = null;
    this.isConnected = false;
    this.lastEdit = null;
    this.hooked = false;
    this.dir = null;
  }
}
