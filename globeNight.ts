/**
 * NIGHTFALL ON THE GLOBE — while the water darkens around it, the Earth turns into its own night.
 *
 * One value drives it, the same descent the page's water follows (abyssFromProgress): the sun goes
 * west by SUN_SWEEP degrees over the journey, so night comes in from the east as it does, and the
 * line between them passes over each city in turn. By Shanghai every city of the journey is in the
 * dark, with the next day already showing on the far eastern limb. Nothing here keeps time: the
 * same scroll position is always the same hour, going down or coming back.
 */
type Vec3 = [number, number, number];

/** The sun's longitude over the first city's afternoon, and how far west it goes by the last. */
export const SUN_FROM = 60;
export const SUN_SWEEP = 170;
const SUN_LAT = 8;
/** Sine of the sun's height where dusk begins and where the night is whole. */
const DUSK_FROM = 0.08;
const DUSK_TO = -0.2;

/** Unit vector toward the sun at descent `t` (0 = the first city, 1 = the last). */
export function sunAt(t: number): Vec3 {
  const lon = ((SUN_FROM - SUN_SWEEP * Math.max(0, Math.min(1, t))) * Math.PI) / 180;
  const lat = (SUN_LAT * Math.PI) / 180;
  return [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
}

/** How deep in the night a point is, from the sine of the sun's height there: 0 day, 1 night. */
export function nightOf(sunHeight: number): number {
  const x = Math.max(0, Math.min(1, (DUSK_FROM - sunHeight) / (DUSK_FROM - DUSK_TO)));
  return x * x * (3 - 2 * x);
}

const SHADE_PX = 96;
const DUSK: Vec3 = [52, 88, 172];
const NIGHT: Vec3 = [12, 24, 70];
const NIGHT_ALPHA = 0.86;

/**
 * The night's shade over the disc: a small shaded sphere, scaled up. It is soft everywhere but at
 * the limb, which the caller clips, so 96 px is all it needs; no gradient is painted.
 */
export function createNightShade() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SHADE_PX;
  const ctx = canvas.getContext('2d');
  const image = ctx?.createImageData(SHADE_PX, SHADE_PX);
  let last = [NaN, NaN, NaN];
  /** `e`, `n`, `v`: the sun along the camera's east, north and view axes. */
  return (e: number, n: number, v: number): HTMLCanvasElement | null => {
    if (!ctx || !image) return null;
    if (Math.abs(e - last[0]) + Math.abs(n - last[1]) + Math.abs(v - last[2]) < 1e-4) return canvas;
    last = [e, n, v];
    const data = image.data;
    for (let j = 0, o = 0; j < SHADE_PX; j++) {
      const y = 1 - ((j + 0.5) * 2) / SHADE_PX;
      for (let i = 0; i < SHADE_PX; i++, o += 4) {
        const x = ((i + 0.5) * 2) / SHADE_PX - 1;
        const r2 = x * x + y * y;
        const k = r2 > 1 ? 1 / Math.sqrt(r2) : 1;
        const night = nightOf((x * e + y * n) * k + (r2 < 1 ? Math.sqrt(1 - r2) * v : 0));
        data[o] = DUSK[0] + (NIGHT[0] - DUSK[0]) * night;
        data[o + 1] = DUSK[1] + (NIGHT[1] - DUSK[1]) * night;
        data[o + 2] = DUSK[2] + (NIGHT[2] - DUSK[2]) * night;
        data[o + 3] = 255 * NIGHT_ALPHA * night;
      }
    }
    ctx.putImageData(image, 0, 0);
    return canvas;
  };
}

/** A city's light: a small warm glow, drawn once and stamped wherever a city is lit. */
export function createCityGlow(): HTMLCanvasElement {
  const size = 64, canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const image = ctx?.createImageData(size, size);
  if (!ctx || !image) return canvas;
  for (let j = 0, o = 0; j < size; j++) for (let i = 0; i < size; i++, o += 4) {
    const r = Math.min(1, Math.hypot(i + 0.5 - size / 2, j + 0.5 - size / 2) / (size / 2));
    image.data[o] = 255; image.data[o + 1] = 214; image.data[o + 2] = 142;
    image.data[o + 3] = 255 * (0.75 * Math.exp(-r * r * 14) + 0.25 * (1 - r) ** 2);
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}
