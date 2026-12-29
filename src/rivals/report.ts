// Says in plain words how a player plays and what to do about it, from the study of their games.
import type { Lean } from '../bot/person.ts';
import { count, times } from '../words.ts';
import { HABITS, type Example, type HabitId, type Study, type Tally } from './study.ts';

/**
 * How often players of a rating do each of these, measured on about 20 to 40 public rapid games
 * from chess.com per player: the share of games in which the queen comes out by move 5 or the king
 * castles by move 12, and the share of chances taken for everything else.
 */
const RATINGS = [600, 1000, 1400, 1900];
const TYPICAL: Record<HabitId, number[]> = {
  queen: [0.14, 0.11, 0.1, 0.08],
  castle: [0.52, 0.62, 0.64, 0.68],
  trade: [0.18, 0.33, 0.37, 0.37],
  check: [0.2, 0.19, 0.19, 0.19],
  free: [0.5, 0.61, 0.67, 0.7],
  hang: [0.15, 0.06, 0.045, 0.045],
  mate: [0.52, 0.74, 0.76, 0.8],
};

export function typical(id: HabitId, rating: number | null): number {
  const at = Math.max(RATINGS[0]!, Math.min(RATINGS.at(-1)!, rating ?? RATINGS[0]!));
  const i = Math.max(1, RATINGS.findIndex((r) => at <= r));
  const share = (at - RATINGS[i - 1]!) / (RATINGS[i]! - RATINGS[i - 1]!);
  return TYPICAL[id][i - 1]! * (1 - share) + TYPICAL[id][i]! * share;
}

const odds = (p: number) => p / (1 - p);

/** A few games say little, so the count starts with some typical ones. */
const PRIOR: Record<HabitId, number> = { queen: 6, castle: 6, trade: 25, check: 40, free: 12, hang: 60, mate: 5 };

const settled = (id: HabitId, { yes, of }: Tally, rating: number | null) =>
  (yes + PRIOR[id] * typical(id, rating)) / (of + PRIOR[id]);

/** How their habits change the choices of a typical player of their rating. */
export function leanOf({ habits, rating }: Study): Lean {
  const lean = (id: 'queen' | 'castle' | 'trade' | 'check') =>
    Math.max(0.3, Math.min(3.5, odds(settled(id, habits[id], rating)) / odds(typical(id, rating))));
  return { queen: lean('queen'), castle: lean('castle'), trade: lean('trade'), check: lean('check') };
}

export type Finding = {
  id: HabitId | 'time' | 'ends';
  title: string;
  text: string;
  /** What to do about it. */
  tip: string | null;
  examples: Example[];
  /** Whether the examples were played, or could have been. */
  shows: 'played' | 'best';
};

/** Moves of one side in a long game. */
const LONG = 40;

type Wording = (tally: Tally, more: boolean) => Omit<Finding, 'id' | 'examples' | 'shows'> | null;
const WORDING: Record<HabitId, Wording> = {
  queen: ({ yes, of }, more) =>
    more
      ? {
          title: 'Early queen',
          text: `Brings the queen out in the first five moves: in ${yes} of ${count(of, 'game')}.`,
          tip: 'Stay calm when the queen comes out early. Bring out a piece that attacks it: it has to run, and you have gained a move.',
        }
      : null,
  castle: ({ yes, of }, more) =>
    more
      ? { title: 'Castles early', text: `Castled by move 12 in ${yes} of ${count(of, 'game')}.`, tip: null }
      : {
          title: 'King in the middle',
          text: yes ? `Often does not castle: only in ${yes} of ${count(of, 'game')} by move 12.` : `Did not castle by move 12 in any of ${count(of, 'game')}.`,
          tip: 'Their king tends to stay in the middle. Trade pawns in the centre and put a rook on the open file in front of it.',
        },
  trade: ({ yes, of }, more) =>
    more
      ? {
          title: 'Likes to trade',
          text: `Takes ${Math.round((yes / of) * 100)} of 100 even trades that are on offer.`,
          tip: 'They like to trade. Go along when you are ahead in material, and move the piece away when you are behind.',
        }
      : {
          title: 'Avoids trades',
          text: `Rarely trades pieces: ${times(yes)} in ${count(of, 'chance')}.`,
          tip: 'They do not like to trade. Once you are a piece up, offer trades: moving away again and again costs them time.',
        },
  check: ({ yes, of }, more) =>
    more
      ? {
          title: 'Loves a check',
          text: `Gives check ${times(yes)} in ${count(of, 'chance')}, more than most.`,
          tip: 'They like to give check. Look for an answer that also brings a piece into the game, and do not panic.',
        }
      : null,
  free: ({ yes, of }, more) =>
    more
      ? {
          title: 'Sees free pieces',
          text: `Takes ${yes} of ${of} pieces left for them.`,
          tip: 'They take what you leave behind. Before you let go of a piece, check who can take it there.',
        }
      : { title: 'Overlooks free pieces', text: `Takes only ${yes} of ${of} pieces they could win.`, tip: null },
  hang: ({ yes, of }, more) => ({
    title: more ? 'Leaves pieces hanging' : 'Careful with their pieces',
    text: `After ${Math.round((yes / of) * 100)} of 100 moves, one of their pieces can be won. That is ${more ? 'more' : 'less'} often than with others.`,
    tip: more
      ? 'Before every move ask: which of their pieces has no protection? There is often one to take.'
      : yes / of * LONG >= 1.5
        ? `Even they leave a piece to be won about ${times(Math.round((yes / of) * LONG))} in a long game, so look after every move. And look for two threats at once, such as a fork.`
        : 'You will not get a piece for nothing. Look for two threats at once, such as a fork.',
  }),
  mate: ({ yes, of }, more) =>
    more
      ? {
          title: 'Finds checkmates',
          text: `Found ${yes} of ${count(of, 'checkmate')} in one.`,
          tip: 'They see checkmates. When their pieces come close to your king, look at every check first.',
        }
      : { title: 'Misses checkmates', text: `Missed ${of - yes} of ${count(of, 'checkmate')} in one.`, tip: null },
};

