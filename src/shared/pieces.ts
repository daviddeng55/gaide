// The cursor card shows long code a few lines at a time, one part of the card each (guide/CursorCard.tsx).

/** Code longer than this is shown a few lines at a time, one part of the card each. */
const PIECE_LINES = 4;

/** The code in pieces of about 4 lines (never a last piece of 1 line). */
export function codePieces(code: string): { from: number; lines: string[] }[] {
  const lines = code.split("\n");
  if (lines.length <= PIECE_LINES + 1) return [{ from: 1, lines }];
  const out: { from: number; lines: string[] }[] = [];
  for (let i = 0; i < lines.length; i += PIECE_LINES) out.push({ from: i + 1, lines: lines.slice(i, i + PIECE_LINES) });
  const last = out.at(-1)!;
  if (last.lines.length === 1 && out.length > 1) {
    out.pop();
    out.at(-1)!.lines.push(...last.lines);
  }
  // An empty line at a piece's edge only takes room: shown without it (the line numbers stay the code's own).
  for (const p of out) {
    while (p.lines.length > 1 && !p.lines[0]!.trim()) (p.lines.shift(), p.from++);
    while (p.lines.length > 1 && !p.lines.at(-1)!.trim()) p.lines.pop();
  }
  return out;
}

/**
 * The change on a line, in words. When the whole new line is long and the code box below already shows it, the words
 * point there instead of repeating it (a 150-character line was on the card twice, four lines each).
 */
export function lineChangeWords(change: string, shown: string | undefined): string {
  const whole = /^make it `(.+)`$/.exec(change)?.[1];
  return whole && whole.length > 60 && shown?.trim() === whole.trim() ? "make it the line below" : change;
}
