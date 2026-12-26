// The moves a position offers: how many people choose each of them, at any rating, and what they
// are worth. People come from Maia, the worth from Stockfish.
import { legalMoves, opposite, positionFromFen, turnOf } from '../chess/core.ts';
import type { Previous } from '../chess/tactics.ts';
import type { HumanView } from '../engine/maia.ts';
import type { ArrowKind, Shape } from '../ui/Board.tsx';
import type { Said } from '../ui/MoveName.tsx';
import { MATE_HORIZON, type Label } from './analyse.ts';
import { betterWas, overlooked, tells, trouble } from './explain.ts';
import { leadOf, mateFor, winChance, type Worth } from './score.ts';

/** Ratings on chess.com that Maia is asked about. What lies between two of them is read off the line that joins them. */
export const RATINGS = [400, 600, 800, 1000, 1200, 1400, 1600, 1800, 2000, 2200] as const;
export const [LOWEST, HIGHEST] = [RATINGS[0], RATINGS.at(-1)!];

export type Choice = {
  uci: string;
  san: string;
  /** The part of all players who choose it, 0 to 1, for each of the ratings. */
  shares: number[];
};

export function shareAt({ shares }: Choice, rating: number): number {
  const at = Math.max(0, Math.min(RATINGS.length - 1, (rating - LOWEST) / (RATINGS[1] - LOWEST)));
  const [low, high] = [Math.floor(at), Math.ceil(at)];
  return shares[low]! + (shares[high]! - shares[low]!) * (at - low);
}

/** People out of a hundred. */
export const outOf100 = (choice: Choice, rating: number) => Math.round(shareAt(choice, rating) * 100);

const MOST = 6;

/** The moves worth talking about: what people like to play here, at any level, and the ones in `always`. */
export function choicesFrom(views: readonly HumanView[], rating: number, always: readonly (string | null | undefined)[]): Choice[] {
  const all = views[0]!.moves.map(({ uci, san }): Choice => ({ uci, san, shares: views.map((view) => view.moves.find((m) => m.uci === uci)!.share) }));
  const weight = (choice: Choice) => Math.max(shareAt(choice, rating), Math.max(...choice.shares) / 2);
  const wanted = all.filter((c) => always.includes(c.uci));
  const liked = all.filter((c) => weight(c) >= 0.07 && !wanted.includes(c)).sort((a, b) => weight(b) - weight(a));
  return [...wanted, ...liked.slice(0, Math.max(0, MOST - wanted.length))];
}

/** What a move is worth next to the best one, in the words of a review. The lines begin with the moves themselves. */
export function verdictOn(fen: string, { score: best, line }: Worth, made: Worth, previous?: Previous): Label {
  const { score } = made;
  const side = turnOf(fen);
  if (JSON.stringify(best) === JSON.stringify(score) || ('over' in score && score.over === side)) return 'best';
  const mate = mateFor(best, side);
  if (mate !== null && mate <= MATE_HORIZON && mateFor(score, side) === null) return 'missed-mate';
  const loss = winChance(best, side) - winChance(score, side);
  if (loss >= 20) return 'blunder';
  const faces = mateFor(score, opposite(side));
  if (loss >= 10 || (faces !== null && faces <= 3 && mateFor(best, opposite(side)) === null)) return 'mistake';
  if (loss >= 5) return 'inaccuracy';
  const more = overlooked(fen, { score: best, line }, made, previous);
  return more ? (more.lost ? 'inaccuracy' : 'good') : loss >= 2 ? 'good' : 'excellent';
}

export const isGood = (label: Label) => label === 'best' || label === 'excellent' || label === 'good';

/** One or two sentences on what a move does, or what is wrong with it: the answer to it, or else the chance it lets go. */
export function aboutMove(fen: string, uci: string, { score, line }: Worth, verdict: Label, best: Worth | null, previous: Previous): Said {
  const side = turnOf(fen);
  const mate = mateFor(score, side);
  if (mate !== null && mate > 1) return [`Forces checkmate in ${mate}.`];
  if (isGood(verdict)) return tells(fen, line, previous, leadOf(score, side));
  const small = best && winChance(best.score, side) - winChance(score, side) < 5 ? overlooked(fen, best, { score, line }, previous) : null;
  if (small) return small.said;
  const why = trouble(fen, uci, line.slice(1), mateFor(score, opposite(side)), -leadOf(score, side));
  return why.length ? why : best?.line[0] ? betterWas(fen, best.line, previous, leadOf(best.score, side)) : [];
}

