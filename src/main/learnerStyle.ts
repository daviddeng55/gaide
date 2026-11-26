// How the learner check types code "like a learner" (learner-smoke.ts): Gaide's line checks must take it.

/** The answer as a learner might type it: no spaces around a plain `=`, single quotes where that's the same string. */
export function learnerStyle(code: string): string {
  return code
    .split("\n")
    .map((l) => singleQuoted(l.replace(/^(\s*[A-Za-z_][\w.]*)\s=\s(?!=)/, "$1=")))
    .join("\n");
}

/**
 * Each plain "..." string of the line in single quotes, when that is the same string (no ' or \ in it, not an f-string).
 * Walks the strings one by one: a regex over the line paired the closing quote of one string with the opening quote
 * of the next (`f"… items):", x["item"]` became `f"… items):', x['item"]`).
 */
function singleQuoted(line: string): string {
  let out = "";
  for (let i = 0; i < line.length; ) {
    const ch = line[i]!;
    if (ch === "#") return out + line.slice(i);
    if (ch !== '"' && ch !== "'") {
      out += ch;
      i++;
      continue;
    }
    let j = i + 1;
    while (j < line.length && line[j] !== ch) j += line[j] === "\\" ? 2 : 1;
    const body = line.slice(i + 1, j);
    const prefixed = /[A-Za-z]$/.test(out); // f"…", r"…", b"…": left as they are
    out += ch === '"' && !prefixed && !/['\\]/.test(body) ? `'${body}'` : line.slice(i, j + 1);
    i = j + 1;
  }
  return out;
}
