// Builds release/ProjectX-darwin-<arch>/ProjectX.app: a menu bar app you can copy to /Applications.
// Run: npm run package
// It's ad-hoc signed (no Apple Developer ID yet), which is enough to run on this Mac or another account on it.
// A copy downloaded from the internet would be blocked by Gatekeeper until it's signed and notarized.
// Rebuilding changes the signature, so macOS may ask for Accessibility again.
import { execFileSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { packager } from "@electron/packager";

const run = (cmd: string, args: string[]) => execFileSync(cmd, args, { stdio: "inherit" });

run("npm", ["run", "-s", "build"]);
run("npm", ["run", "-s", "build:helper"]);
if (!existsSync("bin/ax-helper")) throw new Error("bin/ax-helper missing");

const arch = process.arch === "arm64" ? "arm64" : "x64";
const outDir = "release";
rmSync(join(outDir, `ProjectX-darwin-${arch}`), { recursive: true, force: true });

const [appDir] = await packager({
  dir: ".",
  out: outDir,
  name: "ProjectX",
  platform: "darwin",
  arch,
  overwrite: true,
  asar: true,
  appBundleId: "com.daviddeng.projectx",
  appCategoryType: "public.app-category.developer-tools",
  icon: "resources/icon.icns",
  // Menu bar only: no Dock icon, from the very first moment (not just after app.dock.hide()).
  extendInfo: { LSUIElement: true },
  // The Swift helper can't run from inside the app archive: it goes in Contents/Resources.
  extraResource: ["bin/ax-helper"],
  // Only the built app goes in: compiled code (out/), icons, package.json and runtime dependencies.
  ignore: [
    /^\/(src|scripts|helper|release|bin|docs|design)(\/|$)/,
    /^\/[^/]+\.(md|ts)$/,
    /^\/tsconfig[^/]*\.json$/,
    /^\/\.(git|gitignore|env.*)(\/|$)/,
  ],
});

const app = join(appDir, "ProjectX.app");
// Sign the helper first, then the app around it.
run("codesign", ["--force", "--sign", "-", join(app, "Contents/Resources/ax-helper")]);
run("codesign", ["--force", "--deep", "--sign", "-", app]);
run("codesign", ["--verify", "--deep", "--strict", app]);
console.log(`\nBuilt ${app}`);
