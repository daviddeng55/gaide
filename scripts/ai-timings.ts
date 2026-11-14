// Prints how long each kind of AI call takes, from the app's own event log (read-only).
// Run: npm run timings            (all calls)
//      npm run timings -- 7       (only the last 7 days)
import { DatabaseSync } from "node:sqlite";
import { homedir } from "node:os";
import { join } from "node:path";

const days = Number(process.argv[2]) || 0;
const db = new DatabaseSync(join(homedir(), "Library/Application Support/Gaide/guide.db"), { readOnly: true });
const since = days ? new Date(Date.now() - days * 86_400_000).toISOString() : "";

type Row = { label: string; provider: string; n: number; avg: number; max: number; first: number | null; chars: number };
const rows = db
  .prepare(
    `SELECT json_extract(data,'$.label') label, json_extract(data,'$.provider') provider, count(*) n,
            cast(avg(json_extract(data,'$.totalMs')) AS int) avg, max(json_extract(data,'$.totalMs')) max,
            cast(avg(json_extract(data,'$.firstPieceMs')) AS int) first, cast(avg(json_extract(data,'$.chars')) AS int) chars
       FROM events WHERE kind = 'ai_call' AND at >= ?
      GROUP BY label, provider ORDER BY provider, n * avg DESC`,
  )
  .all(since) as Row[];

if (!rows.length) console.log("No AI calls logged yet.");
else
  console.table(
    rows.map((r) => ({
      call: r.label,
      ai: r.provider,
      times: r.n,
      "avg s": +(r.avg / 1000).toFixed(1),
      "max s": +(r.max / 1000).toFixed(1),
      "first words s": r.first === null ? "" : +(r.first / 1000).toFixed(1),
      chars: r.chars,
    })),
  );
