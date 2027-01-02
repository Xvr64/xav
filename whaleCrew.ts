/**
 * WHO ELSE WORKS ON THE WHALES' CANVAS — a moment that draws with the whales joins the crew and is
 * called once per drawn frame, after both animals are posed and before they are engraved. It gets
 * the one renderer (whale3dRenderer.ts); it never owns a loop or a context.
 */
import type { WhaleAsciiRenderer, WhaleState } from './whale3dRenderer';

export interface WhaleFrame {
  ascii: WhaleAsciiRenderer;
  /** Both whales as they are about to be drawn. */
  whales: readonly WhaleState[];
  /** The whales' clock, and the seconds since the last animation frame (not the last drawn one: they draw at 30). */
  seconds: number;
  dt: number;
  width: number;
  height: number;
  /** 0 on light water, 1 on the dark. */
  ink: number;
  reduced: boolean;
}

export interface WhaleCrew {
  step(frame: WhaleFrame): void;
  /** It has something in `ascii.overlay` to draw this frame. */
  overlay: boolean;
  /** It moves faster than the whales' own 30 frames a second. */
  fullRate: boolean;
}

export const whaleCrew = new Set<WhaleCrew>();
export const crewWantsFullRate = () => { for (const c of whaleCrew) if (c.fullRate) return true; return false; };
export const crewWantsOverlay = () => { for (const c of whaleCrew) if (c.overlay) return true; return false; };
