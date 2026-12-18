/** Reactions and reports: shared rules, no React here (tested in Node). */

/** Always shown in this order, so the chips never jump around. Same list as the server. */
export const REACTIONS = ['👍', '❤️', '😂', '🙏'] as const;

export interface Reaction {
  emoji: string;
  count: number;
  mine: boolean;
}

export type TargetType = 'event' | 'comment' | 'chat';

export const REPORT_REASONS = ['Arnaque ou demande d’argent', 'Faux repas, fausse info', 'Insulte ou harcèlement', 'Contenu choquant', 'Pub ou spam', 'Autre'] as const;

/** My reaction after touching `emoji`: same one → taken back, another → replaces mine. One per person. */
export function toggleReaction(current: Reaction[], emoji: string): Reaction[] {
  const wasMine = current.find((r) => r.mine)?.emoji ?? null;
  return REACTIONS.map((e) => {
    const r = current.find((x) => x.emoji === e) ?? { emoji: e, count: 0, mine: false };
    let count = r.count;
    if (e === wasMine) count -= 1;
    const mine = e === emoji && wasMine !== emoji;
    if (mine) count += 1;
    return { emoji: e, count, mine };
  }).filter((r) => r.count > 0);
}
