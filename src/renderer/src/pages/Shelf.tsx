// The course shelf: the tested courses as video-style cards (a picture, its length in a corner, a progress bar when
// you started it), and a card to make your own project. Home and the start page show it. A new course opens its
// pages (overview, skills, plan, who writes the code: Pick.tsx); a course you started opens its project again, so a
// click never makes a second copy.
import { Check, Play, Plus } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { CourseCard, ProjectSummary } from "../../../shared/ipc.ts";
import type { Route } from "../hooks.ts";
import { useLook } from "../look.ts";
import { Pixels } from "../Pixels.tsx";
import { cx } from "../ui.tsx";

type Go = (r: Route | string) => void;

export function CourseShelf({
  go,
  courses,
  projects,
  aiReady,
  title = "Recommended for you",
  note,
  own = true,
  onStart,
  startLabel,
  disabled,
  featured,
  badges = true,
}: {
  go: Go;
  courses: CourseCard[];
  projects: ProjectSummary[];
  aiReady: boolean;
  /** Empty: no header (the page says it). */
  title?: string;
  note?: ReactNode;
  /** Show the "Make your own project" card. */
  own?: boolean;
  /** Picks a course (the start page shows its pages); else Home's: go to the start page's pages for it. */
  onStart?: (id: string) => Promise<void>;
  /** The play label on a course not started yet ("Start", "Use This Course"). */
  startLabel?: string;
  disabled?: boolean;
  /** A course shown first, big, under "Start here"; the rest go under "More courses". */
  featured?: string;
  /** The "Tested" badge on each card (off where the page says it once for all). */
  badges?: boolean;
}) {
  const [starting, setStarting] = useState<string | null>(null);
  if (!courses.length && !own) return null;

  const start = async (id: string) => {
    if (starting || disabled) return;
    setStarting(id);
    try {
      if (onStart) await onStart(id);
      else go({ page: "pick", course: id });
    } finally {
      setStarting(null);
    }
  };

  const card = (c: CourseCard, big = false) => {
      // A course you started is a project with its title: open it, don't start a copy.
      const mine = projects.find((p) => p.title === c.title);
      const done = mine ? Math.max(0, mine.done - mine.skipped) : 0;
      // In a course in chapters, the bar is for the whole course: the chapters before, and this one's share.
      const ch = mine?.chapter;
      const share = ch ? ch.share : mine && mine.total ? done / mine.total : 0;
      const pct = Math.round((ch ? (ch.at - 1 + share) / ch.of : share) * 100);
      const finished = !!mine && !mine.currentStep;
      return (
        <li key={c.id} className={big ? "shelf-featured" : undefined}>
          <button
            className={cx("shelf-card", big && "shelf-card-big")}
            disabled={!!starting || disabled}
            onClick={() => (mine ? go({ page: "project", id: mine.id, tab: "now" }) : void start(c.id))}
          >
            <span className="shelf-thumb" data-art={c.id}>
              <Art id={c.id} />
              {badges && (
                <span className="shelf-badge shelf-tested">
                  <Check size={11} strokeWidth={3} aria-hidden /> Tested
                </span>
              )}
              <span className="shelf-badge shelf-time">{c.chapters ? `${c.chapters.length} chapters · about ${c.hours} h` : `about ${c.hours} h`}</span>
              <span className="shelf-play" aria-hidden>
                <Play size={18} fill="currentColor" strokeWidth={0} />
              </span>
              {mine && (
                <span className="shelf-progress" aria-hidden>
                  <i style={{ width: `${Math.max(pct, 3)}%` }} />
                </span>
              )}
            </span>
            <span className="shelf-text">
              <b>{c.title}</b>
              {big && <span className="shelf-pitch">{c.pitch}</span>}
              <span className="shelf-meta">
                {/* The project adds a setup part first (its size depends on the Mac and the mode), so the project counts more. */}
                {ch ? `Chapter ${ch.at} of ${ch.of} · ${ch.title}` : c.chapters ? `${c.chapters.length} chapters · ${c.skills[0]}` : `${c.parts} parts · ${c.steps} steps + setup · ${c.skills[0]}`}
              </span>
              <span className={cx("shelf-action", mine && "shelf-action-mine")}>
                {starting === c.id
                  ? "Starting…"
                  : finished && ch && ch.at < ch.of
                    ? `Chapter ${ch.at} done · Open`
                    : finished
                    ? "Finished · Open"
                    : mine
                      ? `Continue · ${done} of ${mine.total} done`
                      : (startLabel ?? "Start")}
              </span>
            </span>
          </button>
        </li>
      );
  };
  const top = featured ? courses.find((c) => c.id === featured) : undefined;
  const rest = top ? courses.filter((c) => c !== top) : courses;

  return (
    <section className="shelf" aria-label={title}>
      {title && (
        <header className="shelf-head">
          <h2>{title}</h2>
          {note && <p>{note}</p>}
        </header>
      )}
      {top && (
        <>
          <h3 className="shelf-sub">Start here</h3>
          <ul className="shelf-feature">{card(top, true)}</ul>
          <h3 className="shelf-sub">More courses</h3>
        </>
      )}
      <ul className="shelf-grid">
        {rest.map((c) => card(c))}
        {own && (
          <li>
            <button className="shelf-card shelf-own" onClick={() => go("new")} disabled={!!starting}>
              <span className="shelf-thumb">
                <span className="shelf-plus" aria-hidden>
                  <Plus size={26} strokeWidth={2.25} />
                </span>
                <span className="shelf-own-words">Your idea</span>
              </span>
              <span className="shelf-text">
                <b>Make your own project</b>
                <span className="shelf-meta">
                  Tell Gaide what you like. It plans an ML project around it, with your own data.
                </span>
                <span className="shelf-action">
                  {aiReady ? "Start" : "Needs the free AI · 2 minutes to connect"}
                </span>
              </span>
            </button>
          </li>
        )}
      </ul>
    </section>
  );
}