const KINDS: Partial<Record<Label, ArrowKind>> = { best: 'best', excellent: 'best', good: 'best', inaccuracy: 'idea', mistake: 'slip' };

/** The choices as arrows: green for good ones, red for bad ones, and the thicker, the more people play them. */
export function arrowsFor(choices: readonly Choice[], verdicts: Readonly<Record<string, Label>>, rating: number): Shape[] {
  return choices
    .map((choice) => ({ choice, share: shareAt(choice, rating) }))
    .filter(({ choice, share }) => share >= 0.03 || verdicts[choice.uci] === 'best')
    .sort((a, b) => a.share - b.share)
    .map(({ choice: { uci }, share }) => ({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      kind: verdicts[uci] ? (KINDS[verdicts[uci]] ?? 'played') : 'quiet',
      width: Math.round(4 + 12 * Math.sqrt(share)),
      label: String(Math.round(share * 100)),
    }));
}

/** From which rating on a move is the one most people choose. Null when that never happens. */
export function usualFrom(choices: readonly Choice[], choice: Choice): number | null {
  const leads = RATINGS.map((_, i) => choice.shares[i]! >= 0.3 && choices.every((c) => c.shares[i]! <= choice.shares[i]!));
  const from = leads.lastIndexOf(false) + 1;
  return from < RATINGS.length ? RATINGS[from]! : null;
}

/** `tag` says who played it: `you`, a name, or just `played` or `tried`. */
export type Played = { uci: string; tag: string };

const alike = (tag: string) => (tag === 'you' ? ', as you did' : `, as ${tag} did`);
const nameless = (tag: string) => tag === 'played' || tag === 'tried';

const people = (share: number, verb: string) => {
  const n = Math.round(share * 100);
  return n < 1 ? `hardly any ${verb}` : n > 98 ? `nearly all ${verb}` : `${n} ${verb}${n === 1 ? 's' : ''}`;
};

/** What the numbers say, in words: how many people of this rating get it right. */
export function storyOf(fen: string, choices: readonly Choice[], verdicts: Readonly<Record<string, Label>>, played: Played | null, rating: number): Said {
  const best = choices.find((c) => verdicts[c.uci] === 'best');
  if (!best) return [];
  if (legalMoves(positionFromFen(fen)).length === 1) return [{ fen, uci: best.uci, kind: 'best' }, ' is the only legal move.'];
  const good = choices.filter((c) => verdicts[c.uci] && isGood(verdicts[c.uci]!));
  const mine = choices.find((c) => c.uci === played?.uci);
  const tag = mine ? played!.tag : 'played';
  const wrong = mine && !good.includes(mine) ? mine : null;
  const share = (choice: Choice) => shareAt(choice, rating);
  const players = `Of 100 players rated ${rating}, `;
  const slip: Said = wrong
    ? [`${people(share(wrong), 'play')} `, { fen, uci: wrong.uci, kind: 'played' }, nameless(tag) ? `, the move ${tag}` : alike(tag), ', and ']
    : [];
  const same = mine && !wrong && !nameless(tag) ? alike(tag) : '';

  if (good.length > 1) {
    const together = people(good.reduce((sum, c) => sum + share(c), 0), 'choose');
    return [`${good.length === choices.length ? 'All' : good.length} of these moves are good. ${players}`, ...slip, `${together} one of them${same}.`];
  }
  const [from, top] = [usualFrom(choices, best), best.shares.at(-1)!];
  const grows =
    from !== null
      ? from > rating ? `From about ${from} on, it is the usual move.` : 'It is the usual move at this level.'
      : top >= share(best) + 0.05 ? `At ${HIGHEST}, ${Math.round(top * 100)} do.`
      : Math.max(share(best), top) < 0.2 ? 'It is hard to see at any level.' : '';
  return [
    players, ...slip, `${people(share(best), 'find')} `, { fen, uci: best.uci, kind: 'best' },
    `, the best move${same || (mine === best && tag === 'played' ? ', which was played' : '')}.${grows && ` ${grows}`}`,
  ];
}
