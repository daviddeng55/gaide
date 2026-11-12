// Turns typed words into a full-text search query for SQLite's FTS5 (from Gloss).

/**
 * "npm ERR enoe" -> `"npm" "ERR" "enoe"*`: every word must appear (in any order), and the last word may be
 * unfinished. Punctuation and FTS5 syntax are ignored, so nothing typed can break the query.
 * Returns "" when there's nothing to search for.
 */
export function toFtsQuery(input: string): string {
  const words = (input.match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, 12);
  return words.map((w, i) => `"${w}"${i === words.length - 1 ? "*" : ""}`).join(" ");
}