// ---------- the pictures on the cards ----------

/** Each course's picture: what its data looks like. Decoration only; the title says the same in words. */
export function Art({ id }: { id: string }) {
  const look = useLook();
  const art = artOf(id);
  return art && look === "terminal" ? <Pixels>{art}</Pixels> : art;
}

function artOf(id: string): ReactNode {
  if (id === "car-mpg") return <CarArt />;
  if (id === "clothes-images") return <ClothesArt />;
  if (id === "spotify-genres") return <SongArt />;
  if (id === "spam-filter") return <SpamArt />;
  if (id === "everest") return <PeakArt />;
  if (id === "pokemon-groups") return <GroupsArt />;
  if (id === "rain-tomorrow") return <RainArt />;
  if (id === "diamonds") return <GemArt />;
  if (id === "watch-next") return <WatchArt />;
  if (id === "plot-writer") return <WriteArt />;
  if (id === "olympic-sport") return <PodiumArt />;
  if (id === "space-rocks") return <RockArt />;
  if (id === "swift-eras") return <ErasArt />;
  if (id === "earth-from-space") return <SatelliteArt />;
  if (id === "football-match") return <PitchArt />;
  if (id === "ramen-rating") return <BowlArt />;
  if (id === "hero-villain") return <MaskArt />;
  return null;
}

const svg = (children: ReactNode) => (
  <svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" aria-hidden>
    {children}
  </svg>
);

