// The two looks (renderer/src/looks.css): each sets the same colours, and words are easy to read on every ground.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { APP_LOOKS, DEFAULT_APP_LOOK, isAppLook } from "./ipc.ts";

const css = readFileSync(new URL("../renderer/src/looks.css", import.meta.url), "utf8");

/** The `--name: value` pairs of a look's first block. */
function tokens(look: string): Map<string, string> {
  const start = css.indexOf(`:root[data-look="${look}"],`);
  const block = css.slice(css.indexOf("{", start), css.indexOf("}", start));
  return new Map([...block.matchAll(/^\s*--([\w-]+):\s*([^;]+);/gm)].map((m) => [m[1]!, m[2]!]));
}

/** "#rrggbb" or "rgb(r g b / a)", laid over `under`. */
function rgb(value: string, under: number[] = [0, 0, 0]): number[] {
  const hex = /^#([0-9a-f]{6})$/i.exec(value);
  if (hex) return [0, 2, 4].map((i) => parseInt(hex[1]!.slice(i, i + 2), 16));
  const m = /^rgb\((\d+) (\d+) (\d+)(?: \/ ([\d.]+))?\)$/.exec(value);
  assert.ok(m, `a colour this test can read: ${value}`);
  const a = Number(m[4] ?? 1);
  return [1, 2, 3].map((i) => Number(m[i]) * a + under[i - 1]! * (1 - a));
}
const light = (c: number[]) => c.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i]!, 0);
const contrast = (a: number[], b: number[]) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);

test("only the two looks are looks", () => {
  assert.ok(isAppLook(DEFAULT_APP_LOOK));
  for (const v of ["cursor", "", null, undefined, 1]) assert.equal(isAppLook(v), false);
});

test("both looks set the same colours", () => {
  const own = new Set(["font-sans", "font-pixel", "edge", "steps", "steps-low", "progress"]); // one look's own parts
  const [a, b] = APP_LOOKS.map((l) => [...tokens(l).keys()].filter((k) => !own.has(k)).sort());
  assert.ok(a!.length > 30);
  assert.deepEqual(a, b);
});

for (const look of APP_LOOKS)
  test(`${look}: words are easy to read (4.5 to 1 or more)`, () => {
    const t = tokens(look);
    for (const on of ["bg", "sidebar", "glass"]) {
      const ground = rgb(t.get(on)!);
      for (const ink of ["label", "label-2", "label-3", "accent", "green", "orange", "red"]) {
        const c = contrast(rgb(t.get(ink)!, ground), ground);
        assert.ok(c >= 4.5, `${ink} on ${on}: ${c.toFixed(2)}`);
      }
    }
    for (const button of ["cta", "accent", "green"]) {
      const c = contrast(rgb(t.get("on-accent")!), rgb(t.get(button)!));
      assert.ok(c >= 4.5, `words on ${button}: ${c.toFixed(2)}`);
    }
  });
