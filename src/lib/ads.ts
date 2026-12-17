/** Where ad slots go in the home list. Real ads (or organizer boosts) plug into AdSlot later. */

export const AD_EVERY = 4;

/** True when an ad slot follows the event at `index` (0-based) in a list of `total` events. */
export function adAfter(index: number, total: number): boolean {
  return (index + 1) % AD_EVERY === 0 && index < total - 1;
}