/** Cars: heavier cars go fewer miles a gallon, and a fitted line through the dots. */
function CarArt() {
  // Fixed dots that fall from top left to bottom right, with some spread.
  const dots = [
    [34, 44], [48, 58], [56, 40], [70, 66], [78, 52], [92, 74], [100, 62], [112, 84], [120, 70], [134, 92],
    [142, 80], [150, 100], [162, 88], [170, 108], [182, 96], [190, 118], [204, 106], [212, 124], [224, 116],
    [232, 132], [246, 124], [256, 142], [268, 134], [282, 148], [60, 76], [128, 60], [196, 136], [240, 104],
  ];
  return svg(
    <>
      <g stroke="rgb(255 255 255 / 0.12)" strokeWidth="1">
        {[40, 80, 120, 160].map((y) => <line key={y} x1="0" x2="320" y1={y} y2={y} />)}
      </g>
      {dots.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="4.2" fill="rgb(255 255 255 / 0.85)" />
      ))}
      <line x1="20" y1="42" x2="300" y2="150" stroke="#ff6b4a" strokeWidth="5" strokeLinecap="round" />
    </>,
  );
}

/** Clothes: a T-shirt and a sneaker drawn in big pixels, as the computer sees them. */
function ClothesArt() {
  const shirt = [
    "..##..##..",
    ".###..###.",
    "##########",
    "##########",
    "..######..",
    "..######..",
    "..######..",
    "..######..",
  ];
  const shoe = [
    "..........",
    "..........",
    "...##.....",
    "...####...",
    "...######.",
    "##########",
    "##########",
    "..........",
  ];
  // Kept clear of both badges: the shirt starts below "Tested", the shoe ends above the length.
  const draw = (rows: string[], x0: number, y0: number, tone: (r: number, c: number) => number) =>
    rows.flatMap((row, r) =>
      [...row].map((ch, c) =>
        ch === "#" ? (
          <rect key={`${x0}-${r}-${c}`} x={x0 + c * 13} y={y0 + r * 13} width="12" height="12" rx="1.5" fill={`rgb(255 255 255 / ${tone(r, c)})`} />
        ) : null,
      ),
    );
  return svg(
    <>
      {draw(shirt, 26, 52, (r, c) => 0.55 + ((r * 3 + c * 7) % 5) * 0.09)}
      {draw(shoe, 168, 24, (r, c) => 0.5 + ((r * 5 + c * 3) % 5) * 0.1)}
    </>,
  );
}

/** Songs: an equaliser, the sound features (tempo, energy) the model reads. */
function SongArt() {
  const bars = [38, 62, 90, 120, 84, 56, 104, 132, 96, 70, 46, 80, 112, 140, 100, 66, 42, 72, 98, 58];
  return svg(
    <>
      {bars.map((h, i) => (
        <rect
          key={i}
          x={18 + i * 14.6}
          y={160 - h}
          width="9"
          height={h}
          rx="4.5"
          fill={i % 5 === 3 ? "#ffd2c6" : "rgb(255 255 255 / 0.8)"}
        />
      ))}
    </>,
  );
}

/** Texts: message bubbles, left and right, and one caught as spam (crossed out in coral). */
function SpamArt() {
  // Three bubbles, kept clear of the Tested badge (top left) and the length badge (bottom right).
  const bubbles: [number, number, number, boolean, boolean][] = [
    // x, y, width, from me (right side), spam
    [150, 18, 150, true, false],
    [24, 58, 150, false, false],
    [24, 98, 190, false, true],
  ];
  return svg(
    <>
      {bubbles.map(([x, y, w, mine, spam], i) => (
        <g key={i}>
          <rect x={x} y={y} width={w} height="28" rx="14" fill={spam ? "#ff6b4a" : mine ? "rgb(255 255 255 / 0.92)" : "rgb(255 255 255 / 0.6)"} />
          {[0, 1].map((j) => (
            <rect key={j} x={x + 14} y={y + 9 + j * 7} width={(w - 28) * (j ? 0.55 : 0.85)} height="3.5" rx="1.75" fill={spam ? "rgb(255 255 255 / 0.85)" : "rgb(20 40 90 / 0.35)"} />
          ))}
          {spam && <line x1={x - 6} y1={y + 14} x2={x + w + 6} y2={y + 14} stroke="#fff" strokeWidth="3" strokeLinecap="round" />}
        </g>
      ))}
    </>,
  );
}

