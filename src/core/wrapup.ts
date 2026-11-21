// The finish line (PRD §5.7): the project's public link, checked in plain code.

/** The live link as typed: https added if missing, no trailing slash. Null if it isn't a web address. */
export function cleanLiveUrl(raw: string): string | null {
  let u = raw.trim();
  if (!u) return null;
  if (!/^https?:\/\//.test(u)) u = `https://${u}`;
  try {
    const url = new URL(u);
    if (!url.hostname.includes(".") || url.hostname === "localhost") return null;
    return `${url.origin}${url.pathname}`.replace(/\/+$/, "");
  } catch {
    return null;
  }
}
