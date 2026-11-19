// The cursor card's action strip: a step's words turned into a row of small pictures (the app, then paste, then
// Return), so the card can be read at a glance. Plain code (no AI). A sentence becomes chips only when every part of
// it is understood; any other sentence stays as words, so nothing the step says is lost.
import type { TargetRef } from "./plan.ts";

export type Chip =
  | { kind: "app"; app: string }
  /** `code`: the command, when the words name one (a step with no box of its own to show it). */
  | { kind: "paste"; code?: string }
  | { kind: "key"; key: string }
  /**
   * `label`: the button or place to click ("Install"); none for "click here" (where the arrow points). `when`: only
   * then ("if asked", "if it's there").
   */
  | { kind: "click"; label?: string; double?: boolean; when?: string }
  | { kind: "hover"; label: string }
  /** `text`: what to type; empty for "type this" (the box shows it). */
  | { kind: "type"; text: string }
  | { kind: "drag"; from: string; to: string }
  /** Where it happens, when the words say it ("In VS Code's terminal"). */
  | { kind: "place"; text: string }
  /** How long it takes, or what to wait for ("about 10 minutes"). */
  | { kind: "wait"; text: string };

export type StripBlock = { kind: "chips"; chips: Chip[] } | { kind: "text"; text: string };

/** The apps that target names start with (terminal.input → Terminal). */
const APP_OF: Record<string, string> = {
  terminal: "Terminal",
  vscode: "VS Code",
  chrome: "Chrome",
  finder: "Finder",
  python: "Python",
  docker: "Docker",
  xcode: "Xcode",
  simulator: "Simulator",
};

/** The app a step's target is in, by name, or undefined. */
export function appOfTarget(target: TargetRef | undefined): string | undefined {
  if (!target) return undefined;
  if ("name" in target) return APP_OF[target.name.split(".")[0]];
  if ("app" in target) return target.app;
  return undefined;
}

/**
 * A name as on a button or an app: capitalized words, & and `code` ("Download & Install", "Visual Studio Code"),
 * with small joining words between them ("Install on Python by Microsoft").
 */
