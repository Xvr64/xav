/**
 * ONE SCHOOL OF FISH (Skills) — how it swims, and nothing of how it looks. It never splits: the same
 * fish go from tool to tool, as one person does. Each keeps its own place in the school and its own
 * small wandering; all of them make way for a whale, and none swims over a word. Pure: CSS px on the
 * screen, seconds passed in; toolShoal.ts draws it and says where it is wanted.
 */
import { cellHash } from './planktonLife.ts';
import type { Box } from './openPlace.ts';

/** Where the school lives when nobody calls it: an oval of open water. */
export interface Home { x: number; y: number; rx: number; ry: number }
/** Where it is called to: the free water beside a tool's name, as thick as `deep`. `rule` is the line under that
 * name: a fish that has the name still to pass swims along it. */
export interface Call { from: number; to: number; y: number; rule: number; deep: number }
/** A piece of a whale: where it is, and how near a fish will come. */
export interface Bulk { x: number; y: number; r: number }

export interface Shoal {
  count: number;
  x: Float32Array; y: Float32Array;
  vx: Float32Array; vy: Float32Array;
  /** Where each is heading, steadier than where it is drifting (radians, clockwise from the right). */
  heading: Float32Array;
  /** How closely they are packed beside a tool: 0 at home … 1. */
  readonly packed: number;
  step(time: number, dt: number, home: Home, call: Call | null, bulks: readonly Bulk[], copy: readonly Box[], top: number): void;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const TAU = Math.PI * 2;

export function createShoal(count: number, home: Home): Shoal {
  const make = () => new Float32Array(count);
  const x = make(), y = make(), vx = make(), vy = make(), heading = make(), hx = make(), hy = make();
  const own = (i: number, salt: number) => cellHash(i, 0, salt);
  const pull = (i: number, time: number, h: Home): [number, number] => {
    const a = own(i, 1) * TAU, w = time * (0.55 + 0.9 * own(i, 11)) + a;
    const r = 0.06 + 0.86 * own(i, 12) ** 0.8 * (1 + 0.28 * Math.sin(time * (0.6 + own(i, 13)) + a * 3));
    return [h.x + Math.cos(w) * h.rx * r, h.y + Math.sin(w + 0.9 * Math.sin(a * 5 + time * 0.4)) * h.ry * r];
  };
  for (let i = 0; i < count; i++) {
    [x[i], y[i]] = pull(i, 0, home);
    const [nx, ny] = pull(i, 0.1, home);
    hx[i] = nx - x[i]; hy[i] = ny - y[i];
    heading[i] = Math.atan2(hy[i], hx[i]);
  }
  let packed = 0;
  return {
    count, x, y, vx, vy, heading,
    get packed() { return packed; },
    step(time, dt, h, call, bulks, copy, top) {
      // Called, it hurries and then holds still; at home it drifts
      const k = call ? 19 : 5, drag = Math.exp(-(call ? 8.7 : 2.6) * dt), most = call ? 9000 : 5200, still = Math.exp(-7 * dt);
      packed += ((call ? 1 : 0) - packed) * (1 - Math.exp(-3.5 * dt));
      for (let i = 0; i < count; i++) {
        let tx: number, ty: number;
        if (call) {
          // Its place along the line, and how far off the line it swims: a thin lens, fullest in the middle
          const r = 1 - (((i + 0.5 + 0.8 * (own(i, 2) - 0.5)) / count + time * 0.05) % 1);
          tx = call.from + (call.to - call.from) * r;
          ty = x[i] < call.from - 6 ? call.rule + (own(i, 3) - 0.5) * 13 : call.y + (own(i, 3) - 0.5) * call.deep * Math.sqrt(Math.sin(Math.PI * clamp(r * 0.86 + 0.07, 0, 1)));
          // Coming from another row, it goes round by the open end, not through the words
          if (Math.abs(ty - y[i]) > 46) tx = call.from + (call.to - call.from) * (0.6 + 0.4 * r);
        } else [tx, ty] = pull(i, time, h);
        let ax = (tx - x[i]) * k, ay = (ty - y[i]) * k;
        const hard = Math.hypot(ax, ay);
        if (hard > most) { ax *= most / hard; ay *= most / hard; }
        // A whale parts them in their own water. Called, they pass over it: pushed off the row, they would stand by another tool
        if (!call) for (const b of bulks) {
          const dx = x[i] - b.x, dy = y[i] - b.y, d = Math.hypot(dx, dy);
          if (d < b.r) { const push = ((1 - d / b.r) * 5200) / (d + 1); ax += dx * push; ay += dy * push; }
        }
        for (const c of copy) {
          const dy = y[i] - clamp(y[i], c.top, c.top + c.height);
          if (dy > 9 || dy < -9) continue;
          const d = Math.hypot(x[i] - clamp(x[i], c.left, c.left + c.width), dy);
          if (d < 9) ay += (y[i] > c.top + c.height / 2 ? 1 : -1) * (9 - d) * 12;
        }
        vx[i] = (vx[i] + ax * dt) * drag;
        vy[i] = (vy[i] + ay * dt) * drag;
        const v = Math.hypot(vx[i], vy[i]);
        if (v > top) { vx[i] *= top / v; vy[i] *= top / v; }
        x[i] += vx[i] * dt;
        y[i] += vy[i] * dt;
        // Beside a tool they face it, and hold their place against the current
        const facing = vx[i] - (call ? 130 : 0);
        hx[i] = facing + (hx[i] - facing) * still;
        hy[i] = vy[i] + (hy[i] - vy[i]) * still;
        heading[i] = Math.atan2(hy[i], hx[i]);
      }
    }
  };
}
