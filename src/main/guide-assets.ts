// The 3D guide character's files (a rigged person and its animations, see resources/guide/README.md), read here and
// handed to the overlay: a window can't read files itself. Only plain model files in that one folder are served.
import { app } from "electron";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

export type GuideAsset = { name: string; data: Uint8Array };

const FILE = /^[a-z0-9_-]+\.(fbx|glb)$/i;

/** resources/guide inside the app (or GAIDE_GUIDE_DIR, to try other models without copying them in). */
export function guideDir() {
  return process.env.GAIDE_GUIDE_DIR || join(app.getAppPath(), "resources", "guide");
}

/** Every model file in the folder; none (an empty list) when the files haven't been downloaded yet. */
export async function guideAssets(): Promise<GuideAsset[]> {
  const dir = guideDir();
  const names = await readdir(dir).catch(() => [] as string[]);
  const out: GuideAsset[] = [];
  for (const name of names.filter((n) => FILE.test(n)).sort()) {
    out.push({ name: name.toLowerCase(), data: new Uint8Array(await readFile(join(dir, name))) });
  }
  return out;
}
