// VS Code's terminal (and Cursor's) gives no text to other apps. Gaide's helper extension (resources/gaide-vscode)
// runs inside the editor and writes one line per ended command to a file in Gaide's folder. This side installs the
// helper (with the editor's own command line tool), keeps the "Gaide is guiding" flag fresh, and reads the new lines.
import { execFile } from "node:child_process";
import { closeSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, readSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnded, type EndedCommand } from "../core/observe/trouble.ts";

export const EDITOR_HELPER_DIR = fileURLToPath(new URL("../../resources/gaide-vscode", import.meta.url));

/** Where the helper looks (it can't ask Gaide): the same for the app and for development runs. */
export const GAIDE_DATA_DIR = join(homedir(), "Library", "Application Support", "Gaide");

/** The editors the helper goes into: the app, its command line tool inside the app, and where it keeps extensions. */
const EDITORS = [
  { app: "Visual Studio Code", tools: ["code"], extensions: join(homedir(), ".vscode", "extensions") },
  { app: "Cursor", tools: ["cursor", "code"], extensions: join(homedir(), ".cursor", "extensions") },
];

/** "Visual Studio Code" → "VS Code's terminal", for the bubble's words. */
export const terminalLabel = (app: string | undefined) => `${/cursor/i.test(app ?? "") ? "Cursor" : "VS Code"}'s terminal`;

const TOUCH_MS = 10_000;
const INSTALL_RETRY_MS = 60_000;

const CONTENT_TYPES = `<?xml version="1.0" encoding="utf-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension=".json" ContentType="application/json"/><Default Extension=".js" ContentType="application/javascript"/><Default Extension=".vsixmanifest" ContentType="text/xml"/></Types>`;

const vsixManifest = (p: { name: string; publisher: string; version: string; displayName: string; description: string; engine: string }) =>
  `<?xml version="1.0" encoding="utf-8"?><PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011"><Metadata><Identity Language="en-US" Id="${p.name}" Version="${p.version}" Publisher="${p.publisher}"/><DisplayName>${p.displayName}</DisplayName><Description xml:space="preserve">${p.description.replace(/[<&]/g, " ")}</Description><Categories>Other</Categories><Properties><Property Id="Microsoft.VisualStudio.Code.Engine" Value="${p.engine}"/></Properties></Metadata><Installation><InstallationTarget Id="Microsoft.VisualStudio.Code"/></Installation><Dependencies/><Assets><Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true"/></Assets></PackageManifest>`;

const run = (file: string, args: string[], cwd?: string) =>
  new Promise<boolean>((resolve) => execFile(file, args, { cwd, timeout: 60_000 }, (err) => resolve(!err)));

export class EditorTerminal {
  private readonly flag: string;
  private readonly file: string;
  private readonly followFile: string;
  private readonly helperDir: string;
  private readonly installs: boolean;
  private offset = 0;
  private touchedAt = 0;
  private triedAt = 0;
  private installing = false;
  private rest = "";

  /** `dir`: Gaide's data folder. `helperDir`: the helper extension's files. `install: false` for tests. */
  constructor(o: { dir?: string; helperDir?: string; install?: boolean } = {}) {
    const dir = o.dir ?? GAIDE_DATA_DIR;
    this.flag = join(dir, "terminal-watch");
    this.file = join(dir, "terminal-events.jsonl");
    this.followFile = join(dir, "follow.json");
    this.helperDir = o.helperDir ?? EDITOR_HELPER_DIR;
    this.installs = o.install ?? true;
    mkdirSync(dir, { recursive: true });
    rmSync(this.file, { force: true }); // commands from an earlier run are no news
  }