const WORD = "(?:[A-Z][\\w.'()-]*|&|`[^`]+`)";
const NAME = new RegExp(`^${WORD}(?: (?:(?:on|by|of|in|for) )?${WORD})*$`);
/** A plain thing to click, named in a few small words: "the big blue Mac button", "its empty line", "the VSCode zip". */
const THING = /^(?:the|its|your) ((?:[\w.'-]+ ){0,3}[\w.'-]+)$/i;
const WHEN: [RegExp, string][] = [
  [/\s+if (?:it|they|macOS|the Mac|VS Code) asks?\b.*$/i, "if asked"],
  [/\s+if it's there$/i, "if it's there"],
];
const unquote = (s: string) => s.replace(/^`|`$/g, "");
const label = (s: string) => {
  const t = s.replace(/\s+(?:here|there|on the page)$/i, "");
  return NAME.test(t) ? unquote(t) : THING.exec(t)?.[1];
};

/** One part of a sentence as a chip, or null when it's more than the chips can say. */
function chipOf(clause: string): Chip | null {
  const c = clause.trim().replace(/^then\s+/i, "");
  if (/^click (?:here|there)$/i.test(c)) return { kind: "click" };
  const click = /^(double-)?click (?:on )?(.+)$/i.exec(c);
  if (click) {
    let rest = click[2];
    let when: string | undefined;
    for (const [re, said] of WHEN) if (re.test(rest)) [rest, when] = [rest.replace(re, ""), said];
    const name = label(rest);
    if (!name) return null;
    return { kind: "click", label: name, ...(click[1] ? { double: true } : {}), ...(when ? { when } : {}) };
  }
  const hover = /^hover (?:over )?(.+)$/i.exec(c);
  if (hover) {
    const name = label(hover[1]);
    return name ? { kind: "hover", label: name } : null;
  }
  const place = /^in ((?:VS Code|Terminal|Chrome|Finder)(?:'s [\w ]+)?)(?: \([^)]*\))?$/i.exec(c);
  if (place) return { kind: "place", text: place[1] };
  const takes = /^(?:it )?takes (?:about |up to )?(.+)$/i.exec(c) ?? /^wait (?:about )?(.+)$/i.exec(c);
  if (takes && takes[1].split(" ").length <= 4) return { kind: "wait", text: takes[1] };
  const paste = /^paste\b(.*)$/i.exec(c);
  if (paste) {
    const rest = paste[1].replace(/\s+(?:here|there)$/i, "").trim();
    const code = /^`([^`]+)`$/.exec(rest)?.[1];
    if (code) return { kind: "paste", code };
    // "this", "it", "this address", "the install command", "this request to Claude Code": what to paste is in the box.
    return /`|\b(?:if|until|when|in|into|from)\b/i.test(rest) ? null : { kind: "paste" };
  }
  const key = /^(?:press|hit) (Return|Enter|Esc|Tab|Space|[⌘⌥⌃⇧]+\S+)$/i.exec(c);
  if (key) return { kind: "key", key: key[1] };
  if (/^type (?:this|it|the lines|the code)(?: here)?(?: yourself)?$/i.test(c)) return { kind: "type", text: "" };
  const type = /^type (`[^`]+`|[\w.-]+)(?: here| in the search box)?(?: yourself)?$/i.exec(c);
  if (type) return { kind: "type", text: unquote(type[1]) };
  const drag = /^drag (.+?) (?:onto|into|to) (?:the )?(.+?)(?: folder)?$/i.exec(c);
  if (drag && NAME.test(drag[1]) && NAME.test(drag[2])) return { kind: "drag", from: unquote(drag[1]), to: unquote(drag[2]) };
  return null;
}

/** A sentence (or part of one) as chips, when every part of it is understood; else null. */
function chipsOf(sentence: string): Chip[] | null {
  const chips: Chip[] = [];
  for (const part of sentence.split(/,\s*then\s+|\s+then\s+|,\s+and\s+|\s+and\s+|,\s+/i)) {
    // "click Install, then Agree": a bare name right after a click is the next thing to click.
    const bare = part.trim().replace(/^then\s+/i, "");
    const chip = chips.at(-1)?.kind === "click" && NAME.test(bare) ? ({ kind: "click", label: unquote(bare) } as const) : chipOf(part);
    if (!chip) return null;
    chips.push(chip);
  }
  return chips;
}

/** Words for the card: a full sentence, with a capital letter and an end mark. */
const asSentence = (t: string) => {
  const s = t.trim();
  return `${/^[a-z]/.test(s) ? s[0].toUpperCase() + s.slice(1) : s}${/[.!?]$/.test(s) ? "" : "."}`;
};
/** Letters and digits only, for "does this sentence just say the title again". */
const bare = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, "");

/**
 * The words as blocks, in order: rows of chips, and sentences kept as words. `app` (where the step happens) starts
 * the first row, so "here" needs no arrow to make sense. A sentence that only says `title` again is left out.
 */
export function actionStrip(text: string, opts: { app?: string; title?: string } = {}): StripBlock[] {
  const blocks: StripBlock[] = [];
  const push = (b: StripBlock) => {
    const last = blocks.at(-1);
    if (b.kind === "text" && opts.title && bare(b.text) === bare(opts.title)) return;
    if (b.kind === "chips" && last?.kind === "chips") last.chips.push(...b.chips);
    else if (b.kind === "text" && last?.kind === "text") last.text = `${last.text} ${b.text}`;
    else blocks.push(b);
  };
  // "Look at the data: type this…": the title again, before a colon, says nothing new.
  const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const words = opts.title ? text.replace(new RegExp(`^\\s*${esc(opts.title)}\\s*:\\s*`, "i"), "") : text;
  for (const raw of words.split(/(?<=[.!?])\s+/)) {
    const sentence = raw.trim().replace(/[.!?]+$/, "");
    if (!sentence) continue;
    const whole = chipsOf(sentence);
    if (whole) {
      push({ kind: "chips", chips: whole });
      continue;
    }
    // A colon splits words from pictures: "Tell Git who you are: paste this here and press Return", or the other
    // way round: "Paste this here and press Return: VS Code opens with your project".
    const colon = sentence.indexOf(": ");
    if (colon > 0) {
      const [head, tail] = [sentence.slice(0, colon), sentence.slice(colon + 2)];
      const [headChips, tailChips] = [chipsOf(head), chipsOf(tail)];
      if (headChips || tailChips) {
        push(headChips ? { kind: "chips", chips: headChips } : { kind: "text", text: asSentence(head) });
        push(tailChips ? { kind: "chips", chips: tailChips } : { kind: "text", text: asSentence(tail) });
        continue;
      }
    }
    push({ kind: "text", text: asSentence(raw) });
  }
  // The app starts the first row of chips (with no row, the words say where). A place that names the app already
  // ("In VS Code's terminal") stands for it.
  const first = blocks.find((b) => b.kind === "chips");
  if (opts.app && first && !first.chips.some((c) => c.kind === "place")) first.chips.unshift({ kind: "app", app: opts.app });
  return blocks;
}

/** "Install on Python by Microsoft": one of several Install buttons. The arrow can't tell which, so it doesn't point. */
const QUALIFIED = /\s(?:on|by|of|in|for)\s/;

/**
 * The step's spots: the buttons and items its words name, one per action, in order ("click Downloads", "click
 * Install, then Agree", the thing to drag), for the arrow to point at one by one. Only a name as written on screen
 * counts (capitals, nothing like "on …" after it): the arrow must never point at a wrong button, so every other
 * action is done at the step's own target. `first`: the step starts with one of them ("Click Downloads"), so the arrow
 * starts there, not at the step's own target.
 */
export function spotsIn(text: string, opts: { title?: string } = {}): { labels: string[]; first: boolean } {
  const labels: string[] = [];
  let first: boolean | undefined;
  for (const b of actionStrip(text, opts)) {
    if (b.kind === "text") {
      first ??= false; // a sentence it can't read comes first: what's done first is unknown
      continue;
    }
    for (const c of b.chips) {
      if (c.kind === "app" || c.kind === "place" || c.kind === "wait") continue;
      const name = c.kind === "click" ? c.label : c.kind === "drag" ? c.from : undefined;
      const spot = name && NAME.test(name) && !QUALIFIED.test(name) ? name : undefined;
      first ??= !!spot;
      if (spot && labels.at(-1) !== spot) labels.push(spot);
    }
  }
  return { labels, first: !!first };
}
