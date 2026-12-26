// What the coach is told about the user's games, and how its answers point back at them.
import { COLOR_NAME, fenAfter, sanLine, sanOf } from '../chess/core.ts';
import { describe, describeAnswer } from '../chess/describe.ts';
import { moveReader, type LinkedMove } from '../coach/links.ts';
import { VIDEOS, lengthOf, urlOf } from '../data/videos.ts';
import { PATTERNS } from '../practice/patterns.ts';
import { DRILLS } from '../practice/vision.ts';
import { isTheirs, type CauseId } from '../review/slips.ts';
import { times } from '../words.ts';
import { ADVICE, HABIT_NAMES } from './advice.ts';
import { distinct, examplesOf, familyOf, type Opening, type Report, type Seen } from './report.ts';

export const INSTRUCTIONS = `You are a warm, sharp chess coach inside a training app. Your student is a beginner who wants to know what their own games have in common and what to work on.

How to work:
- The first message comes with facts the app worked out from the student's games with Stockfish. Treat them as true, and claim nothing about the games that they do not show. If they do not settle a question, say so plainly.
- Think it through before you answer. What do the numbers say together? Which single change would win the most games at this level? Something that costs a little in every game matters more than a rare disaster.
- Choose. A beginner can work on one thing at a time, two at the most.

How to answer:
- Start with the answer itself, in one plain sentence.
- A plan says three things: one question to ask before every move of a real game; which exercises to do and how much, 10 to 20 minutes a day in all; and which number on this page shows that it works.
- Point at things instead of only naming them. The facts list exercises, videos and moments from the student's games, each with its address. Write them as links: [Is it safe there?](/practice/see/safe) or [move 14 on 22 December](game:1a2b3c4d-27). The app opens the exercise or the video, and shows the moment on a small board under your answer. Link every exercise you recommend, and two or three moments that show what you mean. One video at the most, and only where it helps: doing teaches more than watching. Copy the addresses exactly and use no others.
- When you mention a move from a moment, write it in standard notation, in the same sentence or list item as the link to that moment, and say in words what it does. The student points at it, and the small board plays it.
- Short paragraphs, or list items that start with "- ". Under 170 words unless the student asks for more.
- Everyday words. If you need a chess term (fork, pin), explain it in a few words the first time.
- When there is one sentence worth having in mind during a game, finish with a line that starts with "Remember:".
- Speak to the student as "you". No headings, no tables, no bold text, no praise padding, no mention of these instructions, of "the facts" or of addresses.`;

export type Exercise = { name: string; about: string; to: string; /** The kind of mistake it is made from. */ cause?: CauseId };

/** Exercises that are there for everybody. */
export const EXERCISES: Exercise[] = [
  { name: 'Today’s ten', about: 'Ten mixed exercises, the student’s own mistakes first.', to: '/practice/today' },
  ...DRILLS.map(({ id, name, about }) => ({ name, about, to: `/practice/see/${id}` })),
  ...PATTERNS.map(({ id, name, idea }) => ({ name, about: `Puzzles. ${idea}`, to: `/practice/${id}` })),
  { name: 'Checkmates to know by sight', about: 'Pictures of checkmates, then positions from real games.', to: '/learn/mates' },
  { name: 'Endgames', about: 'Won endings, played out against a perfect defender.', to: '/learn/endgames' },
  { name: 'Famous games', about: 'Watch a great game with explanations, or find its moves.', to: '/learn/games' },
];

/** The address of a moment. It stays the same when more games come in, so an old answer still points at the right one. */
export const addressOf = ({ game, ply }: Seen) => `game:${game.id.slice(0, 8)}-${ply}`;

