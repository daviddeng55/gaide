// Checks the real-data list (src/core/datasets.ts): each link still downloads, with no login, and its first line has
// every column the list names. Run it before a release, or when a plan's data step fails: npm run check:datasets
import { DATASETS } from "../src/core/datasets.ts";

let bad = 0;
for (const d of DATASETS) {
  for (const url of [...d.urls, ...(d.rawUrls ?? [])]) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": "gaide-dataset-check" }, signal: AbortSignal.timeout(60_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      // Only the first line is needed: read until it ends, then stop the download.
      const reader = res.body!.getReader();
      let head = "";
      const text = new TextDecoder();
      while (!head.includes("\n")) {
        const { done, value } = await reader.read();
        if (done) break;
        head += text.decode(value, { stream: true });
      }
      await reader.cancel();
      const header = head.split(/\r?\n/)[0]!.replace(/^﻿/, "");
      const cols = header.split(d.sep ?? ",").map((c) => c.trim().replace(/^"|"$/g, ""));
      // A file with no header row: its first line is data, so check it has one value per name.
      if (d.names && cols.length !== d.names.length) throw new Error(`${cols.length} values in the first line, not ${d.names.length}`);
      const missing = d.names ? [] : d.columns.filter((c) => !cols.includes(c));
      if (missing.length) throw new Error(`no column ${missing.join(", ")}`);
      console.log(`ok   ${d.id}  ${url}`);
    } catch (e) {
      bad++;
      console.log(`FAIL ${d.id}  ${url}: ${(e as Error).message}`);
    }
  }
}
console.log(bad ? `${bad} link(s) failed` : "all links ok");
process.exit(bad ? 1 : 0);
