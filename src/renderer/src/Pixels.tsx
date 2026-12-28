// The Terminal look's pictures: a course's picture (an SVG over a gradient) drawn again as big pixels, in its own
// colours, with an ordered dither where the gradient changes. Drawn once, when the picture first shows.
import { useEffect, useRef, type ReactNode } from "react";

const ART_COLS = 64;
const LEVELS = 6; // steps of each colour, as an old screen had
// The classic 4 by 4 pattern: which pixels go up a step first.
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** The CSS gradient behind the picture ("linear-gradient(140deg, rgb(…), rgb(…) 55%, rgb(…))"), as a canvas fill. */
function gradientOf(css: string, ctx: CanvasRenderingContext2D, w: number, h: number): CanvasGradient | null {
  const deg = /([\d.]+)deg/.exec(css);
  const stops = [...css.matchAll(/(rgba?\([^)]*\))\s*([\d.]+%)?/g)];
  if (!deg || stops.length < 2) return null;
  const a = (Number(deg[1]) * Math.PI) / 180;
  const half = (Math.abs(w * Math.sin(a)) + Math.abs(h * Math.cos(a))) / 2;
  const [dx, dy] = [Math.sin(a) * half, -Math.cos(a) * half];
  const g = ctx.createLinearGradient(w / 2 - dx, h / 2 - dy, w / 2 + dx, h / 2 + dy);
  stops.forEach((s, i) => g.addColorStop(s[2] ? parseFloat(s[2]) / 100 : i / (stops.length - 1), s[1]!));
  return g;
}

export function Pixels({ children }: { children: ReactNode }) {
  const from = useRef<HTMLSpanElement>(null);
  const to = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const svg = from.current?.querySelector("svg");
    const canvas = to.current;
    const box = canvas?.parentElement;
    const ctx = canvas?.getContext("2d", { willReadFrequently: true });
    if (!svg || !canvas || !box || !ctx) return;
    // On a project's banner the picture is the right part only (index.css, .now-banner > svg); the words are on the left.
    const share = box.classList.contains("now-banner") ? 0.46 : 1;
    const COLS = Math.round(ART_COLS / share);
    const rows = Math.max(1, Math.round((COLS * box.clientHeight) / Math.max(1, box.clientWidth)));
    canvas.width = COLS;
    canvas.height = rows;
    const copy = svg.cloneNode(true) as SVGSVGElement;
    copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    copy.setAttribute("width", String(ART_COLS * 4));
    copy.setAttribute("height", String(rows * 4));
    let gone = false;
    const img = new Image();
    img.onload = () => {
      if (gone) return;
      const fill = gradientOf(getComputedStyle(box).backgroundImage, ctx, COLS, rows);
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fillRect(0, 0, COLS, rows);
      }
      ctx.drawImage(img, COLS - ART_COLS, 0, ART_COLS, rows);
      const data = ctx.getImageData(0, 0, COLS, rows);
      const p = data.data;
      for (let i = 0; i < p.length; i += 4) {
        const n = i / 4;
        const dither = (BAYER[(Math.floor(n / COLS) % 4) * 4 + ((n % COLS) % 4)]! + 0.5) / 16 - 0.5;
        for (let c = 0; c < 3; c++) p[i + c] = (Math.round((p[i + c]! / 255) * LEVELS + dither * 0.7) / LEVELS) * 255;
      }
      ctx.putImageData(data, 0, 0);
    };
    img.src = `data:image/svg+xml;utf8,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`;
    return () => void (gone = true);
  }, []);
  return (
    <>
      <span ref={from} hidden>
        {children}
      </span>
      <canvas ref={to} className="pixels" aria-hidden />
    </>
  );
}