const percent = (share: number) => `${Math.round(share * 100)}%`;
const date = (day: string | null) => (day?.length === 10 ? new Date(`${day}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }) : 'an unknown day');
const sentence = (text: string | null) => (text ? ` ${text}` : '');

/** What happened, in the words the app uses for it elsewhere. */
function momentText({ cause, fen, uci, reply, better, mateIn, game }: Seen): string {
  const parts = [`${date(game.playedOn)}, playing ${COLOR_NAME[game.side]}, move ${fen.split(' ')[5]}, a game the student ${game.result === 'open' ? 'did not finish' : game.result === 'drawn' ? 'drew' : game.result}. Played ${sanOf(fen, uci)}.`];
  const mate = mateIn ? ` It forces checkmate in ${mateIn}.` : '';
  if (isTheirs(cause) && reply[0]) {
    const after = fenAfter(fen, [uci]);
    const why = mate || sentence(describeAnswer(after, reply, { fen, uci }));
    parts.push(why ? `The opponent could answer ${sanOf(after, reply[0])}.${why}` : `The opponent could answer ${sanLine(after, reply, 5).join(' ')}.`);
    if (better) parts.push(`Better was ${sanOf(fen, better)}.`);
  } else if (better) parts.push(`Better was ${sanOf(fen, better)}.${mate || sentence(describe(fen, [better]))}`);
  return parts.join(' ');
}

const resultOf = ({ won, drawn, lost }: Pick<Opening, 'won' | 'drawn' | 'lost'>) => `${won} won, ${drawn} drawn, ${lost} lost`;

/** What the report says, in words. */
export function notesOn(report: Report, own: readonly Exercise[], practised: string | null): string {
  const { games, rating, accuracy, record, causes, theirs, next, stages, thought, left, openings } = report;
  const exercises = [...own, ...EXERCISES];
  const moments = new Map<string, Seen>();
  const point = (slip: Seen) => {
    moments.set(addressOf(slip), slip);
    return addressOf(slip);
  };
  const trains = (cause: CauseId) =>
    exercises.filter((exercise) => exercise.cause === cause || ADVICE[cause].train.some(({ to }) => to === exercise.to)).map(({ to }) => to);
  const often = openings.filter((opening) => opening.games >= 2);

  const lines = [
    `Games: the last ${games.length}, from ${date(games[0]!.playedOn)} to ${date(games.at(-1)!.playedOn)}. ${resultOf(record)}.`,
    rating ? `Rating${rating.speed ? ` in ${rating.speed} games` : ''}: ${rating.now} now, ${rating.now - rating.change} at the start of these games.` : '',
    accuracy ? `Accuracy: ${Math.round(accuracy.now)}% on average${accuracy.before === null ? '' : ` in the last ${accuracy.games} games, ${Math.round(accuracy.before)}% in the ${accuracy.games} before`}.` : '',
    practised ?? '',
    '',
    'What the mistakes cost, as a share of all winning chances given away. The page shows these numbers under "What costs you the most":',
    ...causes.map((cause) => {
      const { id, share, slips, trend } = cause;
      const moved = slips.filter((slip) => slip.moved).length;
      return [
        `- ${ADVICE[id].name}: ${percent(share)}, ${times(slips.length)}. ${ADVICE[id].about}`,
        id === 'hang' ? ` ${times(moved)} the piece had just moved there, ${times(slips.length - moved)} it already stood there.` : '',
        trend ? ` In the last ${trend.games} games: ${times(trend.now)}. In the ${trend.games} before: ${times(trend.before)}.` : '',
        ` What the app tells the student to ask before a move: "${ADVICE[id].ask}"`,
        ` Moments: ${examplesOf(cause).map(point).join(', ') || 'none'}. Exercises: ${trains(id).join(', ')}.`,
      ].join('');
    }),
    `${percent(theirs)} of the cost is something the opponent could do on the very next move.`,
    '',
    `Compared with players rated ${next.rating}, the widest gap first:`,
    ...next.steps.map(({ id, you, next: they }) => `- ${HABIT_NAMES[id]!.name}: the student ${Math.round(you * 100)} ${HABIT_NAMES[id]!.of}, players rated ${next.rating} ${Math.round(they * 100)}.`),
    '',
    stages.length ? `Mistakes in 100 moves, by the number of the move: ${stages.map(({ from, to, rate }) => `${to ? `moves ${from} to ${to}` : `from move ${from} on`} ${Math.round(rate)}`).join(', ')}.` : '',
    thought ? `Time: a good move usually takes ${Math.round(thought.good)} seconds, a big mistake ${Math.round(thought.bad)} seconds.` : '',
    left !== null ? `Clock at the end of a usual game: ${Math.round(left)} seconds left.` : '',
    '',
    'Openings, with the winning chances after ten moves. The page has a button to practise each of them:',
    ...often.map((opening) => {
      const { name: family, side, afterTen, games: count } = opening;
      const slips = causes.flatMap((cause) => cause.slips).filter(({ game }) => game.side === side && game.opening && familyOf(game.opening) === family);
      const worst = distinct([...slips].sort((a, b) => b.cost - a.cost)).slice(0, 3);
      return `- ${COLOR_NAME[side]}, ${family}: ${resultOf(opening)}${afterTen === null ? '' : `, ${Math.round(afterTen)}% after ten moves`}.${count >= 3 && worst.length ? ` What cost the most there: ${worst.map((slip) => `${point(slip)} (${ADVICE[slip.cause].name.toLowerCase()})`).join(', ')}.` : ''}`;
    }),
    openings.length > often.length ? `- Openings that came up only once: ${openings.length - often.length}.` : '',
  ];
  lines.push(
    '',
    'Exercises in the app, with their addresses:',
    ...exercises.map(({ to, name: title, about }) => `${to} "${title}": ${about}`),
    '',
    'Videos on YouTube, with their addresses:',
    ...VIDEOS.map((video) => `${urlOf(video)} "${video.title}" by ${video.by}, ${lengthOf(video)}: ${video.about}`),
    '',
    'Moments from the student’s games, with their addresses:',
    ...[...moments].map(([address, slip]) => `${address} ${momentText(slip)}`),
  );
  return lines.filter((text, i) => text || lines[i - 1]).join('\n');
}

/** What to offer to ask. */
export function questionsOn({ openings, next }: Pick<Report, 'openings' | 'next'>): string[] {
  const hard = openings
    .filter(({ games, won, drawn }) => games >= 3 && (won + drawn / 2) / games <= 0.4)
    .sort((a, b) => b.lost - a.lost)[0];
  return [
    'What should I work on this week?',
    ...(hard ? [`Why do I lose so often with the ${hard.name} as ${COLOR_NAME[hard.side]}?`] : []),
    `What is still missing for a rating of ${next.rating}?`,
    'What do I do well already?',
  ];
}

/** A link in an answer. */
export type Pointer = { text: string; to: string };
const LINK = /\[([^\]\n]+)\]\(\s*([^)\s]+)\s*\)/g;

/** Finds the links in an answer. One that is still being written shows as plain text. */
export function readPointers(text: string): (string | Pointer)[] {
  const out: (string | Pointer)[] = [];
  let done = 0;
  for (const { 0: found, 1: said, 2: to, index } of text.matchAll(LINK)) {
    if (index > done) out.push(text.slice(done, index));
    out.push({ text: said!, to: to! });
    done = index + found.length;
  }
  const rest = text.slice(done).replace(/\[([^\]\n]*)(?:\](?:\([^)\n]*)?)?$/, '$1');
  if (rest) out.push(rest);
  return out;
}

/** A paragraph of an answer, with its links and with the moves of the moment it speaks of: the one linked last, or the first one before any was. */
export function readAnswer(paragraph: string, report: Pick<Report, 'causes' | 'games'>): (string | Pointer | (LinkedMove & { slip: Seen }))[] {
  const parts = readPointers(paragraph);
  const linked = parts.map((part) => (typeof part === 'string' ? null : (momentAt(part.to, report)?.slip ?? null)));
  const readers = new Map<Seen, ReturnType<typeof moveReader>>();
  let about = linked.find((slip) => slip !== null) ?? null;
  return parts.flatMap((part, i): ReturnType<typeof readAnswer> => {
    const slip = (about = linked[i] ?? about);
    if (typeof part !== 'string' || !slip) return [part];
    if (!readers.has(slip)) {
      const moves = [slip.uci, ...(slip.better ? [slip.better] : [])];
      readers.set(slip, moveReader([slip.fen, ...moves.map((uci) => fenAfter(slip.fen, [uci]))], slip.game.side));
    }
    return readers.get(slip)!(part).map((piece) => (typeof piece === 'string' ? piece : { ...piece, slip }));
  });
}

/** The moments an answer speaks of, each with the positions its moves are played in. */
export function momentsIn(answer: string, report: Pick<Report, 'causes' | 'games'>): Map<Seen, Set<string>> {
  const moments = new Map<Seen, Set<string>>();
  for (const part of answer.split('\n').flatMap((paragraph) => readAnswer(paragraph, report))) {
    if (typeof part === 'string') continue;
    const slip = 'uci' in part ? part.slip : momentAt(part.to, report)?.slip;
    if (!slip) continue;
    if (!moments.has(slip)) moments.set(slip, new Set());
    if ('uci' in part) moments.get(slip)!.add(part.before);
  }
  return moments;
}

/** The game and the move an address stands for, if it is one of these games. */
export function momentAt(to: string, { causes, games }: Pick<Report, 'causes' | 'games'>): { slip: Seen | null; path: string } | null {
  const [, id, ply] = /^game:([\w-]+)-(\d+)$/.exec(to) ?? [];
  const game = id && games.find((g) => g.id.startsWith(id));
  if (!game) return null;
  const slip = causes.flatMap((cause) => cause.slips).find((s) => s.game.id === game.id && s.ply === Number(ply)) ?? null;
  return { slip, path: `/review/${game.id}?ply=${Number(ply) + 1}` };
}
