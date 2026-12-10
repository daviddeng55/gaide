// Notes under the lines to write (the cursor card shows each under its line: CursorCard.tsx cc-line-note). A course
// step explains its lines in one paragraph ("`shape` is (rows, columns). `value_counts()` counts each label."). Read
// after the code, or not at all (it sat closed under Learn more), it taught little. Plain code puts each sentence
// under the line it is about: the line that has the sentence's first `code` word. No AI.

/** The sentences of a text, never cut inside `code` (a `.str.len()` has full stops in it). */
export function sentences(text: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inCode = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    cur += ch;
    if (ch === "`") inCode = !inCode;
    else if (!inCode && /[.!?]/.test(ch) && (i + 1 === text.length || /\s/.test(text[i + 1]!))) {
      // "e.g." and a number like "0.5" don't end a sentence (the second has no space after the dot anyway).
      if (!/\b(?:e\.g|i\.e|etc|vs)\.$/i.test(cur.trim())) {
        out.push(cur.trim());
        cur = "";
      }
    }
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The ways to find a `code` word in a line, as patterns: as written, then shorter (`dropna(subset=[...])` →
 * `dropna(`, then `dropna`). A name is matched whole: `text` is not in `feature_extraction.text`'s `textual`.
 */
function forms(snippet: string): RegExp[] {
  const s = snippet.trim();
  const word = (w: string) => new RegExp(`(?<![\\w])${esc(w)}(?![\\w])`);
  const out = [/^[A-Za-z_]\w*$/.test(s) ? word(s) : new RegExp(esc(s))];
  const call = /^\.?([\w.]*\w)\(/.exec(s);
  if (call) out.push(new RegExp(`${esc(call[1]!)}\\(`));
  const name = /^\.?([A-Za-z_]\w{2,})/.exec(s);
  if (name && name[1] !== s) out.push(word(name[1]!));
  return out;
}

/** The words a line's ___ stands for (the line as written, against the line the learner sees): "" for none. */
function answerOf(full: string | undefined, shown: string): string[] {
  if (!full || !shown.includes("___")) return [];
  const re = new RegExp(`^${shown.split("___").map(esc).join("(.+?)")}$`);
  return (re.exec(full)?.slice(1) ?? []).map((a) => a.trim()).filter(Boolean);
}

/** A note that says what a ___ is gives the answer away. A number is matched whole (`1` is not in `-1` or `0.1`). */
function gives(sentence: string, answers: string[]): boolean {
  const text = sentence.replace(/`/g, " ");
  return answers.some((a) => (/^-?[\d.]+$/.test(a) ? new RegExp(`(?<![\\w.-])${esc(a)}(?![\\w]|\\.\\d)`) : new RegExp(`(?<![\\w])${esc(a)}(?![\\w])`)).test(text));
}

const isImport = (l: string) => /^\s*(?:import|from)\s/.test(l);

/** How long a line's note may get (two short sentences): the card is narrow. */
const MAX_NOTE = 220;

/**
 * One note per line of `code` ("" for none), from `explain`. null: no sentence could be placed (then the paragraph
 * alone explains). A `code` word in several lines goes to the first line without a note yet. A word of one character
 * (`~`) must be in exactly one line. A sentence with no `code` word, or none found, is left out (the whole paragraph
 * is still under Learn more). No note goes under a line with a ___, and with `full` (the lines with no ___), a
 * sentence that names what a ___ stands for is left out.
 */
export function notesFromExplain(code: string, explain: string | undefined, full?: string): string[] | null {
  if (!explain?.trim()) return null;
  const lines = code.split("\n");
  const fullLines = full?.split("\n");
  const answers = lines.map((l, i) => answerOf(fullLines?.length === lines.length ? fullLines[i] : undefined, l));
  const allAnswers = answers.flat();
  const notes = lines.map(() => "");
  let placed = 0;
  for (const sentence of sentences(explain)) {
    if (gives(sentence, allAnswers)) continue;
    const snippets = [...sentence.matchAll(/`([^`]+)`/g)].map((m) => m[1]!);
    let at = -1;
    for (const snip of snippets) {
      for (const f of forms(snip)) {
        const all = lines.map((l, i) => (l.trim() && f.test(l) ? i : -1)).filter((i) => i >= 0);
        // An import line only when no other line has the word (`text` is a column, not the module).
        const hits = all.some((i) => !isImport(lines[i]!)) && !/^(?:import|from)\s/.test(snip) ? all.filter((i) => !isImport(lines[i]!)) : all;
        if (!hits.length || (snip.trim().length < 2 && hits.length > 1)) continue;
        at = hits.find((i) => !notes[i]) ?? hits[0]!;
        break;
      }
      if (at >= 0) break;
    }
    // A line with a ___ is the learner's to work out (the card's "Work it out" is about it): no note under it. The
    // sentence is left out, not moved to a line it isn't about.
    if (at < 0 || lines[at]!.includes("___")) continue;
    const joined = notes[at] ? `${notes[at]} ${sentence}` : sentence;
    if (joined.length > MAX_NOTE && notes[at]) continue;
    notes[at] = joined;
    placed++;
  }
  return placed ? notes : null;
}