/** A mask, half hero (white, blue eye) and half villain (dark, red eye), with a lightning bolt. Clear of both badges. */
function MaskArt() {
  const mask = "M160 58 C120 50 82 62 74 92 C70 112 92 128 116 126 C136 124 148 114 160 104 C172 114 184 124 204 126 C228 128 250 112 246 92 C238 62 200 50 160 58 Z";
  return svg(
    <>
      <defs>
        <clipPath id="mask-left">
          <rect x="0" y="0" width="160" height="180" />
        </clipPath>
        <clipPath id="mask-right">
          <rect x="160" y="0" width="160" height="180" />
        </clipPath>
      </defs>
      <path d={mask} fill="#fff" clipPath="url(#mask-left)" />
      <path d={mask} fill="#1a1030" clipPath="url(#mask-right)" />
      <ellipse cx="118" cy="94" rx="16" ry="9" fill="#4a8cff" />
      <ellipse cx="202" cy="94" rx="16" ry="9" fill="#ff3b3b" />
      <path d="M272 36 L258 70 L270 70 L262 100 L286 60 L273 60 L282 36 Z" fill="#ffe08a" />
    </>,
  );
}

/** A bowl of noodles with steam, and a star. Clear of both badges. */
function BowlArt() {
  return svg(
    <>
      {[128, 160, 192].map((x, i) => (
        <path key={i} d={`M${x} 70 q-10 -12 0 -24 q10 -12 0 -24`} fill="none" stroke="rgb(255 255 255 / 0.55)" strokeWidth="4" strokeLinecap="round" />
      ))}
      {[0, 1, 2, 3].map((i) => (
        <path key={i} d={`M${104 + i * 8} 96 q24 ${i % 2 ? -10 : 10} 48 0 t48 0`} fill="none" stroke="#ffe08a" strokeWidth="4" strokeLinecap="round" />
      ))}
      <path d="M86 92 L234 92 Q230 150 160 156 Q90 150 86 92 Z" fill="#fff" />
      <rect x="86" y="92" width="148" height="9" rx="4.5" fill="rgb(255 255 255 / 0.9)" />
      <path d="M100 112 Q160 124 220 112" fill="none" stroke="#e0485e" strokeWidth="4" strokeLinecap="round" />
      <path d="M262 40 l6 13 14 1.5 -10.5 9.5 3 14 -12.5 -7 -12.5 7 3 -14 -10.5 -9.5 14 -1.5 Z" fill="#ffe08a" />
    </>,
  );
}

/** A pitch from above: mown stripes, the halfway line and centre circle, and a ball. Clear of both badges. */
function PitchArt() {
  return svg(
    <>
      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
        <rect key={i} x={i * 40} y="0" width="40" height="180" fill={i % 2 ? "rgb(255 255 255 / 0.06)" : "transparent"} />
      ))}
      <g fill="none" stroke="rgb(255 255 255 / 0.75)" strokeWidth="2.5">
        <line x1="160" y1="0" x2="160" y2="180" />
        <circle cx="160" cy="90" r="34" />
        <rect x="-4" y="52" width="44" height="76" />
        <rect x="280" y="52" width="44" height="76" />
      </g>
      <circle cx="160" cy="90" r="3" fill="rgb(255 255 255 / 0.75)" />
      <circle cx="226" cy="62" r="13" fill="#fff" />
      <path d="M226 55 L232 59.5 L229.7 66.5 L222.3 66.5 L220 59.5 Z" fill="#1d5a2a" />
    </>,
  );
}

