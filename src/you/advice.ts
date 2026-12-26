// What each kind of mistake is called, what to ask before a move to avoid it, and where to train it.
import { videoById, type Video } from '../data/videos.ts';
import type { CauseId } from '../review/slips.ts';
import type { HabitId } from '../rivals/study.ts';
import { count } from '../words.ts';
import type { Opening, Report, Stage } from './report.ts';

export type Advice = {
  name: string;
  /** What happened. */
  about: string;
  /** What to ask before every move. */
  ask: string;
  train: { to: string; name: string }[];
  /** A video that explains it. */
  watch: Video;
};

export const ADVICE: Record<CauseId, Advice> = {
  hang: {
    name: 'Pieces left to be taken',
    about: 'You moved, and they could simply take something.',
    ask: 'What did their last move attack? And who can take my piece where I want to put it?',
    train: [{ to: '/practice/see/safe', name: 'Is it safe there?' }, { to: '/practice/see/danger', name: 'What is in danger?' }],
    watch: videoById('7vt5Lt5VUH4'),
  },
  trick: {
    name: 'Walking into a trick',
    about: 'You moved, and they had a fork, a pin or a few forcing moves that win something.',
    ask: 'If it were their move now, what would they play?',
    train: [{ to: '/practice/see/bait', name: 'Take it or leave it?' }, { to: '/practice/fork', name: 'Fork' }, { to: '/practice/pin', name: 'Pin' }],
    watch: videoById('MbMslp2WcI0'),
  },
  mated: {
    name: 'Walking into checkmate',
    about: 'You moved, and they could force checkmate.',
    ask: 'Which checks do they have, and where can my king go?',
    train: [{ to: '/practice/backRankMate', name: 'Back rank' }, { to: '/learn/mates', name: 'Checkmates to know by sight' }],
    watch: videoById('cY9zitJFglc'),
  },
  free: {
    name: 'Free pieces not taken',
    about: 'They left something to be taken, and you played another move.',
    ask: 'Which of their pieces has no protection?',
    train: [{ to: '/practice/see/free', name: 'What can I take?' }, { to: '/practice/hangingPiece', name: 'Free pieces' }],
    watch: videoById('Ao9iOeK_jvU'),
  },
  chance: {
    name: 'Tricks you did not see',
    about: 'You had a fork, a pin or a few forcing moves that win something, and played another move.',
    ask: 'Checks first, then captures, then attacks: does one of them win something?',
    train: [{ to: '/practice/fork', name: 'Fork' }, { to: '/practice/discoveredAttack', name: 'Discovered attack' }],
    watch: videoById('W1gWHIpQNVU'),
  },
  mate: {
    name: 'Missed checkmates',
    about: 'You could force checkmate, and played another move.',
    ask: 'Is there a check that leaves their king nowhere to go?',
    train: [{ to: '/practice/see/checks', name: 'Every check' }, { to: '/practice/mateIn1', name: 'Checkmate in 1' }],
    watch: videoById('iBZLU1FXhcI'),
  },
  other: {
    name: 'Quieter mistakes',
    about: 'Nothing big was lost at once: a pawn, a piece on a poor square, a king left in the middle. But the position got worse.',
    ask: 'Which of my pieces does the least, and where would it do more?',
    train: [{ to: '/learn/games', name: 'Famous games, move by move' }],
    watch: videoById('aavP_NnrXS8'),
  },
};

/** What is compared with players of the next level, and out of what. */
export const HABIT_NAMES: Partial<Record<HabitId, { name: string; of: string }>> = {
  hang: { name: 'Leave a piece to be taken', of: 'of 100 moves' },
  free: { name: 'Take what is free', of: 'of 100 chances' },
  mate: { name: 'See a checkmate in one', of: 'of 100 chances' },
  castle: { name: 'Castle by move 12', of: 'of 100 games' },
  queen: { name: 'Bring the queen out by move 5', of: 'of 100 games' },
};

const percent = (share: number) => Math.round(share * 100);

/** The one thing to take away from all the mistakes, when there is one. */
export function lessonOf({ theirs, causes }: Pick<Report, 'theirs' | 'causes'>): string | null {
  const own = causes.filter(({ id }) => id === 'free' || id === 'chance' || id === 'mate').reduce((sum, { share }) => sum + share, 0);
  if (theirs >= 0.45 && theirs > own)
    return `${percent(theirs)}% of what your mistakes cost you is something they could do on their next move. So before you move, look for their best answer.`;
  if (own >= 0.45) return `${percent(own)}% of what your mistakes cost you is chances of your own that you did not see. So before you move, look at every check and every capture.`;
  return null;
}

/** What to do about the part of the game that goes wrong the most. */
export function stageAdvice(stages: readonly Stage[]): { worst: Stage; text: string } | null {
  if (stages.length < 2) return null;
  const worst = stages.reduce((a, b) => (b.rate > a.rate ? b : a));
  if (!worst.rate) return null;
  const text =
    worst.from === 1 ? 'The first ten moves cost you the most. Get to know one opening for each colour, and bring out a new piece with every move.'
    : worst.from === 11 ? 'It goes wrong most often right after the opening, when nothing is known by heart any more. That is the moment to slow down.'
    : worst.from === 21 ? 'It goes wrong most often in the middle of the game, when both sides have threats. That is the moment to slow down.'
    : 'It goes wrong most often late in the game, with few pieces left. The endgames under Learn are made for that.';
  return { worst, text };
}

const time = (seconds: number) => (seconds < 59.5 ? count(Math.max(1, Math.round(seconds)), 'second') : seconds < 90 ? 'about a minute' : `about ${Math.round(seconds / 60)} minutes`);

/** Whether the mistakes come from playing too fast. */
export function clockAdvice({ thought, left, theirs }: Pick<Report, 'thought' | 'left' | 'theirs'>): string | null {
  if (!thought) return null;
  const { good, bad } = thought;
  const facts = `Your big mistakes took ${time(bad)}, your good moves ${time(good)}.`;
  const spare = left !== null && left >= 120 ? ` You usually finish with ${time(left)} on the clock, so there is time for it.` : '';
  if (bad < good * 0.8) return `${facts} They come from moving too fast. Look at what changed before you touch a piece.${spare}`;
  if (bad > good * 1.25) return `${facts} So it is not haste. ${theirs >= 0.45 ? 'Spend part of that time on their next move.' : 'Spend part of that time on every check and every capture.'}${spare}`;
  return null;
}

/** Whether an opening is the problem, or what comes after it. */
export function openingAdvice({ games, won, drawn, afterTen, early }: Pick<Opening, 'games' | 'won' | 'drawn' | 'afterTen' | 'early'>): string | null {
  if (early >= 2 && early >= games / 3) return `${early === games ? 'All of them were' : `${early} of them were`} lost before move ten. This is one to learn.`;
  if (afterTen === null) return null;
  const score = (won + drawn / 2) / games;
  if (games >= 3 && !early && afterTen >= 60 && score <= 0.4) return 'The opening is not the problem: you come out of it well, and the games are lost later.';
  if (games >= 2 && afterTen <= 40) return 'You come out of it worse. This is one to learn.';
  return null;
}
