import { fixedCopy, readingZones } from './oceanDirection';
import type { Box } from './openPlace';

/** Every line of copy on the screen now, with what stands outside the page's flow. */
export function copyOnScreen(): Box[] {
  const lines: Box[] = readingZones.read().map(({ left, top, width, height }) => ({ left, top, width, height }));
  // The depth gauge's box is its strokes; the chapter's name stands to their left
  for (const r of fixedCopy.rects) { const name = r.height > 100 ? 72 : 0; lines.push({ left: r.left - name, top: r.top, width: r.width + name, height: r.height }); }
  return lines;
}