/** A peak: two ridges, snow on the top, and a small flag where few get to. */
function PeakArt() {
  return svg(
    <>
      <path d="M0 180 L70 96 L104 128 L176 34 L250 118 L280 96 L320 140 L320 180 Z" fill="rgb(255 255 255 / 0.35)" />
      <path d="M0 180 L96 120 L140 150 L206 84 L320 168 L320 180 Z" fill="rgb(255 255 255 / 0.22)" />
      <path d="M176 34 L154 62 L166 58 L176 68 L188 58 L198 64 Z" fill="#fff" />
      <line x1="176" y1="34" x2="176" y2="10" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M176 10 L196 16 L176 22 Z" fill="#ff6b4a" />
    </>,
  );
}

/** Groups found with no labels: three clouds of dots, each with its centre marked. */
function GroupsArt() {
  const clouds: [number, number, string][] = [
    [80, 110, "rgb(255 255 255 / 0.85)"],
    [170, 60, "#ffe08a"],
    [250, 120, "#ffb3a1"],
  ];
  // Fixed offsets, the same for every cloud: no randomness, so the picture never changes.
  const spots = [[-22, -8], [-12, 14], [0, -18], [8, 6], [18, -4], [-4, 24], [24, 16], [-26, 10], [12, -20], [30, -2], [-16, -24], [4, 30]];
  return svg(
    <>
      {clouds.map(([cx, cy, fill], i) => (
        <g key={i}>
          {spots.map(([dx, dy], j) => (
            <circle key={j} cx={cx + dx * 1.3} cy={cy + dy * 1.2} r="5" fill={fill} />
          ))}
          <circle cx={cx} cy={cy} r="10" fill="none" stroke="#fff" strokeWidth="3" />
        </g>
      ))}
    </>,
  );
}

/** Days in a row: a bar for each day's rain, and tomorrow's bar still a question (dashed). */
function RainArt() {
  const days = [40, 70, 22, 0, 0, 12, 58, 84, 36, 0, 18, 64];
  return svg(
    <>
      <line x1="16" x2="304" y1="150" y2="150" stroke="rgb(255 255 255 / 0.5)" strokeWidth="2" />
      {days.map((h, i) => (
        <rect key={i} x={20 + i * 22} y={148 - h} width="14" height={Math.max(h, 3)} rx="4" fill="rgb(255 255 255 / 0.85)" />
      ))}
      <rect x={20 + days.length * 22} y="70" width="14" height="78" rx="4" fill="none" stroke="#ffe08a" strokeWidth="2.5" strokeDasharray="5 4" />
      <text x={27 + days.length * 22} y="58" textAnchor="middle" fontSize="26" fontWeight="700" fill="#ffe08a">?</text>
    </>,
  );
}

/** A cut diamond: its crown and pavilion facets, with a price tag line. */
function GemArt() {
  return svg(
    <>
      <path d="M118 52 L202 52 L230 82 L160 150 L90 82 Z" fill="rgb(255 255 255 / 0.25)" stroke="#fff" strokeWidth="3" strokeLinejoin="round" />
      <path d="M90 82 L230 82 M118 52 L138 82 L160 150 L182 82 L202 52 M138 82 L160 52 L182 82" fill="none" stroke="rgb(255 255 255 / 0.8)" strokeWidth="2" strokeLinejoin="round" />
      <path d="M236 40 l12 -12 M246 52 l16 0 M236 64 l12 12" stroke="#ffe08a" strokeWidth="3" strokeLinecap="round" />
    </>,
  );
}

/** A screen with a play button, and a row of "more like this" picks under it. */
function WatchArt() {
  return svg(
    <>
      <rect x="70" y="24" width="180" height="96" rx="10" fill="rgb(255 255 255 / 0.2)" stroke="#fff" strokeWidth="3" />
      <path d="M150 52 L178 72 L150 92 Z" fill="#fff" />
      {[0, 1, 2, 3].map((i) => (
        <rect key={i} x={70 + i * 47} y="134" width="39" height="26" rx="5" fill={i === 0 ? "#ffe08a" : "rgb(255 255 255 / 0.55)"} />
      ))}
    </>,
  );
}

