// The request to the coding AI, short, for the card. The full request (core/tutorPlan.ts claudeStep) repeats what the
// card already says above it ("What it will write" is its first line, the step's why is "What it is for"), and ends
// with the same fixed rules each time. On the card: what is new in this request. Copy still copies all of it.

/** The lines of a request to show on the card. */
export function requestPreview(request: string): string[] {
  const out: string[] = [];
  for (const line of request.split("\n")) {
    const head = /^(Create \S+ in this project|Add to the end of \S+, after what is there): /.exec(line);
    if (head) out.push(`${head[1]}: what it will write, above.`);
    else if (/^What it is for: /.test(line)) continue;
    else if (/^Use only /.test(line)) out.push("And Gaide’s usual rules: only the tools in .venv, short and plain, don’t run it.");
    else if (/^After each epoch, add one line to /.test(line)) out.push(line.replace(/,? like \{.*$/, "."));
    else if (line.trim()) out.push(line);
  }
  return out;
}

/**
 * A request step's words, short: only what to do. Plans made before this had more (read first, say yes to a
 * permission, Show Me): the card's first page already teaches, and the card reacts when those things happen.
 */
export function shortRequestSay(say: string): string {
  return say
    .replace(/^First read what .*? will write, below\. Then, in /, "In ")
    .replace(/\s*When it asks for permission[^.]*\./, "")
    .replace(/\s*While it writes, the card says.*$/, "")
    .trim();
}
