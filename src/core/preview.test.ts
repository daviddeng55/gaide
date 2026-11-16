import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanPreview, drawsPreviews, PREVIEW_CSP } from "./preview.ts";

const page = (body: string) => `<html><head><style>body{margin:0}</style></head><body>${body}</body></html>`;

test("a plain page passes, with a policy that blocks every load put in front", () => {
  const out = cleanPreview(page("<h1>Recipe Box</h1><p>24 recipes</p>"))!;
  assert.ok(out.startsWith("<!doctype html>"));
  assert.ok(out.includes(PREVIEW_CSP));
  assert.ok(out.includes("<h1>Recipe Box</h1>"));
});

test("code fences around the page are removed", () => {
  const out = cleanPreview("```html\n" + page("<div>Hi</div>") + "\n```")!;
  assert.ok(!out.includes("```"));
  assert.ok(out.includes("<div>Hi</div>"));
});

test("scripts, frames, objects and style-sheet links are removed", () => {
  const out = cleanPreview(
    page(
      `<div>ok</div><script>alert(1)</script><SCRIPT src="x.js"></SCRIPT><iframe src="https://evil.example"></iframe>` +
        `<object data="x"></object><embed src="x"><link rel="stylesheet" href="https://x/y.css"><meta http-equiv="refresh" content="0;url=https://x"><base href="https://x/">`,
    ),
  )!;
  for (const bad of ["<script", "<SCRIPT", "alert", "<iframe", "<object", "<embed", "<link", "refresh", "<base"]) assert.ok(!out.includes(bad), bad);
  assert.ok(out.includes("<div>ok</div>"));
});

test("an unclosed script tag is still removed", () => {
  const out = cleanPreview(page("<div>ok</div><script>fetch('https://x')"))!;
  assert.ok(!out.includes("<script"));
});

test("event handlers and javascript: links are removed", () => {
  const out = cleanPreview(page(`<div onclick="steal()">a</div><img/onerror=steal() src="data:image/png;base64,AAAA"><a href="javascript:steal()">b</a>`))!;
  assert.ok(!/onclick|onerror|javascript/i.test(out));
});

test("nothing is loaded from outside: remote images and CSS urls go, inline images stay", () => {
  const out = cleanPreview(
    page(
      `<style>@import url("https://x/a.css"); .a{background:url(https://x/track.png)} .b{background:url('data:image/png;base64,AAAA')}</style>` +
        `<img src="https://x/pixel.gif"><img src="data:image/png;base64,BBBB"><a href="https://x">link</a>`,
    ),
  )!;
  assert.ok(!out.includes("https://x"));
  assert.ok(!out.includes("@import"));
  assert.ok(out.includes("data:image/png;base64,AAAA"));
  assert.ok(out.includes("data:image/png;base64,BBBB"));
});

test("an answer that isn't a page, or is far too long, gives no preview", () => {
  assert.equal(cleanPreview(""), null);
  assert.equal(cleanPreview("Sorry, I can't draw that."), null);
  assert.equal(cleanPreview(page("<div>" + "x".repeat(25_000) + "</div>")), null);
  assert.equal(cleanPreview("<script>alert(1)</script>"), null);
});

test("only fast AIs draw previews (a local model would take minutes)", () => {
  assert.equal(drawsPreviews("gemini"), true);
  assert.equal(drawsPreviews("ollama"), false);
  assert.equal(drawsPreviews(null), false);
});