/** Writing one character at a time: a line of text, the next character still being picked (a blinking-style block). */
function WriteArt() {
  const words = [62, 34, 80, 46, 28, 70];
  let x = 34;
  return svg(
    <>
      {words.map((w, i) => {
        const r = <rect key={i} x={x} y={i < 3 ? 62 : 102} width={w} height="14" rx="7" fill="rgb(255 255 255 / 0.85)" />;
        x = i === 2 ? 34 : x + w + 12;
        return r;
      })}
      <rect x={34 + 46 + 12 + 28 + 12 + 70 + 12} y="96" width="14" height="26" rx="3" fill="#ffe08a" />
    </>,
  );
}

/** A podium: three steps, with a figure of a different build on each (tall, small, broad). */
function PodiumArt() {
  return svg(
    <>
      <rect x="100" y="104" width="60" height="56" fill="rgb(255 255 255 / 0.9)" />
      <rect x="40" y="124" width="60" height="36" fill="rgb(255 255 255 / 0.6)" />
      <rect x="160" y="136" width="60" height="24" fill="rgb(255 255 255 / 0.45)" />
      <rect x="122" y="40" width="16" height="58" rx="8" fill="#ffe08a" />
      <circle cx="130" cy="30" r="9" fill="#ffe08a" />
      <rect x="64" y="94" width="12" height="26" rx="6" fill="#fff" />
      <circle cx="70" cy="86" r="7" fill="#fff" />
      <rect x="176" y="98" width="28" height="34" rx="10" fill="#fff" />
      <circle cx="190" cy="88" r="9" fill="#fff" />
    </>,
  );
}

/** A rock streaking in, with its trail, over a field of small dots: one of them ringed as odd. */
function RockArt() {
  const dots = [[40, 140], [70, 150], [96, 136], [130, 152], [160, 140], [196, 150], [226, 138], [256, 148], [286, 136], [60, 120], [180, 124], [240, 160]];
  return svg(
    <>
      {dots.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="3.5" fill="rgb(255 255 255 / 0.6)" />
      ))}
      <circle cx="70" cy="150" r="10" fill="none" stroke="#ffe08a" strokeWidth="2.5" />
      <path d="M60 30 L190 92" stroke="rgb(255 255 255 / 0.5)" strokeWidth="6" strokeLinecap="round" />
      <circle cx="200" cy="96" r="13" fill="#fff" />
    </>,
  );
}

/** A sound wave in three stretches, one per era: tall and even, sharp, then soft. */
function ErasArt() {
  const bars = [60, 72, 64, 78, 66, 74, 40, 96, 30, 104, 36, 90, 26, 34, 22, 38, 28, 30];
  const colours = ["rgb(255 255 255 / 0.9)", "#ffe08a", "#cfe3ff"];
  return svg(
    <>
      {bars.map((h, i) => (
        <rect key={i} x={26 + i * 15.5} y={90 - h / 2} width="9" height={h} rx="4.5" fill={colours[Math.floor(i / 6)]} />
      ))}
    </>,
  );
}

/** Land seen from above in tiles: fields, forest, a river crossing them, and one tile ringed as being guessed. */
function SatelliteArt() {
  const tiles = ["#d9c27a", "#3f7a4a", "#8fb36a", "#d9c27a", "#3f7a4a", "#b9b9b9", "#8fb36a", "#3f7a4a", "#d9c27a", "#b9b9b9"];
  return svg(
    <>
      {tiles.map((c, i) => (
        <rect key={i} x={40 + (i % 5) * 50} y={40 + Math.floor(i / 5) * 50} width="46" height="46" rx="4" fill={c} opacity="0.9" />
      ))}
      <path d="M40 120 C 110 70, 180 150, 290 60" stroke="#6fb0e8" strokeWidth="7" fill="none" strokeLinecap="round" />
      <rect x="187" y="37" width="52" height="52" rx="6" fill="none" stroke="#fff" strokeWidth="3" />
    </>,
  );
}
