// Watches the learner's project folder so a step's check runs the moment something changes, instead of waiting
// for the next poll. macOS reports changes in the whole tree with one recursive watcher (FSEvents).
import { existsSync, watch, type FSWatcher } from "node:fs";
import { basename, join } from "node:path";

/** Folders whose changes never matter to a step (and change constantly: installs, builds, Git's object store). */
const IGNORED = /(^|\/)(node_modules|\.next|\.vercel|\.turbo|dist|out|\.git\/objects|\.git\/logs|\.venv|venv|__pycache__|\.pytest_cache|\.ipynb_checkpoints|\.streamlit\/cache|DerivedData|xcuserdata|\.build|build|target)(\/|$)/;

export type ProjectChange = { files: string[]; git: boolean };

export class ProjectWatcher {
  private watcher: FSWatcher | null = null;
  private pending = new Set<string>();
  private timer: NodeJS.Timeout | undefined;
  private readonly dir: string;
  private readonly onChange: (c: ProjectChange) => void;
  private readonly settleMs: number;
  private readonly maxWaitMs: number;
  private firstPendingAt = 0;

  /**
   * `settleMs`: changes arriving together (an editor saving, `git commit`) are reported once.
   * `maxWaitMs`: during a long, steady stream of changes, report at least this often anyway.
   */
  constructor(dir: string, onChange: (c: ProjectChange) => void, settleMs = 40, maxWaitMs = 500) {
    this.dir = dir;
    this.onChange = onChange;
    this.settleMs = settleMs;
    this.maxWaitMs = maxWaitMs;
  }

  start(): boolean {
    if (this.watcher) return true;
    try {
      this.watcher = watch(this.dir, { recursive: true }, (_event, name) => {
        const file = String(name ?? "");
        if (!file || IGNORED.test(file)) return;
        // FSEvents sometimes names the watched folder itself (e.g. right after it was created).
        if (file === basename(this.dir) && !existsSync(join(this.dir, file))) return;
        const now = Date.now();
        if (!this.pending.size) this.firstPendingAt = now;
        this.pending.add(file);
        clearTimeout(this.timer);
        const overdue = this.maxWaitMs - (now - this.firstPendingAt);
        this.timer = setTimeout(() => this.flush(), Math.max(0, Math.min(this.settleMs, overdue)));
      });
      this.watcher.on("error", () => this.stop());
      return true;
    } catch {
      return false; // the folder doesn't exist yet
    }
  }

  private flush() {
    const files = [...this.pending];
    this.pending.clear();
    this.onChange({ files: files.filter((f) => !f.startsWith(".git")), git: files.some((f) => f.startsWith(".git")) });
  }

  stop() {
    clearTimeout(this.timer);
    this.watcher?.close();
    this.watcher = null;
  }

  get running(): boolean {
    return !!this.watcher;
  }
}

/** Calls `fn` at most once per `ms`, and once more after the last call (so the final change is never missed). */
export function throttle(fn: () => void, ms: number): () => void {
  let last = 0;
  let trailing: NodeJS.Timeout | undefined;
  return () => {
    const now = Date.now();
    clearTimeout(trailing);
    if (now - last >= ms) {
      last = now;
      fn();
    } else {
      trailing = setTimeout(() => {
        last = Date.now();
        fn();
      }, ms - (now - last));
    }
  };
}