/** How sure the study is that they differ from others, in standard errors. */
function surprise(id: HabitId, { yes, of }: Tally, rating: number | null): number {
  if (!of) return 0;
  const usual = typical(id, rating);
  return (yes / of - usual) / Math.sqrt((usual * (1 - usual)) / of);
}

/** Different enough to notice, and not by accident. */
const standsOut = (id: HabitId, tally: Tally, rating: number | null, z: number) =>
  tally.of >= 4 && Math.abs(z) >= 1.3 && Math.abs(Math.log(odds(settled(id, tally, rating)) / odds(typical(id, rating)))) >= 0.3;

/** What stands out, the clearest first. */
export function findings(study: Study): Finding[] {
  const { habits, rating, examples, wins, losses, pace, record } = study;
  const out: (Finding & { weight: number })[] = [];
  for (const id of HABITS) {
    const z = surprise(id, habits[id], rating);
    if (!standsOut(id, habits[id], rating, z)) continue;
    const said = WORDING[id](habits[id], z > 0);
    // Of a piece they leave, the move that wins it is the one to look at.
    if (said) out.push({ id, ...said, examples: examples[id][z > 0 ? 'did' : 'didNot'], shows: z > 0 && id !== 'hang' ? 'played' : 'best', weight: Math.abs(z) });
  }
  if (pace !== null && (pace <= 5 || pace >= 14))
    out.push({
      id: 'time',
      title: pace <= 5 ? 'Plays fast' : 'Takes their time',
      text: `Usually about ${count(Math.max(1, Math.round(pace)), 'second')} for a move.`,
      tip: pace <= 5 ? 'Do not let their speed hurry you. Fast moves are where the mistakes come from.' : null,
      examples: [],
      shows: 'played',
      weight: 1.5,
    });
  const flagged = losses.time;
  if (record.lost >= 5 && flagged / record.lost >= 0.25)
    out.push({
      id: 'ends',
      title: 'Runs out of time',
      text: `Lost ${flagged} of ${count(record.lost, 'game')} on the clock.`,
      tip: 'They get short of time. Keep pieces on the board and keep asking questions.',
      examples: [],
      shows: 'played',
      weight: 2,
    });
  else if (record.won >= 5 && wins.mate / record.won >= 0.75)
    out.push({
      id: 'ends',
      title: 'Plays for checkmate',
      text: `Won ${wins.mate} of ${count(record.won, 'game')} by checkmate.`,
      tip: null,
      examples: [],
      shows: 'played',
      weight: 1.2,
    });
  return out.sort((a, b) => b.weight - a.weight).map(({ weight: _, ...finding }) => finding);
}

/** Always worth something at the level where most games are decided by it. */
export const GENERAL_TIPS = [
  'After each of their moves ask what it attacks. Most points are lost to threats that were there to see.',
  'Castle in the first ten moves, then bring out the pieces that have not moved yet.',
];
