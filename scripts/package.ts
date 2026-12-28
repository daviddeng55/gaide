// Builds release/Gaide-darwin-<arch>/Gaide.app, a normal Mac app you can copy to /Applications, and
// release/Gaide-<version>-<arch>.zip to send to testers (AirDrop, a USB stick, a download).
// Run: npm run package
//
// Without an Apple Developer ID it's ad-hoc signed: enough for this Mac or another account on it. On another Mac,
// macOS blocks it until the tester allows it once (docs/TESTING.md says how).
// Each ad-hoc build has a new signature, so macOS may drop Accessibility after an update. A self-signed certificate
// keeps the same signature from build to build (made 2026-11-25 on David's Mac, in the login keychain):
//   GAIDE_SIGN_IDENTITY="Gaide Signing" npm run package
// Testers still allow it once on another Mac (it's not notarized), but Accessibility stays after updates.
// With one (Apple Developer Program), set these first and the app is signed and notarized, so it opens anywhere:
//   GAIDE_SIGN_IDENTITY="Developer ID Application: Your Name (TEAMID)"   (security find-identity -v -p codesigning)
//   GAIDE_NOTARY_PROFILE=gaide   (made once with: xcrun notarytool store-credentials gaide --apple-id … --team-id …)
// Rebuilding changes the signature, so macOS may ask for Accessibility again.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { flipFuses, FuseState, FuseV1Options, FuseVersion, getCurrentFuseWire } from "@electron/fuses";
import { packager } from "@electron/packager";

/**
 * Electron's switches ("fuses"), set in its framework before the app is signed. Gaide holds the Accessibility
 * permission, so it must never run someone else's code: with these on, any program on the Mac could start Gaide as a
 * plain Node program (ELECTRON_RUN_AS_NODE=1, NODE_OPTIONS, --inspect) and use that permission to read and control
 * every app. Off, Gaide runs only its own app.asar, checked against the digest packager writes in Info.plist.
 */
const FUSES = {
  [FuseV1Options.RunAsNode]: false,
  [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
  [FuseV1Options.EnableNodeCliInspectArguments]: false,
  [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
  [FuseV1Options.OnlyLoadAppFromAsar]: true,
} as const;

const run = (cmd: string, args: string[]) => execFileSync(cmd, args, { stdio: "inherit" });

run("npm", ["run", "-s", "build"]);
run("npm", ["run", "-s", "build:helper"]);
if (!existsSync("bin/ax-helper")) throw new Error("bin/ax-helper missing");

const arch = process.arch === "arm64" ? "arm64" : "x64";
const identity = process.env.GAIDE_SIGN_IDENTITY?.trim();
const notaryProfile = process.env.GAIDE_NOTARY_PROFILE?.trim();
const selfSigned = !!identity && !identity.startsWith("Developer ID Application:");
if (notaryProfile && selfSigned) throw new Error("Only a Developer ID app can be notarized, not a self-signed one.");
if (notaryProfile && !identity) throw new Error("GAIDE_NOTARY_PROFILE needs GAIDE_SIGN_IDENTITY too: only a signed app can be notarized.");
const outDir = "release";
rmSync(join(outDir, `Gaide-darwin-${arch}`), { recursive: true, force: true });

const [appDir] = await packager({
  dir: ".",
  out: outDir,
  name: "Gaide",
  platform: "darwin",
  arch,
  overwrite: true,
  asar: true,
  appBundleId: "com.daviddeng.gaide",
  appCategoryType: "public.app-category.developer-tools",
  icon: "resources/icon.icns",
  // The Swift helper can't run from inside the app archive: it goes in Contents/Resources.
  extraResource: ["bin/ax-helper", "resources/gaide-vscode"],
  // The fuses go into Electron as soon as it's unpacked, so everything after (the asar digest, signing) sees them.
  afterExtract: [
    async ({ buildPath, arch }) => {
      await flipFuses(join(buildPath, "Electron.app"), { version: FuseVersion.V1, resetAdHocDarwinSignature: arch === "arm64", ...FUSES });
    },
  ],
  // Developer ID: hardened runtime and Electron's own entitlements (osx-sign's defaults), the helper included.
  // A self-signed certificate (trusted for code signing only) isn't in osx-sign's list of valid names: skip its check.
  // It also has no Team ID. With hardened runtime, library validation then refuses Electron's framework and the app
  // crashes at start ("different Team IDs"). Hardened runtime is only for notarizing, so a self-signed build goes without it.
  ...(identity
    ? {
        osxSign: {
          identity,
          continueOnError: false,
          ...(selfSigned ? { identityValidation: false, optionsForFile: () => ({ hardenedRuntime: false }) } : {}),
        },
      }
    : {}),
  ...(identity && notaryProfile ? { osxNotarize: { keychainProfile: notaryProfile } } : {}),
  // Only the built app goes in: compiled code (out/), icons, package.json and runtime dependencies.
  ignore: [
    /^\/(src|scripts|helper|release|bin|docs|design|worktrees|mockups|demo)(\/|$)/,
    /^\/node_modules\/\.(vite|vitest-cache)(\/|$)/,
    /^\/[^/]+\.(md|ts)$/,
    /^\/tsconfig[^/]*\.json$/,
    /^\/\.(git|gitignore|env.*|impeccable|claude)(\/|$)/,
  ],
});

const app = join(appDir, "Gaide.app");
if (!identity) {
  // Ad-hoc: sign the helper first, then the app around it.
  run("codesign", ["--force", "--sign", "-", join(app, "Contents/Resources/ax-helper")]);
  run("codesign", ["--force", "--deep", "--sign", "-", app]);
}
run("codesign", ["--verify", "--deep", "--strict", app]);
// The built app has every fuse as set above, or it isn't handed to anyone.
const wire = await getCurrentFuseWire(app);
for (const [fuse, on] of Object.entries(FUSES)) {
  if (wire[Number(fuse) as FuseV1Options] !== (on ? FuseState.ENABLE : FuseState.DISABLE)) throw new Error(`Electron fuse ${FuseV1Options[Number(fuse)]} isn't ${on ? "on" : "off"} in ${app}`);
}
if (notaryProfile) run("spctl", ["--assess", "--type", "execute", "--verbose", app]);

// The zip keeps the app's signature and permissions (ditto, like Finder's Compress).
const { version } = JSON.parse(readFileSync("package.json", "utf8")) as { version: string };
const zip = join(outDir, `Gaide-${version}-${arch}.zip`);
rmSync(zip, { force: true });
run("ditto", ["-c", "-k", "--sequesterRsrc", "--keepParent", app, zip]);

const how = notaryProfile ? "signed and notarized: opens on any Mac" : selfSigned ? "self-signed: Accessibility stays after updates; other Macs still block it once" : identity ? "signed, not notarized: other Macs still block it" : "ad-hoc signed: on another Mac, see docs/TESTING.md to open it";
console.log(`\nBuilt ${app}\nZip for testers: ${zip} (${how})`);
