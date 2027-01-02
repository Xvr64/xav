/**
 * WHERE THE WATER IS FREE — a moment finds its own place among the words of whatever screen it is on,
 * instead of being given one per width: the clear rectangle that suits it best.
 */
export interface Box { left: number; top: number; width: number; height: number }

/**
 * The clear rectangle with the highest `worth`, kept `margin` px from every box; null when nothing
 * clear is worth anything. Exact to a cell: every rectangle that cannot be grown is asked about.
 */
export function openPlace(boxes: readonly Box[], width: number, height: number, worth: (place: Box) => number, margin = 14, cell = 12): Box | null {
  const cols = Math.floor(width / cell), rows = Math.floor(height / cell);
  const taken = new Uint8Array(cols * rows);
  for (const b of boxes) {
    const x0 = Math.max(0, Math.floor((b.left - margin) / cell)), x1 = Math.min(cols, Math.ceil((b.left + b.width + margin) / cell));
    const y0 = Math.max(0, Math.floor((b.top - margin) / cell)), y1 = Math.min(rows, Math.ceil((b.top + b.height + margin) / cell));
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) taken[y * cols + x] = 1;
  }
  let best: Box | null = null, most = 0;
  const clear = new Int32Array(cols);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) clear[x] = taken[y * cols + x] ? 0 : clear[x] + 1;
    for (let x = 0; x < cols; x++) {
      const high = clear[x];
      if (!high || (x && clear[x - 1] === high)) continue;
      let a = x, b = x + 1;
      while (a > 0 && clear[a - 1] >= high) a--;
      while (b < cols && clear[b] >= high) b++;
      const place = { left: a * cell, top: (y + 1 - high) * cell, width: (b - a) * cell, height: high * cell };
      const w = worth(place);
      if (w > most) { most = w; best = place; }
    }
  }
  return best;
}
