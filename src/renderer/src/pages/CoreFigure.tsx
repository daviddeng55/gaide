// Home's figure: the plan as a small neural network inside a spinning orb. Each step is a neuron; the steps go in
// order through the layers, input to output, so progress moves through the network the way a signal does. Finished
// steps are coral (--warm), the step you're on is the accent (blue) with a "You are here" tag, and steps still to come
// are violet (--holo). Signals run along the connections. Around it, the orb: a latitude and longitude frame, broken
// rings, dots, and three rings turning on their own axes with particles riding them, on a projector base. One canvas, redrawn 30 times a second while the window is in front.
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
  const shell = Array.from({ length: 9 }, () => ({
    tilt: [r() * Math.PI, r() * Math.PI, 0] as V3,
    seed: r(),
  }));
  const dots = Array.from({ length: 360 }, () => {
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
  // Particles that ride the turning rings: which ring, where on it, how fast.
  const riders = Array.from({ length: 18 }, (_, i) => ({ ring: i % 3, at: r(), v: 0.6 + r() * 0.8 }));
  return { shell, dots, specks, riders };
}

/** How many neurons each layer has: 3 to 5 layers, fuller in the middle (like a network's hidden layers). */
export function layerSizes(n: number): number[] {
  if (n <= 0) return [];
  const L = Math.max(Math.min(n, 3), Math.min(5, Math.round(Math.sqrt(n))));
  const w = Array.from({ length: L }, (_, l) => 1 + 0.6 * Math.sin((Math.PI * (l + 0.5)) / L));
  const sum = w.reduce((a, b) => a + b, 0);
  const sizes = w.map((x) => Math.max(1, Math.floor((x / sum) * n)));
  // What rounding left over goes to the middle layers first.
  const order = sizes.map((_, l) => l).sort((a, b) => Math.abs(a - (L - 1) / 2) - Math.abs(b - (L - 1) / 2));
  for (let k = 0; sizes.reduce((a, b) => a + b, 0) < n; k++) sizes[order[k % L]]++;
  for (let k = 0; sizes.reduce((a, b) => a + b, 0) > n; k++) if (sizes[order[L - 1 - (k % L)]] > 1) sizes[order[L - 1 - (k % L)]]--;
  return sizes;
}

/**
 * Where each neuron sits: layers in columns from left (input) to right (output), as in the usual drawing of a
 * network, inside the orb. Neighbours sit a little in front and behind, so the network has depth as it turns.
 */
function layout(n: number): { p: V3; layer: number }[] {
  const sizes = layerSizes(n);
  const L = sizes.length;
  const most = Math.max(1, ...sizes);
  const gap = Math.min(0.26, 1.3 / most);
  const out: { p: V3; layer: number }[] = [];
  sizes.forEach((m, l) => {
    const x = L === 1 ? 0 : -0.68 + (1.36 * l) / (L - 1);
    for (let j = 0; j < m; j++) out.push({ p: [x, (j - (m - 1) / 2) * gap, (j % 2 ? 0.12 : -0.12) * (l % 2 ? -1 : 1)], layer: l });
  });
  return out;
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
    const CORAL = hex(css.getPropertyValue("--coral"), [255, 107, 74]);
    // The highlights: the page's ink colour (white on the old dark page; ink on the white one).
    const WHITE = hex(css.getPropertyValue("--ink"), [29, 29, 31]);
    const scene = makeScene();
    const nodes = layout(segs.length);
    const total = segs.length;
    const done = segs.filter((s) => s === "done" || s === "skipped").length;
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
      // The network sways (side on, it always reads as layers); the shell around it turns all the way.
      const sway = Math.sin(t * 0.00016) * 0.8;
      const P = (p: V3, turn = yaw) => {
        const q = rot(p, -0.3, turn, 0);
        const k = F / (F + q[2]);
        return [cx + q[0] * S * k, cy + q[1] * S * k, q[2], k] as const;
      };
      // Near the viewer is bright, the back of the shell is dim.
      const depth = (z: number) => 0.22 + 0.78 * (1 - (z + 1) / 2);
      g.lineCap = "round";

      // The projector base: three rings, one turning slowly.
      const py = cy + S * 1.22;
      const prx = S * 0.6;
      const pry = S * 0.13;
      for (let i = 0; i < 3; i++) {
        g.strokeStyle = rgba(i === 0 ? HOLO : i === 1 ? NOW : CORAL, 0.6 - i * 0.15);
        g.lineWidth = i === 0 ? 1.2 : 1;
        g.setLineDash(i === 1 ? [10, 6] : []);
        g.lineDashOffset = -t * 0.02;
        g.beginPath();
        g.ellipse(cx, py, prx * (1 - i * 0.22), pry * (1 - i * 0.22), 0, 0, TAU);
        g.stroke();
      }
      g.setLineDash([]);

      // A ring, shaded by depth, with optional gaps so it looks broken up.
      const ring = (pts: V3[], c: RGB, w: number, a: number, gaps: number, seed: number) => {
        let prev: ReturnType<typeof P> | null = null;
        for (let i = 0; i < pts.length; i++) {
          const q = P(pts[i]);
          const on = !gaps || Math.sin((i / pts.length + seed) * 38 + seed * 9) > -1 + gaps * 1.2;
          if (prev && on) {
            g.strokeStyle = rgba(c, a * depth((q[2] + prev[2]) / 2));
            g.lineWidth = w;
            g.beginPath();
            g.moveTo(prev[0], prev[1]);
            g.lineTo(q[0], q[1]);
            g.stroke();
          }
          prev = q;
        }
      };

      // A soft violet light behind the orb.
      const halo = g.createRadialGradient(cx, cy, S * 0.2, cx, cy, S * 1.25);
      halo.addColorStop(0, rgba(HOLO, 0.1));
      halo.addColorStop(0.7, rgba(NOW, 0.03));
      halo.addColorStop(1, rgba(HOLO, 0));
      g.fillStyle = halo;
      g.beginPath();
      g.arc(cx, cy, S * 1.25, 0, TAU);
      g.fill();

      // The orb's frame: lines of latitude and longitude, turning with the shell.
      for (let k = 1; k < 6; k++) {
        const lat = -Math.PI / 2 + (k * Math.PI) / 6;
        const rr = Math.cos(lat);
        const yy = Math.sin(lat);
        const pts: V3[] = Array.from({ length: 73 }, (_, i) => [Math.cos((i / 72) * TAU) * rr, yy, Math.sin((i / 72) * TAU) * rr]);
        ring(pts, HOLO, 0.6, 0.16, 0, 0);
      }
      for (let k = 0; k < 6; k++) ring(circle(1, [Math.PI / 2, (k * Math.PI) / 6, 0], 72), HOLO, 0.6, 0.12, 0, 0);

      // The broken shell rings and the dots on the shell.
      for (const s of scene.shell) ring(circle(1.04, s.tilt), HOLO, 0.7, 0.22, 0.4, s.seed);
      for (const d of scene.dots) {
        const q = P(d.p);
        const k = depth(q[2]) * (0.55 + 0.45 * Math.sin(t * 0.003 + d.tw));
        g.fillStyle = rgba(d.tw > 5 ? CORAL : HOLO, k * 0.45);
        g.fillRect(q[0], q[1], d.size * q[3], d.size * q[3]);
      }

      // Three rings that turn on their own axes, each with particles riding it.
      const gyros: [V3[], RGB][] = [
        [circle(1.14, [1.2, t * 0.0004, 0]), NOW],
        [circle(1.1, [0.35, 1.0, -t * 0.0005]), HOLO],
        [circle(1.18, [-0.9, -t * 0.0003, 0.6]), CORAL],
      ];
      for (const [pts, c] of gyros) ring(pts, c, 1, 0.35, 0.1, 0.4);
      for (const rd of scene.riders) {
        const [pts, c] = gyros[rd.ring];
        const q = P(pts[Math.floor(((rd.at + t * 0.00004 * rd.v) % 1) * (pts.length - 1))]);
        const d = depth(q[2]);
        g.fillStyle = rgba(c, 0.9 * d);
        g.beginPath();
        g.arc(q[0], q[1], 2 * q[3], 0, TAU);
        g.fill();
        g.fillStyle = rgba(c, 0.15 * d);
        g.beginPath();
        g.arc(q[0], q[1], 5 * q[3], 0, TAU);
        g.fill();
      }

      // The network: every neuron joined to every neuron of the next layer.
      const at = nodes.map((nd) => P(nd.p, sway));
      const lit = (i: number) => segs[i] !== "todo";
      for (let i = 0; i < nodes.length; i++)
        for (let j = 0; j < nodes.length; j++) {
          if (nodes[j].layer !== nodes[i].layer + 1) continue;
          const a = at[i];
          const b = at[j];
          const d = depth((a[2] + b[2]) / 2);
          const toNow = segs[j] === "now" && lit(i);
          g.strokeStyle = toNow ? rgba(NOW, 0.6 * d) : lit(i) && lit(j) ? rgba(WARM, 0.55 * d) : lit(i) ? rgba(WARM, 0.25 * d) : rgba(HOLO, 0.35 * d);
          g.lineWidth = toNow || (lit(i) && lit(j)) ? 1 : 0.7;
          g.beginPath();
          g.moveTo(a[0], a[1]);
          g.lineTo(b[0], b[1]);
          g.stroke();
          // Signals on some connections: ink from a finished neuron, faint grey from one still to come.
          if (moving && (i * 7 + j * 3) % 3 === 0) {
            const f = (t * 0.00035 + ((i * 13 + j * 29) % 17) / 17) % 1;
            g.fillStyle = toNow ? rgba(NOW, 0.95 * d) : lit(i) ? rgba(WARM, 0.85 * d) : rgba(NOW, 0.55 * d);
            g.beginPath();
            g.arc(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, 1.5 * a[3], 0, TAU);
            g.fill();
          }
        }

      // The neurons, back to front.
      let here: ReturnType<typeof P> | null = null;
      const R = (total > 24 ? 3.8 : 5) * (S / 220);
      [...at.keys()].sort((a, b) => at[b][2] - at[a][2]).forEach((i) => {
        const [x, y, z, k] = at[i];
        const seg = segs[i];
        const d = depth(z);
        const r = R * k * 1.6;
        if (seg === "now") {
          const pulse = moving ? 0.5 + 0.5 * Math.sin(t * 0.005) : 1;
          g.fillStyle = rgba(NOW, 1);
          g.beginPath();
          g.arc(x, y, r * 1.3, 0, TAU);
          g.fill();
          g.strokeStyle = rgba(NOW, 0.45 * pulse);
          g.lineWidth = 1;
          g.beginPath();
          g.arc(x, y, r * (2.2 + 0.4 * pulse), 0, TAU);
          g.stroke();
          here = at[i];
        } else if (seg === "todo") {
          g.fillStyle = "#ffffff";
          g.strokeStyle = rgba(HOLO, 0.95 * d);
          g.lineWidth = 1.3;
          g.beginPath();
          g.arc(x, y, r, 0, TAU);
          g.fill();
          g.stroke();
        } else {
          g.fillStyle = rgba(WARM, 0.18 * d);
          g.beginPath();
          g.arc(x, y, r * 2, 0, TAU);
          g.fill();
          g.fillStyle = rgba(WARM, (seg === "skipped" ? 0.4 : 0.95) * d);
          g.beginPath();
          g.arc(x, y, r, 0, TAU);
          g.fill();
        }
      });

      // How far: under the orb.
      g.font = '600 11px ui-monospace, "SF Mono", Menlo, monospace';
      g.textAlign = "center";
      g.fillStyle = rgba(WHITE, 0.55);
      g.fillText(`${done}/${total}`, cx, cy + S * 1.0);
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
        g.fillStyle = "#ffffff";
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
