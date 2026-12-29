// Makes up the games of the demo, so that nobody's real games are in it. Maia plays both sides the way
// beginners do, and Stockfish goes through what came out. Maia has to be on this computer: it is there once
// somebody has played "Like a person" in the app.
//   node scripts/sample-games.ts --try 1-60   plays with these seeds and says what each game was like
//   node scripts/sample-games.ts              plays the chosen ones, analyses them and writes src/demo/games.json
//   node scripts/sample-games.ts --judge      gives the ones in that file their verdicts again, after the rules have changed
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import * as ort from 'onnxruntime-web/wasm';
import { EngineFile } from '../server/engines.ts';
import { MAIA } from '../shared/maia.ts';
import type { Color } from '../shared/types.ts';
import { personMove, type Person } from '../src/bot/person.ts';
import { Book, type BookData } from '../src/chess/book.ts';
import { opposite, positionFromFen, turnOf } from '../src/chess/core.ts';
import { endOf, epds, extend, lastFen, newLine, resultOf, type GameLine } from '../src/chess/game.ts';
import { exportPgn, importPgn } from '../src/chess/pgn.ts';
import { PLANES, SQUARES, decode, encode, type HumanView } from '../src/engine/maia.ts';
import { nodeEngine } from '../src/engine/node.ts';
import { EnginePool } from '../src/engine/pool.ts';
import { toLichess } from '../src/engine/ratings.ts';
import { analyseGame, judgeGame, type Review } from '../src/review/analyse.ts';
import { countsFor } from '../src/review/summary.ts';

/** Who the visitor of the demo is. Nobody can have a name with a space in it on chess.com. */
const ME = 'Sam (demo)';
const OPPONENTS = ['Nora L.', 'Theo B.', 'Mila K.', 'Jonas W.', 'Priya S.', 'Omar H.'];
/** The games that are in the demo, in the order they were played: Sam gets a little better. */
const SEEDS = [24, 1, 13, 25, 2, 14, 26, 3, 15, 4, 16, 28, 17, 6, 18, 30, 7, 19, 20, 9, 21, 10, 22, 11, 23];
const ratingOf = (seed: number) => 640 + (seed % 12) * 10;
const sideOf = (seed: number): Color => (seed % 2 ? 'white' : 'black');
const TODAY = '2026-12-28';
const CONTROL = { initial: 600, increment: 5 };
const FILE = 'src/demo/games.json';

const [, , what, range] = process.argv;
const book = new Book(JSON.parse(readFileSync('src/data/openings.json', 'utf8')) as BookData);

if (what === '--judge') {
  const sample = JSON.parse(readFileSync(FILE, 'utf8')) as { games: { pgn: string; review: Review }[] };
  for (const game of sample.games) game.review = { ...game.review, ...judgeGame(importPgn(game.pgn).games[0]!.line, game.review.positions, book) };
  writeFileSync(FILE, JSON.stringify(sample));
  process.exit();
}

const maia = new EngineFile(MAIA).path;
if (!existsSync(maia)) throw new Error('Maia is not on this computer yet.');
ort.env.wasm.numThreads = 1;
const session = await ort.InferenceSession.create(readFileSync(maia), { graphOptimizationLevel: 'basic' });

/** The last answer, which is needed twice. */
let latest: { about: string; view: HumanView } | null = null;
/** What players of this rating would do. */
async function look(fen: string, rating: number, against: number): Promise<HumanView> {
  const about = `${fen} ${rating} ${against}`;
  if (latest?.about === about) return latest.view;
  const { boards, self, other } = encode(fen, [toLichess(rating)], [toLichess(against)]);
  const floats = (data: Float32Array, ...dims: number[]) => new ort.Tensor('float32', data, dims);
  const said = await session.run({ tokens: floats(boards, 1, SQUARES, PLANES), elo_self: floats(self, 1), elo_oppo: floats(other, 1) });
  const [view] = decode(positionFromFen(fen), { moves: said['logits_move']!.data as Float32Array, outcomes: said['logits_value']!.data as Float32Array });
  latest = { about, view: view! };
  return view!;
}

