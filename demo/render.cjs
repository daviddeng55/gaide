// Renders demo/scene.html to demo/out/gaide-demo.mp4, one frame at a time (no real-time capture, so no dropped frames).
// Run: npm run demo   (or: npx electron demo/render.cjs [seconds-for-a-still.png])
const { app, BrowserWindow } = require("electron");
const { spawn, execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const W = 1920, H = 1080, FPS = 30;
const outDir = path.join(__dirname, "out");
const still = process.argv.find((a) => /^\d+(\.\d+)?$/.test(a));

app.commandLine.appendSwitch("force-device-scale-factor", "1");
app.dock?.hide();

app.whenReady().then(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  // The app's 3D guide, bundled for the page (demo/guide.ts).
  execFileSync(path.join(__dirname, "../node_modules/.bin/esbuild"), [
    path.join(__dirname, "guide.ts"), "--bundle", "--format=iife", "--log-level=warning", `--outfile=${path.join(outDir, "guide.js")}`,
  ], { stdio: "inherit" });
  const win = new BrowserWindow({
    width: W, height: H, show: false, useContentSize: true, frame: false,
    // webSecurity off: the page reads the model from resources/guide with fetch (file:// to file://).
    webPreferences: { offscreen: true, backgroundThrottling: false, webSecurity: false },
  });
  win.webContents.setFrameRate(60);
  win.webContents.on("console-message", (e) => { if (e.level === "error") console.error("page:", e.message); });
  await win.loadFile(path.join(__dirname, "scene.html"));
  await win.webContents.executeJavaScript("window.ready");

  const frame = async (t) => {
    // An offscreen page paints only when something changes, and capturePage returns the last paint, which can be
    // from before the seek. So: seek, then wait until the page has stopped painting (no paint for 100 ms).
    const settled = new Promise((r) => {
      let timer = setTimeout(done, 100);
      function done() { win.webContents.off("paint", again); r(); }
      function again() { clearTimeout(timer); timer = setTimeout(done, 100); }
      win.webContents.on("paint", again);
    });
    await win.webContents.executeJavaScript(`seek(${t})`);
    win.webContents.invalidate();
    await settled;
    return win.webContents.capturePage();
  };

  if (still) {
    const img = await frame(Number(still));
    const file = path.join(outDir, `still-${still}.png`);
    fs.writeFileSync(file, img.toPNG());
    console.log(file);
    return app.quit();
  }

  const duration = await win.webContents.executeJavaScript("DURATION");
  const file = path.join(outDir, "gaide-demo.mp4");
  const ff = spawn("ffmpeg", [
    "-y", "-loglevel", "error",
    "-f", "rawvideo", "-pix_fmt", "bgra", "-s", `${W}x${H}`, "-r", String(FPS), "-i", "-",
    "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-pix_fmt", "yuv420p", "-movflags", "+faststart", file,
  ], { stdio: ["pipe", "inherit", "inherit"] });

  const total = Math.round(duration * FPS);
  for (let i = 0; i < total; i++) {
    const img = await frame(i / FPS);
    const size = img.getSize();
    const buf = size.width === W && size.height === H ? img.toBitmap() : img.resize({ width: W, height: H }).toBitmap();
    if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once("drain", r));
    if (i % 90 === 0) console.log(`frame ${i}/${total}`);
  }
  ff.stdin.end();
  ff.on("close", (code) => {
    console.log(code === 0 ? file : `ffmpeg failed: ${code}`);
    app.quit();
  });
});
