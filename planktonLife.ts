/** The lives themselves: where they are, what wakes them, how they flash and go out (plankton.ts puts them on the page). */

/** The lattice (CSS px), and the share of its cells that hold a plankter. */
export const CELL_W = 9;
export const CELL_H = 12;
export const SHARE = 0.42;
export const CAPACITY = 900;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** One cell's own number in [0, 1), the same on every visit; `salt` gives it several. */
export function cellHash(col: number, row: number, salt = 0): number {
  let h = Math.imul(col ^ 0x27d4eb2d, 0x165667b1) ^ Math.imul(row + 0x9e3779b9, 0x85ebca6b) ^ Math.imul(salt + 1, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** How brightly the plankton can answer at the page's abyss (0 light water, 1 the dark). */
export const planktonStrength = (abyss: number) => smooth(0.56, 0.86, abyss);

/** A flash: up in a twelfth of a second, then out, slowly at the end. `tau` is the plankter's own. */
export function glowAt(age: number, tau: number): number {
  if (age <= 0) return 0;
  return smooth(0, 0.085, age) * Math.exp(-Math.max(0, age - 0.085) / tau);
}

/** How strongly water moving at `speed` (CSS px/s) wakes what it touches: nothing at a drift, all of it at a stroke. */
export const stirOf = (speed: number) => (Number.isFinite(speed) ? smooth(14, 420, speed) ** 0.7 : 0);

/** The lit plankters: a fixed pool, the oldest light giving way when it is full. */
export function createPlankton(capacity = CAPACITY, random: () => number = Math.random) {
  const col = new Int32Array(capacity), row = new Int32Array(capacity);
  const born = new Float64Array(capacity), tau = new Float32Array(capacity), power = new Float32Array(capacity);
  const pushX = new Float32Array(capacity), pushY = new Float32Array(capacity), open = new Float32Array(capacity);
  const slots = new Map<string, number>();
  let count = 0, turn = 0;

  const drop = (i: number) => {
    slots.delete(`${col[i]},${row[i]}`);
    const last = --count;
    if (i === last) return;
    for (const a of [col, row, born, tau, power, pushX, pushY, open]) a[i] = a[last];
    slots.set(`${col[i]},${row[i]}`, i);
  };
  const wake = (c: number, r: number, now: number, amount: number, vx: number, vy: number, linger: number) => {
    const key = `${c},${r}`;
    let i = slots.get(key);
    if (i !== undefined) {
      // Still bright: it cannot flash again until it has mostly gone out
      if (power[i] * glowAt(now - born[i], tau[i]) > 0.34 * amount) return;
    } else {
      if (count >= capacity) {
        let oldest = 0;
        for (let k = 1; k < count; k++) if (born[k] < born[oldest]) oldest = k;
        drop(oldest);
      }
      i = count++;
      col[i] = c; row[i] = r;
      slots.set(key, i);
    }
    born[i] = now;
    power[i] = amount * (0.55 + 0.45 * cellHash(c, r, 2));
    // Most go out within a second; a few linger, and those draw the trail
    tau[i] = linger * (0.32 + 1.5 * cellHash(c, r, 3) ** 2.4);
    const v = Math.hypot(vx, vy), carry = v > 0 ? Math.min(15, v * 0.035) / v : 0;
    pushX[i] = vx * carry; pushY[i] = vy * carry;
    open[i] = -1;
  };

  return {
    get count() { return count; },
    /**
     * Water moving through a disc at (x, y) of the page for `dt` seconds. `inner` leaves its middle
     * dark (0: a full disc), for a body whose own drawing fills it; `linger` makes the lights last longer.
     */
    stir(x: number, y: number, radius: number, vx: number, vy: number, now: number, dt: number, gain = 1, inner = 0, linger = 1) {
      const s = stirOf(Math.hypot(vx, vy)) * Math.min(1, gain);
      if (s < 0.03 || !(radius > 0) || !Number.isFinite(x + y)) return;
      // Only the few that may light this instant are drawn by lot, never every cell of the disc: a
      // whale's flank covers thousands of cells and wakes a handful of them a frame
      const cells = (Math.PI * radius * radius * (1 - inner * inner)) / (CELL_W * CELL_H);
      const due = cells * (1 - Math.exp(-s * Math.max(1, gain) * 16 * dt));
      for (let left = Math.floor(due + random()); left > 0; left--) {
        const d = Math.sqrt(inner * inner + (1 - inner * inner) * random()), a = 2 * Math.PI * random();
        const near = inner > 0 ? 1 - smooth(inner, 1, d) : 1 - d * d;
        if (random() >= near) continue;
        const c = Math.floor((x + Math.cos(a) * d * radius) / CELL_W), r = Math.floor((y + Math.sin(a) * d * radius) / CELL_H);
        if (cellHash(c, r) < SHARE) wake(c, r, now, 0.35 + 0.65 * s * near, vx, vy, linger);
      }
    },
    /** One plankter lights by itself. */
    spark(x: number, y: number, now: number, amount: number) {
      const c = Math.floor(x / CELL_W), r = Math.floor(y / CELL_H);
      if (cellHash(c, r) < SHARE) wake(c, r, now, amount, 0, 0, 1);
    },
    /** Every light still burning, at its place on the page; those gone out are let go. */
    each(now: number, clear: (x: number, y: number) => number, draw: (x: number, y: number, light: number, kind: number, age: number) => void) {
      turn++;
      for (let i = count - 1; i >= 0; i--) {
        const age = now - born[i];
        const light = power[i] * glowAt(age, tau[i]);
        if (age > 0.1 && light < 0.02) { drop(i); continue; }
        // Carried off at once, then slowing: water has no memory of a push beyond a second
        const carried = 1 - Math.exp(-age / 0.55);
        const x = (col[i] + 0.5) * CELL_W + pushX[i] * carried, y = (row[i] + 0.5) * CELL_H + pushY[i] * carried;
        // Pinned copy holds still while the water runs past it: each light looks again every few frames
        if (open[i] < 0 || (i + turn) % 10 === 0) open[i] = clear(x, y);
        draw(x, y, light * open[i], cellHash(col[i], row[i], 4), age / tau[i]);
      }
    },
    clear() { count = 0; slots.clear(); }
  };
}
