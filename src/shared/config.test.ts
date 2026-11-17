import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { APP_NAME, cleanModelId, DEFAULT_MODEL_ID, KEYCHAIN_SERVICE } from "./config.ts";

test("the default model is the one decided on", () => {
  assert.equal(DEFAULT_MODEL_ID, "gemini-3.5-flash");
});

test("a typed model name is cleaned up, and only Gemini names are taken", () => {
  assert.equal(cleanModelId(" models/Gemini-3.5-Flash-Lite "), "gemini-3.5-flash-lite");
  assert.equal(cleanModelId("gemini-3.8-flash-preview"), "gemini-3.8-flash-preview");
  assert.equal(cleanModelId(""), DEFAULT_MODEL_ID);
  assert.equal(cleanModelId("gpt-5"), null);
  assert.equal(cleanModelId("gemini-3.5 flash; rm"), null);
});

test("the Keychain item is named after the app", () => {
  assert.ok(KEYCHAIN_SERVICE.startsWith(APP_NAME));
});

test("the menu bar icons the main process loads exist", () => {
  for (const name of ["trayTemplate.png", "trayTemplate@2x.png"]) {
    assert.ok(existsSync(fileURLToPath(new URL(`../../resources/${name}`, import.meta.url))), name);
  }
});
