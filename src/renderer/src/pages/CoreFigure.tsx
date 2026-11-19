// Home's hologram: the plan as a core in a shell of rings. Each step is a spoke from the core out to a small flat tile
// on the shell. Finished steps are warm (--warm), the step you're on is the accent with a "You are here" tag, and steps
// still to come are the hologram colour (--holo). The warm core grows as you finish steps. It stands on a projector
// with a beam, a band of light that sweeps up, rising specks and scan lines. One canvas, redrawn 30 times a second.
import { useEffect, useRef } from "react";

export type CoreSeg = "done" | "skipped" | "now" | "todo";

type RGB = [number, number, number];
type V3 = [number, number, number];

const TAU = Math.PI * 2;
const FRAME_MS = 1000 / 30;
const STILL_T = 5000; // the frame drawn when motion is off

const hex = (h: string, fallback: RGB): RGB => {
  const m = /^#([0-9a-f]{6})$/i.exec(h.trim());
  if (!m) return fallback;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const rgba = (c: RGB, a: number) =>
  `rgba(${c[0]},${c[1]},${c[2]},${Math.max(0, Math.min(1, a))})`;

function makeRandom(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

function rot([x, y, z]: V3, ax: number, ay: number, az: number): V3 {
  let t = y * Math.cos(ax) - z * Math.sin(ax);
  z = y * Math.sin(ax) + z * Math.cos(ax);
  y = t;
  t = x * Math.cos(ay) + z * Math.sin(ay);
  z = -x * Math.sin(ay) + z * Math.cos(ay);
  x = t;
  t = x * Math.cos(az) - y * Math.sin(az);
  y = x * Math.sin(az) + y * Math.cos(az);
  x = t;
  return [x, y, z];
}

/** A ring of radius R, turned by `tilt`. */
const circle = (R: number, tilt: V3, N = 96): V3[] =>
  Array.from({ length: N + 1 }, (_, i) => {
    const th = (i / N) * TAU;
    return rot([Math.cos(th) * R, 0, Math.sin(th) * R], tilt[0], tilt[1], tilt[2]);
  });

/** The fixed parts of the drawing: the broken shell rings, the dots on the shell, the specks in the beam. */
function makeScene() {
  const r = makeRandom(41);
  const shell = Array.from({ length: 11 }, () => ({
    tilt: [r() * Math.PI, r() * Math.PI, 0] as V3,
    seed: r(),
  }));
  const dots = Array.from({ length: 300 }, () => {
    const u = r() * 2 - 1;
    const th = r() * TAU;
    const s = Math.sqrt(1 - u * u);
    const k = 0.95 + r() * 0.1;
    return {
      p: [s * Math.cos(th) * k, u * k, s * Math.sin(th) * k] as V3,
      size: r() * 1.4 + 0.5,
      tw: r() * 6,
    };
  });
  const specks = Array.from({ length: 26 }, () => ({
    x: r() * 2 - 1,
    v: 0.3 + r() * 0.7,
    o: r(),
  }));
  return { shell, dots, specks };
}

/** Where spoke i of n points: spread evenly over the sphere (a golden-angle spiral), first step at the top. */
function spokeDir(i: number, n: number): V3 {
  const u = n === 1 ? 0 : 0.82 - (i / (n - 1)) * 1.64;
  const th = i * 2.39996;
  const s = Math.sqrt(1 - u * u);
  return [s * Math.cos(th), u, s * Math.sin(th)];
}

export function CoreFigure({
  segs,
  label,
}: {
  segs: CoreSeg[];
  label: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const key = segs.join(",");

  useEffect(() => {
    const cv = ref.current;
    const ctx = cv?.getContext("2d");
    if (!cv || !ctx) return;
    const css = getComputedStyle(cv);
    const HOLO = hex(css.getPropertyValue("--holo"), [127, 168, 255]);
    const WARM = hex(css.getPropertyValue("--warm"), [255, 158, 94]);
    const NOW = hex(css.getPropertyValue("--accent"), [197, 242, 54]);
    // The highlights: the page's ink colour (white on the old dark page; ink on the white one).
    const WHITE = hex(css.getPropertyValue("--ink"), [29, 29, 31]);
    const scene = makeScene();
    const total = segs.length;
    const done = segs.filter((s) => s === "done" || s === "skipped").length;
    const frac = total ? done / total : 0;
    // Still while the window isn't in front (the learner is in VS Code): moving there cost about 1% CPU and 1% GPU.
    const motion = () =>
      !document.hidden &&
      document.hasFocus() &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches;

    let W = 0;
    let H = 0;
    let dpr = 1;
    const size = () => {
      dpr = Math.min(devicePixelRatio || 1, 2);
      W = cv.clientWidth;
      H = cv.clientHeight;
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
    };

    function draw(t: number, moving: boolean) {
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx!.clearRect(0, 0, W, H);
      const g = ctx!;
      const S = Math.min(W * 0.42, H * 0.34);
      const cx = W / 2;
      const cy = H * 0.42;
      const F = 3.4;
      const yaw = t * 0.00013;
      const P = (p: V3) => {
        const q = rot(p, -0.38, yaw, 0);
        const k = F / (F + q[2]);
        return [cx + q[0] * S * k, cy + q[1] * S * k, q[2], k] as const;
      };
      // Near the viewer is bright, the back of the shell is dim.
      const depth = (z: number) => 0.22 + 0.78 * (1 - (z + 1) / 2);
      g.globalCompositeOperation = "lighter";
      g.lineCap = "round";

      // The projector and its beam.
      const py = cy + S * 1.32;
      const prx = S * 0.6;
      const pry = S * 0.13;
      const beam = g.createLinearGradient(0, py, 0, cy - S);
      beam.addColorStop(0, rgba(HOLO, 0.26));
      beam.addColorStop(0.6, rgba(HOLO, 0.05));
      beam.addColorStop(1, rgba(HOLO, 0));
      g.fillStyle = beam;
      g.beginPath();
      g.moveTo(cx - prx * 0.8, py);
      g.lineTo(cx - S * 1.05, cy - S * 0.6);
      g.lineTo(cx + S * 1.05, cy - S * 0.6);
      g.lineTo(cx + prx * 0.8, py);
      g.closePath();
      g.fill();
      if (moving) {
        const sy = py - ((t * 0.00018) % 1) * (py - (cy - S));
        const band = g.createLinearGradient(0, sy - 18, 0, sy + 18);
        band.addColorStop(0, rgba(HOLO, 0));
        band.addColorStop(0.5, rgba(HOLO, 0.12));
        band.addColorStop(1, rgba(HOLO, 0));
        g.fillStyle = band;
        g.fillRect(cx - S * 1.1, sy - 18, S * 2.2, 36);
      }
      for (let i = 0; i < 3; i++) {
        g.strokeStyle = rgba(i === 0 ? WHITE : HOLO, 0.7 - i * 0.2);
        g.lineWidth = i === 0 ? 1.5 : 1;
        g.setLineDash(i === 1 ? [10, 6] : []);
        g.lineDashOffset = -t * 0.02;
        g.beginPath();
        g.ellipse(cx, py, prx * (1 - i * 0.22), pry * (1 - i * 0.22), 0, 0, TAU);
        g.stroke();
      }
      g.setLineDash([]);
      const pad = g.createRadialGradient(cx, py, 0, cx, py, prx);
      pad.addColorStop(0, rgba(HOLO, 0.32));
      pad.addColorStop(1, rgba(HOLO, 0));
      g.fillStyle = pad;
      g.beginPath();
      g.ellipse(cx, py, prx, pry, 0, 0, TAU);
      g.fill();
      for (const m of scene.specks) {
        const f = (m.o + t * 0.00006 * m.v) % 1;
        const y = py - f * (py - cy + S * 0.5);
        const x = cx + m.x * prx * (0.8 + f * 0.6);
        g.fillStyle = rgba(HOLO, (1 - f) * 0.8);
        g.fillRect(x, y, 1.5, 1.5);
      }

      // A ring, shaded by depth, with optional gaps so it looks broken up.
      const ring = (pts: V3[], c: RGB, w: number, a: number, gaps: number, seed: number) => {
        let prev: ReturnType<typeof P> | null = null;
        for (let i = 0; i < pts.length; i++) {
          const q = P(pts[i]);
          const on =
            !gaps ||
            Math.sin((i / pts.length + seed) * 38 + seed * 9) > -1 + gaps * 1.2;
          if (prev && on) {
            const d = depth((q[2] + prev[2]) / 2);
            g.strokeStyle = rgba(c, a * d * 0.18);
            g.lineWidth = w * 4;
            g.beginPath();
            g.moveTo(prev[0], prev[1]);
            g.lineTo(q[0], q[1]);
            g.stroke();
            g.strokeStyle = rgba(c, a * d);
            g.lineWidth = w;
            g.beginPath();
            g.moveTo(prev[0], prev[1]);
            g.lineTo(q[0], q[1]);
            g.stroke();
          }
          prev = q;
        }
      };

      // The shell and its dots.
      for (const s of scene.shell) ring(circle(1, s.tilt), HOLO, 0.7, 0.32, 0.4, s.seed);
      for (const d of scene.dots) {
        const q = P(d.p);
        const k = depth(q[2]) * (0.55 + 0.45 * Math.sin(t * 0.003 + d.tw));
        g.fillStyle = rgba(k > 0.8 ? WHITE : HOLO, k * 0.75);
        g.fillRect(q[0], q[1], d.size * q[3], d.size * q[3]);
      }
      // Two gyro rings that turn on their own axes.
      ring(circle(0.78, [1.2, t * 0.0004, 0]), HOLO, 1.6, 0.7, 0.12, 0.4);
      ring(circle(0.62, [0.3, 1.0, -t * 0.0005]), HOLO, 1.2, 0.6, 0.12, 0.7);

      // One spoke per step, ending in a flat tile on the shell.
      const tileSize = total > 24 ? 6 : 8;
      let here: ReturnType<typeof P> | null = null;
      segs.forEach((seg, i) => {
        const dir = spokeDir(i, total);
        const a = P([dir[0] * 0.16, dir[1] * 0.16, dir[2] * 0.16]);
        const b = P([dir[0] * 0.94, dir[1] * 0.94, dir[2] * 0.94]);
        const lit = seg !== "todo";
        const c = seg === "now" ? NOW : lit ? WARM : HOLO;
        const fade = seg === "skipped" ? 0.5 : 1;
        const line = g.createLinearGradient(a[0], a[1], b[0], b[1]);
        line.addColorStop(0, rgba(c, (lit ? 0.8 : 0.15) * fade));
        line.addColorStop(1, rgba(c, (lit ? 0.5 : 0.35) * fade));
        g.strokeStyle = line;
        g.lineWidth = lit ? 1.4 : 0.8;
        g.beginPath();
        g.moveTo(a[0], a[1]);
        g.lineTo(b[0], b[1]);
        g.stroke();

        const d = depth(b[2]);
        const s = tileSize * b[3];
        if (seg === "now") {
          const pulse = moving ? 0.75 + 0.25 * Math.sin(t * 0.005) : 1;
          g.fillStyle = rgba(NOW, 0.9 * pulse);
          g.fillRect(b[0] - s / 2, b[1] - s / 2, s, s);
          g.strokeStyle = rgba(NOW, 0.5 * pulse);
          g.lineWidth = 1;
          g.strokeRect(b[0] - s * 1.2, b[1] - s * 1.2, s * 2.4, s * 2.4);
          here = b;
        } else if (lit) {
          g.fillStyle = rgba(WARM, 0.95 * d * fade);
          g.fillRect(b[0] - s / 2, b[1] - s / 2, s, s);
          g.fillStyle = rgba(WARM, 0.18 * d * fade);
          g.fillRect(b[0] - s, b[1] - s, s * 2, s * 2);
        } else {
          g.strokeStyle = rgba(HOLO, 0.85 * d);
          g.lineWidth = 1;
          g.strokeRect(b[0] - s / 2, b[1] - s / 2, s, s);
        }
      });

      // The warm core: it grows as you finish steps, and a ring round it shows how far you are.
      const coreR = S * (0.12 + 0.28 * frac) * (moving ? 1 + 0.03 * Math.sin(t * 0.002) : 1);
      const glow = g.createRadialGradient(cx, cy, 0, cx, cy, coreR * 1.8);
      glow.addColorStop(0, rgba(WHITE, 0.7));
      glow.addColorStop(0.3, rgba(WARM, 0.55));
      glow.addColorStop(1, rgba(WARM, 0));
      g.fillStyle = glow;
      g.beginPath();
      g.arc(cx, cy, coreR * 1.8, 0, TAU);
      g.fill();
      if (frac > 0) {
        g.strokeStyle = rgba(WARM, 0.8);
        g.lineWidth = 1.2;
        g.beginPath();
        g.arc(cx, cy, coreR, -Math.PI / 2, -Math.PI / 2 + TAU * frac);
        g.stroke();
      }

      // Scan lines over the hologram.
      g.globalCompositeOperation = "destination-out";
      g.fillStyle = "rgba(0,0,0,0.22)";
      for (let y = Math.floor(cy - S * 1.1); y < py - pry; y += 3)
        g.fillRect(cx - S * 1.2, y, S * 2.4, 1);

      g.globalCompositeOperation = "source-over";
      g.font = '600 11px ui-monospace, "SF Mono", Menlo, monospace';
      g.textAlign = "center";
      g.fillStyle = "rgba(10,8,20,0.85)";
      g.fillText(`${done}/${total}`, cx, cy + 4);
      g.textAlign = "start";

      // The hairline "You are here" tag next to the step you're on.
      const tag = here as ReturnType<typeof P> | null; // set inside forEach, which TypeScript can't see
      if (tag) {
        const [hx, hy] = tag;
        const x = hx + 14;
        const y = hy - 22;
        const txt = "YOU ARE HERE";
        g.font = '500 9.5px ui-monospace, "SF Mono", Menlo, monospace';
        const w = g.measureText(txt).width + 12;
        g.strokeStyle = rgba(NOW, 0.7);
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(hx + 6, hy - 6);
        g.lineTo(x, y + 8);
        g.stroke();
        g.fillStyle = "rgba(6,8,20,0.78)";
        g.fillRect(x, y, w, 16);
        g.strokeRect(x + 0.5, y + 0.5, w, 16);
        g.fillStyle = rgba(NOW, 1);
        g.fillText(txt, x + 6, y + 11.5);
      }
    }

    let frame = 0;
    let last = -Infinity;
    const tick = (now: number) => {
      // Still: no more frames until the window is in front again (wake).
      if (!motion()) return void (frame = 0);
      frame = requestAnimationFrame(tick);
      if (now - last < FRAME_MS) return;
      last = now;
      draw(now, true);
    };
    const wake = () => {
      if (!frame && motion()) frame = requestAnimationFrame(tick);
    };
    window.addEventListener("focus", wake);
    document.addEventListener("visibilitychange", wake);
    const redraw = () => {
      size();
      draw(motion() ? performance.now() : STILL_T, motion());
    };
    const resize = new ResizeObserver(redraw);
    resize.observe(cv);
    redraw();
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      window.removeEventListener("focus", wake);
      document.removeEventListener("visibilitychange", wake);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return <canvas ref={ref} className="core" role="img" aria-label={label} />;
}
