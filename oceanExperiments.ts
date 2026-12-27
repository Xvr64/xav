/**
 * THE LIVING OCEAN — five behaviours of the water, each on its own switch.
 *
 *   inertia  the water keeps a little of the scroll's momentum when the page stops (waterInertia.ts)
 *   flow     glyphs take the direction of the current they sit in (asciiOcean.ts)
 *   wake     the whales move the water they swim through, and it remembers for a moment (oceanWake.ts)
 *   sea      each section of the CV lies in its own sea state (seaState.ts)
 *   plankton what moves through the dark water lights it for a moment (plankton.ts)
 *
 * `OCEAN_EFFECT_DEFAULTS` is what the site ships. The address bar overrides it, on the live site
 * as well as in development, so the new water can be set beside the old on any device:
 *
 *   (no parameter)          the shipped ocean: every effect in the defaults
 *   ?ocean=original         the ocean as it was before these effects (also `none` or `off`)
 *   ?ocean=all              everything on
 *   ?ocean=inertia,flow     exactly these
 *   ?ocean=-wake            the defaults, without the wake (and `+wake` to add one)
 *
 * Unknown names are ignored, so a typo in a link never breaks the page.
 */
export type OceanEffect = 'inertia' | 'flow' | 'wake' | 'sea' | 'plankton';
export type OceanEffects = Record<OceanEffect, boolean>;

export const OCEAN_EFFECTS: readonly OceanEffect[] = ['inertia', 'flow', 'wake', 'sea', 'plankton'];

// Global stroke bands and section-wide texture changes are opt-in comparisons only.
// ?ocean=wake isolates the whale disturbance; ?ocean=-wake keeps only gentle inertia.
export const OCEAN_EFFECT_DEFAULTS: OceanEffects = { inertia: true, flow: false, wake: true, sea: false, plankton: true };

/**
 * The switch grammar both `?ocean=` and `?moments=` (moments.ts) read: a plain list is exactly what
 * is on, `-name` / `+name` adjust the defaults, `all` and `none` (or `off`, `original`) are everything.
 */
export function parseSwitches<T extends string>(search: string, key: string, names: readonly T[], defaults: Record<T, boolean>): Record<T, boolean> {
  const on = { ...defaults };
  // A bare `+` in an address is a space to URLSearchParams; here it is the sign it was typed as
  const value = new URLSearchParams(search.replace(/\+/g, '%2B')).get(key);
  if (value === null) return on;
  const isName = (name: string): name is T => (names as readonly string[]).includes(name);
  const known = (token: string) => ['all', 'none', 'original', 'off'].includes(token.replace(/^[-+]/, '')) || isName(token.replace(/^[-+]/, ''));
  const tokens = value.split(',').map((token) => token.trim().toLowerCase()).filter(known);
  if (tokens.length === 0) return on;
  // A plain list names exactly what is on; signed entries adjust the defaults instead
  const relative = tokens.every((token) => token.startsWith('-') || token.startsWith('+'));
  if (!relative) for (const name of names) on[name] = false;
  for (const token of tokens) {
    if (token === 'all') {
      for (const name of names) on[name] = true;
      continue;
    }
    if (token === 'none' || token === 'original' || token === 'off') {
      for (const name of names) on[name] = false;
      continue;
    }
    const off = token.startsWith('-');
    const name = token.replace(/^[-+]/, '');
    if (isName(name)) on[name] = !off;
  }
  return on;
}

export const parseOceanEffects = (search: string, defaults: OceanEffects = OCEAN_EFFECT_DEFAULTS): OceanEffects =>
  parseSwitches(search, 'ocean', OCEAN_EFFECTS, defaults);

export const oceanEffects: OceanEffects = parseOceanEffects(typeof window === 'undefined' ? '' : window.location.search);
