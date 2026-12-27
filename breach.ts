import type { MomentScene } from './momentHost';

/** Built by its own unit; see momentHost.ts for the contract. */
export function arrive(_host: { changed(): void }): MomentScene {
  return { leave() {} };
}
