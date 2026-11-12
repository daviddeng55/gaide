// Development check of the hotkey panel with the pretend AI (GAIDE_AI=mock GAIDE_DB=… GAIDE_SMOKE_ASK=<dir>). Expects the
// frontmost app to be a Terminal showing an error (the script that runs this sets that up).
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { BrowserWindow } from "electron";
import type { AskService } from "./ask.ts";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function smokeAsk(o: { dir: string; asker: AskService; win: () => BrowserWindow | null }) {
  const t0 = performance.now();
  await o.asker.open();
  console.log("ASK opened in", Math.round(performance.now() - t0), "ms; looking at:", JSON.stringify(o.asker.view().screen));
  await wait(600);
  await o.asker.ask("what does this error mean?");
  const t = o.asker.view().turns[0];
  console.log("ASK answer:", t.answer, t.error ?? "");
  await o.asker.ask("how do I stop the other one?");
  console.log("ASK follow-up turns:", o.asker.view().turns.length);
  await wait(500);
  const win = o.win();
  if (win) writeFileSync(join(o.dir, "ask.png"), (await win.webContents.capturePage()).toPNG());
}