/** The same numbers for the same seed. https://github.com/bryc/code/blob/master/jshash/PRNGs.md (public domain) */
function dice(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Sam has read that these are good first moves. */
const START: Record<Color, string[]> = {
  white: ['e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 c2c3', 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 d2d3', 'e2e4 c7c5 g1f3', 'e2e4 e7e6 d2d4', 'e2e4 d7d5 e4d5 d8d5 b1c3'],
  black: ['e2e4 e7e5 g1f3 b8c6', 'e2e4 e7e5 f1c4 g8f6', 'd2d4 d7d5 c2c4 e7e6'],
};
const known = (line: GameLine, side: Color) => {
  const played = line.plies.map(({ uci }) => uci).join(' ');
  return START[side].find((moves) => moves.startsWith(played ? `${played} ` : ''))?.split(' ')[line.plies.length];
};

type Made = { seed: number; side: Color; opponent: string; ratings: Record<Color, number>; line: GameLine; result: string; termination: string };

async function play(seed: number): Promise<Made> {
  const random = dice(seed);
  const [side, rating] = [sideOf(seed), ratingOf(seed)];
  const opponent = OPPONENTS[Math.floor(random() * OPPONENTS.length)]!;
  const theirs = rating + Math.round((random() - 0.45) * 120);
  const ratings = { [side]: rating, [opposite(side)]: theirs } as Record<Color, number>;
  const left = { white: CONTROL.initial, black: CONTROL.initial };
  /** Some take their time. */
  const pace = { white: 0.6 + random() * 1.3, black: 0.6 + random() * 1.3 };
  /** How many moves in a row they have been lost. */
  const hopeless = { white: 0, black: 0 };
  const names = { [side]: ME, [opposite(side)]: opponent } as Record<Color, string>;
  const over = (winner: Color, how: string) => ({ result: winner === 'white' ? '1-0' : '0-1', termination: `${names[winner]} won ${how}` });
  let line = newLine();
  for (;;) {
    const turn = turnOf(lastFen(line));
    const end = endOf(line);
    if (end || line.plies.length >= 200) {
      const made = { seed, side, opponent, ratings, line };
      if (end?.winner) return { ...made, ...over(end.winner, 'by checkmate') };
      return { ...made, result: resultOf(end ?? { winner: null, reason: 'repetition' }), termination: `Game drawn by ${end?.reason ?? 'agreement'}` };
    }
    // Some moves are made at once, and are worse for it.
    const hasty = line.plies.length > 10 && random() < 0.22;
    const person: Person = { rating: ratings[turn] - (hasty ? 250 : 0), against: ratings[opposite(turn)] };
    const start = turn === side ? known(line, side) : undefined;
    const { uci, doubt } = start ? { uci: start, doubt: 0 } : await personMove(line, person, look, random);
    const time = line.plies.length < 8 ? 1 + random() * 3 : hasty ? 1 + random() * 2 : 2 + doubt * doubt * 60 * random() + (random() < 0.08 ? 20 + random() * 50 : 0);
    left[turn] -= time * pace[turn];
    const next = opposite(turn);
    if (left[turn] <= 0) return { seed, side, opponent, ratings, line, ...over(next, 'on time') };
    left[turn] += CONTROL.increment;
    line = extend(line, [uci]);
    line.plies.at(-1)!.clock = Math.floor(left[turn]);
    // Whoever has lost nearly everything gives up now and then.
    const { chance } = await look(lastFen(line), ratings[next], ratings[turn]);
    hopeless[next] = chance < 0.06 ? hopeless[next] + 1 : 0;
    if (hopeless[next] > 2 && random() < 0.16) return { seed, side, opponent, ratings, line, ...over(turn, 'by resignation') };
  }
}

/** What a game does to a rating, more or less the way chess.com counts. */
const rated = (rating: number, against: number, score: number) => Math.round(rating + 20 * (score - 1 / (1 + 10 ** ((against - rating) / 400))));

const day = (back: number) => new Date(Date.parse(TODAY) - back * 86_400_000).toISOString().slice(0, 10);
const pgnOf = ({ side, opponent, ratings, line, result, termination }: Made, playedOn: string, time: string) =>
  exportPgn(
    {
      Event: 'Made-up game', Site: 'Tabiya demo', Date: playedOn.replaceAll('-', '.'), White: side === 'white' ? ME : opponent, Black: side === 'black' ? ME : opponent, Result: result,
      UTCDate: playedOn.replaceAll('-', '.'), UTCTime: time, WhiteElo: String(ratings.white), BlackElo: String(ratings.black), TimeControl: `${CONTROL.initial}+${CONTROL.increment}`, Termination: termination,
    },
    line,
  );
const openingOf = (line: GameLine) => book.nameOf(epds(line))?.name ?? null;

if (what === '--try') {
  const [from = 1, to = from] = range!.split('-').map(Number);
  for (let seed = from; seed <= to; seed++) {
    const made = await play(seed);
    console.log(JSON.stringify({ seed, side: made.side, plies: made.line.plies.length, result: made.result, termination: made.termination, opening: openingOf(made.line), pgn: pgnOf(made, TODAY, '12:00:00') }));
  }
} else {
  const pool = new EnginePool(() => nodeEngine('full'), 3);
  const games = [];
  let mine = 664;
  for (const [i, seed] of SEEDS.entries()) {
    const made = await play(seed);
    const { side, result, ratings } = made;
    mine = rated(mine, ratings[opposite(side)], result === '1/2-1/2' ? 0.5 : Number((result === '1-0') === (side === 'white')));
    const playedOn = day(Math.round((SEEDS.length - i) * 1.6));
    const review = await analyseGame(made.line, pool, { book, depth: 'quick' });
    games.push({ side, playedOn, opening: openingOf(made.line), pgn: pgnOf({ ...made, ratings: { ...ratings, [side]: mine } }, playedOn, `${17 + (i % 5)}:${10 + ((i * 7) % 50)}:00`), review });
    console.log(i + 1, seed, made.termination, review.accuracy[side], JSON.stringify(countsFor(made.line, review, side)));
  }
  writeFileSync(FILE, JSON.stringify({ today: TODAY, me: ME, games }));
  pool.rest();
}
