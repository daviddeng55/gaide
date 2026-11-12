import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { APP_NAME, KEYCHAIN_SERVICE, MODEL_ID } from "./config.ts";

test("the model ID is the one decided on (PRD §8)", () => {
  assert.equal(MODEL_ID, "gemini-3.5-flash-lite");
});

test("the Keychain item is named after the app", () => {
  assert.ok(KEYCHAIN_SERVICE.startsWith(APP_NAME));
});

test("the menu bar icons the main process loads exist", () => {
  for (const name of ["trayTemplate.png", "trayTemplate@2x.png"]) {
    assert.ok(existsSync(fileURLToPath(new URL(`../../resources/${name}`, import.meta.url))), name);
  }
});
