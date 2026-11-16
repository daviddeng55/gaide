// Something to look at while the AI works (ideas, plan): a small grid builds a picture tile by tile, then the next
// picture; below it, a short tip changes every few seconds. Plain CSS animation, no AI calls. Calm with reduced motion.
import { useEffect, useState } from "react";

/** 7×7 pictures of things people build. "#" is a tile. */
const PICTURES: string[][] = [
  // rocket
  ["...#...", "..###..", "..#.#..", "..###..", ".#####.", "##.#.##", "..#.#.."],
  // terminal prompt >_
  ["#######", "#.....#", "#.#...#", "#..#..#", "#.#.###", "#.....#", "#######"],
  // game controller
  [".......", ".#####.", "#######", "#.###.#", "##.####", "#######", ".##.##."],
  // heart (a site you love)
  [".......", ".##.##.", "#######", "#######", ".#####.", "..###..", "...#..."],
  // robot
  ["...#...", ".#####.", ".#.#.#.", ".#####.", "..#.#..", ".#####.", ".#...#."],
];

const TIPS = [
  "Small steps win. Each step ends in something you can see.",
  "Stuck? Read the error out loud. It often says what is wrong.",
  "Save your work often. Gaide makes a commit after each step.",
  "Copy less, type more. You learn more when you type it.",
  "A finished small project beats a big one that you never finish.",
  "Name things clearly. Future you will thank you.",
  "Test one change at a time. Then you know what broke.",
  "Every expert started with “Hello, world”.",
];

const CYCLE_MS = 3600;

export function WaitShow({ title, note }: { title: string; note?: string }) {
  const [n, setN] = useState(0);
  const [tip, setTip] = useState(() => Math.floor(Math.random() * TIPS.length));

  useEffect(() => {
    const a = setInterval(() => setN((x) => x + 1), CYCLE_MS);
    const b = setInterval(() => setTip((x) => (x + 1) % TIPS.length), 5200);
    return () => {
      clearInterval(a);
      clearInterval(b);
    };
  }, []);

  const pic = PICTURES[n % PICTURES.length];
  const tiles: { on: boolean; delay: number }[] = [];
  pic.forEach((row, r) =>
    [...row].forEach((ch, c) => {
      // Tiles land in a diagonal sweep, with a little jitter so it looks hand-built.
      const jitter = ((r * 7 + c) * 37) % 5;
      tiles.push({ on: ch === "#", delay: (r + c) * 90 + jitter * 30 });
    }),
  );

  return (
    <div className="mx-auto flex max-w-[360px] flex-col items-center text-center" role="status" aria-live="polite">
      <div key={n} className="wait-grid" aria-hidden style={{ animationDuration: `${CYCLE_MS}ms` }}>
        {tiles.map((t, i) => (
          <i key={i} data-on={t.on || undefined} style={{ animationDelay: `${t.delay}ms` }} />
        ))}
      </div>
      <h2 className="mt-6 text-[15px] font-semibold">{title}</h2>
      {note && <p className="mt-1.5 text-[12.5px] leading-relaxed text-label-2">{note}</p>}
      <p key={tip} className="wait-tip mt-5 min-h-[36px] text-[12.5px] leading-relaxed text-label-2">
        <span className="wait-tip-tag">Tip</span> {TIPS[tip]}
      </p>
    </div>
  );
}
