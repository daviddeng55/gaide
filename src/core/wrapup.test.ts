import assert from "node:assert/strict";
import test from "node:test";
import { cleanLiveUrl } from "./wrapup.ts";

test("live links are cleaned up", () => {
  assert.equal(cleanLiveUrl("climbing-log.vercel.app/"), "https://climbing-log.vercel.app");
  assert.equal(cleanLiveUrl(" https://x.vercel.app/about/ "), "https://x.vercel.app/about");
  assert.equal(cleanLiveUrl("localhost:3000"), null);
  assert.equal(cleanLiveUrl("not a url"), null);
});
