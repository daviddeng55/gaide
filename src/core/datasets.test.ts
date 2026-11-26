import assert from "node:assert/strict";
import { test } from "node:test";
import { DATASETS, matchDatasets, matchPictures, readCsv } from "./datasets.ts";

test("every dataset has topics, in lowercase", () => {
  for (const d of DATASETS) {
    assert.ok(d.topics.length >= 3, d.id);
    for (const t of d.topics) assert.equal(t, t.toLowerCase(), `${d.id}: ${t}`);
  }
});

// The check David asked for: common interests, and the data each one should find first. Plain code, no AI.
const CASES: [string[], string][] = [
  [["basketball"], "nba-players"],
  [["video games"], "steam-games"],
  [["Pokemon"], "pokemon"],
  [["chess"], "chess"],
  [["Taylor Swift"], "taylor-swift"],
  [["books", "reading"], "nyt-bestsellers"],
  [["dogs"], "dog-breeds"],
  [["coffee"], "coffee"],
  [["space", "rockets"], "space-launches"],
  [["Marvel", "superheroes"], "marvel"],
  [["Netflix"], "netflix"],
  [["climbing", "hiking"], "himalaya"],
  [["weather"], "seattle-weather"],
  [["stocks", "investing"], "apple-stock"],
  [["texting"], "sms-spam"],
  [["Animal Crossing"], "animal-crossing-villagers"],
  [["houses", "real estate"], "california-housing"],
  [["cycling"], "tour-de-france"],
  [["running"], "boston-marathon"],
  [["soccer"], "premier-league"],
];

for (const [interests, want] of CASES) {
  test(`${interests.join(" + ")} finds ${want}`, () => {
    const got = matchDatasets(interests).map((d) => d.id);
    assert.ok(got.slice(0, 3).includes(want), `top 3 were ${got.slice(0, 3).join(", ")}`);
  });
}

test("an interest with no data finds nothing, so the ideas say so", () => {
  assert.deepEqual(matchDatasets(["knitting"]), []);
  assert.deepEqual(matchDatasets(["machine learning", "data"]), [], "common words alone are not an interest");
});

test("a file with no header row loads with its names", () => {
  const sms = DATASETS.find((d) => d.id === "sms-spam")!;
  assert.equal(readCsv(sms, sms.urls[0]!), `pd.read_csv("${sms.urls[0]}", sep="\\t", header=None, names=["label", "message"])`);
});

test("two interests each get their own data", () => {
  const got = matchDatasets(["video games", "basketball"], 4).map((d) => d.id);
  assert.ok(got.includes("nba-players"), got.join(", "));
  assert.ok(got.includes("steam-games"), got.join(", "));
});

test("a word inside another interest is not a match", () => {
  assert.ok(!matchDatasets(["apple pie"]).some((d) => d.id === "apple-stock"));
});

test("fashion finds the clothes pictures", () => {
  assert.match(matchPictures(["fashion"])[0] ?? "", /FashionMNIST/);
  assert.deepEqual(matchPictures(["chess"]), []);
});

test("accents don't matter: Pokémon finds pokemon", () => {
  assert.equal(matchDatasets(["Pokémon"])[0]?.id, "pokemon");
});

test("every one-click pick on the likes page finds data", () => {
  for (const p of ["video games", "basketball", "music", "movies", "space", "Pokémon", "food", "dogs", "football", "books"])
    assert.ok(matchDatasets([p]).length, p);
});