  /**
   * Called every look while a step is on screen: says "Gaide is guiding" to the helper (it records only then), and
   * gives the commands that ended since the last call.
   */
  poll(now = Date.now()): EndedCommand[] {
    if (now - this.touchedAt >= TOUCH_MS) {
      this.touchedAt = now;
      try {
        if (existsSync(this.flag)) utimesSync(this.flag, new Date(now), new Date(now));
        else writeFileSync(this.flag, "");
      } catch {
        /* next time */
      }
      if (this.installs && now - this.triedAt >= INSTALL_RETRY_MS) {
        this.triedAt = now;
        void this.install();
      }
    }
    let size = 0;
    try {
      size = statSync(this.file).size;
    } catch {
      return [];
    }
    if (size < this.offset) this.offset = 0; // the file was started again
    if (size === this.offset) return [];
    const buf = Buffer.alloc(Math.min(size - this.offset, 1_000_000));
    const fd = openSync(this.file, "r");
    try {
      readSync(fd, buf, 0, buf.length, size - buf.length);
    } finally {
      closeSync(fd);
    }
    this.offset = size;
    const lines = (this.rest + buf.toString("utf8")).split("\n");
    this.rest = lines.pop() ?? ""; // a line still being written
    return lines.map(parseEnded).filter((c): c is EndedCommand => !!c);
  }

  /**
   * Follow along: the helper opens this file (at the line) in the editor window that has it, beside the terminal and
   * without taking the keyboard. Only a path, a line and the columns of the words to box go in the file; the helper
   * drops a request older than 10 s.
   */
  follow(path: string, line?: number, words?: { from: number; to: number }, now = Date.now()) {
    try {
      writeFileSync(this.followFile, JSON.stringify({ at: now, path, ...(line ? { line } : {}), ...(line && words ? { words } : {}) }));
    } catch {
      /* Gaide's folder is gone: nothing to open */
    }
  }

  /** Gaide stops guiding (paused, or quit): the helper stops recording at once. */
  stop() {
    rmSync(this.flag, { force: true });
    rmSync(this.file, { force: true });
    rmSync(this.followFile, { force: true });
    this.offset = 0;
    this.rest = "";
    this.touchedAt = 0;
  }

  /**
   * Puts the helper into each editor that is on this Mac and doesn't have this version yet (the editor may be
   * installed during setup, so this is tried again later). Uses the editor's own tool: `code --install-extension`.
   */
  async install(): Promise<string[]> {
    if (this.installing) return [];
    this.installing = true;
    const done: string[] = [];
    try {
      const pkg = JSON.parse(readFileSync(join(this.helperDir, "package.json"), "utf8")) as { name: string; publisher: string; version: string; displayName: string; description: string; engines: { vscode: string } };
      const folder = `${pkg.publisher}.${pkg.name}-${pkg.version}`;
      let vsix: string | null = null;
      for (const e of EDITORS) {
        const bin = ["/Applications", join(homedir(), "Applications")].map((d) => join(d, `${e.app}.app`, "Contents", "Resources", "app", "bin"));
        const tool = bin.flatMap((b) => e.tools.map((t) => join(b, t))).find((p) => existsSync(p));
        if (!tool) continue;
        const have = existsSync(e.extensions) && readdirSync(e.extensions).some((n) => n.toLowerCase() === folder.toLowerCase());
        if (have) continue;
        vsix ??= await this.pack(pkg);
        if (vsix && (await run(tool, ["--install-extension", vsix, "--force"]))) done.push(e.app);
      }
      if (vsix) rmSync(join(vsix, ".."), { recursive: true, force: true });
    } catch {
      /* tried again later */
    } finally {
      this.installing = false;
    }
    return done;
  }

  /** The helper as one .vsix file (a zip with two manifest files), which is what the editor's tool installs. Null: it could not be made. */
  async pack(pkg: { name: string; publisher: string; version: string; displayName: string; description: string; engines: { vscode: string } }): Promise<string | null> {
    const dir = mkdtempSync(join(tmpdir(), "gaide-vsix-"));
    mkdirSync(join(dir, "extension"));
    for (const f of ["package.json", "extension.js"]) copyFileSync(join(this.helperDir, f), join(dir, "extension", f));
    writeFileSync(join(dir, "[Content_Types].xml"), CONTENT_TYPES);
    writeFileSync(join(dir, "extension.vsixmanifest"), vsixManifest({ ...pkg, engine: pkg.engines.vscode }));
    const out = join(dir, "gaide-terminal.vsix");
    return (await run("/usr/bin/zip", ["-q", "-r", "-X", out, "[Content_Types].xml", "extension.vsixmanifest", "extension"], dir)) ? out : null;
  }
}
