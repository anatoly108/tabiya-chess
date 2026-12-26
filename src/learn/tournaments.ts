// Games from tournaments: reading a round, telling what happened in a game, and finding the
// moments in it that are worth solving. Everything rests on the scores that come with the games.
import { COLOR_NAME, epdOfFen, opposite, turnOf, type Color } from '../chess/core.ts';
import { endOf, fenAt, lastMoveAt, moveLabel, sideAt, type GameLine } from '../chess/game.ts';
import { importPgn } from '../chess/pgn.ts';
import { describe, describeAnswer } from '../chess/describe.ts';
import { materialSwing } from '../chess/tactics.ts';
import { BIG_EVENTS } from '../data/events.ts';
import { finished, type Label } from '../review/analyse.ts';
import { formatScore, leadOf, mateFor, winChance, type Score } from '../review/score.ts';
import type { Card } from '../practice/cards.ts';
import { count } from '../words.ts';
import type { Show } from './show.ts';

export type Player = { name: string; short: string; title: string | null; rating: number | null };

export type TournamentGame = {
  id: string;
  white: Player;
  black: Player;
  result: string;
  /** Still being played. */
  live: boolean;
  line: GameLine;
  /** What Stockfish thought of each position, the first one included. */
  scores: (Score | null)[];
  /** The better move, where the annotator names one. */
  better: (string | null)[];
  /** The moves worth finding, by their index: the other side slipped, and this one makes it pay. */
  moments: number[];
  /** The move this game is shown for in the list of big events, and what it does. */
  known: { ply: number; idea: string } | null;
};

/** "Carlsen, Magnus" is how tournaments write it. */
function playerOf(headers: Record<string, string>, side: 'White' | 'Black'): Player {
  const [last = '', ...first] = (headers[side] ?? '').split(',').map((part) => part.trim());
  const rating = Number(headers[`${side}Elo`]);
  return {
    name: [...first, last].filter(Boolean).join(' ') || side,
    short: last || side,
    title: headers[`${side}Title`] || null,
    rating: rating > 0 ? rating : null,
  };
}

/**
 * Every game of a round that can be shown here. `others` counts the ones that follow other rules.
 * A game without a result is still going on, unless the round is over.
 */
export function readRound(pgn: string, over = false): { games: TournamentGame[]; others: number } {
  const { games, skipped } = importPgn(pgn);
  return {
    games: games.map(({ headers, result, line, scores: said, remarks }, i) => {
      const scores = [said[0] ?? null, ...said.map((score, ply) => finished(line.plies[ply]!.fen) ?? score)];
      const id = (headers['GameURL'] ?? headers['Site'])?.split('/').at(-1) || String(i + 1);
      const known = knownMove(id, line);
      const moments = momentsIn(line, scores);
      return {
        id,
        white: playerOf(headers, 'White'),
        black: playerOf(headers, 'Black'),
        result,
        live: result === '*' && !over,
        line,
        scores,
        better: remarks.map((text) => /(\S+) was best/.exec(text)?.[1] ?? null),
        moments: known && !moments.includes(known.ply) ? [...moments, known.ply].sort((a, b) => a - b) : moments,
        known,
      };
    }),
    others: skipped.filter((text) => /not supported/.test(text)).length,
  };
}

function knownMove(game: string, line: GameLine): TournamentGame['known'] {
  const event = BIG_EVENTS.find((e) => e.game === game);
  if (!event) return null;
  const ply = line.plies.findIndex((_, i) => epdOfFen(fenAt(line, i)) === epdOfFen(event.fen));
  return ply < 0 ? null : { ply, idea: event.idea };
}

// ---- What happened -------------------------------------------------------------------------------------

export const winnerOf = ({ result }: Pick<TournamentGame, 'result'>): Color | null =>
  result === '1-0' ? 'white' : result === '0-1' ? 'black' : null;

const chanceAt = ({ scores }: Pick<TournamentGame, 'scores'>, at: number, side: Color): number | null => {
  const score = scores[at];
  return score ? winChance(score, side) : null;
};

/** How much of the winning chances a move gave away. */
const lossOf = (game: Pick<TournamentGame, 'line' | 'scores'>, ply: number): number => {
  const side = sideAt(game.line, ply);
  const [before, after] = [chanceAt(game, ply, side), chanceAt(game, ply + 1, side)];
  return before === null || after === null ? 0 : before - after;
};
const SLIP = 12;

/** What came next, up to the next slip. After that it is another story, which nobody could force. */
function followUp(game: Pick<TournamentGame, 'line' | 'scores'>, ply: number): string[] {
  const { plies } = game.line;
  let end = ply + 1;
  while (end < plies.length && end < ply + 9 && lossOf(game, end) < SLIP) end++;
  return plies.slice(ply, end).map((p) => p.uci);
}

/** How far ahead a move leaves whoever played it, in pawns. */
const leadAfter = ({ line, scores }: Pick<TournamentGame, 'line' | 'scores'>, ply: number): number | undefined => {
  const score = scores[ply + 1];
  return score ? leadOf(score, sideAt(line, ply)) : undefined;
};

/** In how many more moves the player who just moved gives checkmate, if that can be seen coming. */
const mateAfter = ({ line, scores }: Pick<TournamentGame, 'line' | 'scores'>, ply: number): number | null => {
  const score = scores[ply + 1];
  const mate = score ? mateFor(score, sideAt(line, ply)) : null;
  return mate !== null && mate > 0 && mate <= 8 ? mate : null;
};

/**
 * Moments a beginner can learn from: the move before was a mistake, the answer in the game was
 * the right one, and what it wins can be seen on the board.
 */
function momentsIn(line: GameLine, scores: (Score | null)[]): number[] {
  const game = { line, scores };
  return line.plies.flatMap((ply, i) => {
    const side = sideAt(line, i);
    const [before, here] = [chanceAt(game, i - 1, side), chanceAt(game, i, side)];
    if (before === null || here === null || here < 62 || here - before < SLIP || lossOf(game, i) > 4) return [];
    // Taking straight back needs no finding.
    const previous = line.plies[i - 1]!;
    if (previous.san.includes('x') && ply.san.includes('x') && previous.uci.slice(2, 4) === ply.uci.slice(2, 4)) return [];
    if (mateAfter(game, i) !== null) return [i];
    const fen = fenAt(line, i);
    const next = followUp(game, i);
    const wins = describeAnswer(fen, next, lastMoveAt(line, i), leadAfter(game, i));
    // A pawn is not worth stopping for.
    return wins && (/checkmate/.test(wins) || materialSwing(fen, next.slice(0, 8)) >= 2) ? [i] : [];
  });
}

/** What a move does, from the board and from the scores. */
function effectIn(game: TournamentGame, ply: number): string | null {
  const said = describe(fenAt(game.line, ply), followUp(game, ply), lastMoveAt(game.line, ply), leadAfter(game, ply));
  const mate = mateAfter(game, ply);
  if (mate === null || /checkmate/i.test(said ?? '')) return said;
  const first = said?.split(/ (?:It wins|More falls) /)[0];
  return `${first && !/^(It|The check) wins /.test(first) ? `${first} ` : ''}Checkmate follows ${mate === 1 ? 'on the next move' : `in ${mate} more moves`}.`;
}

/** How much a moment turned the game around. */
const weightOf = (game: TournamentGame, ply: number) => {
  const side = sideAt(game.line, ply);
  return chanceAt(game, ply, side)! - chanceAt(game, ply - 1, side)!;
};

/** The mistake the loser never recovered from, if a single move decided the game. */
export function turningPoint(game: TournamentGame): number | null {
  const winner = winnerOf(game);
  if (!winner) return null;
  const { line, scores } = game;
  let ply = scores.length - 1;
  while (ply > 0 && (chanceAt(game, ply, winner) ?? 100) >= 75) ply--;
  if (ply <= 0 || ply >= line.plies.length || sideAt(line, ply) === winner) return null;
  const [before, after] = [chanceAt(game, ply, winner), chanceAt(game, ply + 1, winner)];
  return before !== null && after !== null && after - before >= 15 ? ply : null;
}

/** The turning point, or else the biggest mistake of the loser. */
function decisive(game: TournamentGame): number | null {
  const turn = turningPoint(game);
  const winner = winnerOf(game);
  if (turn !== null || !winner) return turn;
  const gains = game.line.plies.map((_, ply) =>
    sideAt(game.line, ply) === winner ? 0 : (chanceAt(game, ply + 1, winner) ?? 0) - (chanceAt(game, ply, winner) ?? 100),
  );
  const most = Math.max(...gains);
  return most >= 10 ? gains.indexOf(most) : null;
}

const has = ({ scores, line }: TournamentGame) => scores.filter(Boolean).length > line.plies.length * 0.8;

export function storyOf(game: TournamentGame): string {
  const { line, result, white, black } = game;
  if (game.live) return `${white.name} and ${black.name} are playing this right now. New moves appear by themselves.`;
  const length = count(Math.ceil(line.plies.length / 2), 'move');
  if (result === '*') return `${length[0]!.toUpperCase()}${length.slice(1)}, and nobody wrote down how it ended.`;
  const winner = winnerOf(game);
  if (!winner) {
    const start = `A draw after ${length}.`;
    if (!has(game)) return start;
    const all = game.scores.map((_, at) => chanceAt(game, at, 'white') ?? 50);
    const at = all.findIndex((chance) => chance >= 88 || chance <= 12);
    if (at > 0) {
      const lucky = all[at]! > 50 ? white : black;
      return `${start} After ${moveLabel(line, at - 1)}${line.plies[at - 1]!.san} ${lucky.short} was winning, and let it go.`;
    }
    return all.every((chance) => chance > 30 && chance < 70) ? `${start} Neither side was ever clearly better.` : start;
  }
  const [best, other] = winner === 'white' ? [white, black] : [black, white];
  if (line.plies.length < 3) return `${best.name} got the point after ${length}. There was no real game.`;
  const start = `${best.name} won with ${COLOR_NAME[winner]} in ${length}.`;
  const turn = decisive(game);
  if (turn === null) return has(game) && chanceAt(game, line.plies.length, winner)! >= 75 ? `${start} No single mistake decided it: ${best.short} got better little by little.` : start;
  const move = `${moveLabel(line, turn)}${line.plies[turn]!.san}`;
  if (turn !== turningPoint(game)) return `${start} The biggest mistake was ${move} by ${other.short}.`;
  const before = chanceAt(game, turn, winner)!;
  return before < 35 ? `${start} ${best.short} was losing. Then ${other.short} played ${move}, and everything turned around.`
    : before < 65 ? `${start} It was close until ${other.short} played ${move}.`
    : `${start} ${best.short} was better already, and ${move} by ${other.short} decided it.`;
}

/** How it ended, and whether somebody gave up before the end. */
export function endingOf(game: TournamentGame): { text: string; gaveUp: boolean } {
  const { line, result, white, black, scores } = game;
  const end = endOf(line);
  if (game.live) return { text: 'This is where the game stands now. New moves appear by themselves.', gaveUp: false };
  if (result === '*') return { text: 'The moves stop here, without a result.', gaveUp: false };
  if (end?.reason === 'checkmate') return { text: 'Checkmate on the board. That is rare among strong players: most give up before it comes to that.', gaveUp: false };
  const winner = winnerOf(game);
  if (!winner) {
    const why = {
      stalemate: 'Stalemate: no move left, and no check. That is a draw.',
      insufficient: 'Nobody has enough pieces left to give checkmate. That is a draw.',
      repetition: 'The same position came up for the third time. That is a draw.',
      'fifty-moves': 'Fifty moves without a capture or a pawn move. That is a draw.',
    }[(end?.reason ?? '') as string];
    return { text: why ?? 'They agreed on a draw.', gaveUp: false };
  }
  const [best, other] = winner === 'white' ? [white, black] : [black, white];
  const loser = opposite(winner);
  const score = scores.at(-1) ?? null;
  const clock = line.plies.findLast((_, ply) => sideAt(line, ply) === loser)?.clock;
  if (clock !== undefined && clock < 5 && !(score && winChance(score, winner) > 90)) return { text: `${other.short} ran out of time.`, gaveUp: false };
  if (!score || winChance(score, winner) < 75) return { text: `${other.short} lost here: by giving up, or on time.`, gaveUp: false };
  const mate = mateFor(score, winner);
  const why =
    mate !== null && mate <= 8 ? `There is a forced checkmate in ${mate}.`
    : 'cp' in score && Math.abs(score.cp) < 1500 ? `${best.short} is winning, ${formatScore(score).replace('-', '+')}.`
    : `Nothing can stop ${best.short} any more.`;
  return { text: `${other.short} gave up here. ${why}`, gaveUp: true };
}

function labelsFor(game: TournamentGame): (Label | undefined)[] {
  return game.line.plies.map((_, ply) => {
    const loss = lossOf(game, ply);
    return loss >= 20 ? 'blunder' : loss >= 10 ? 'mistake' : undefined;
  });
}

const detail = ({ title, rating }: Player) => [title, rating].filter(Boolean).join(' ');

/** `about` says which tournament and which round. */
export function showGame(game: TournamentGame, about: string): Show {
  const { white, black, line, moments, known } = game;
  const winner = winnerOf(game);
  const labels = labelsFor(game);
  if (known) labels[known.ply] = 'great';
  // In a draw or a game that is still on, the side that had more to find is the one to follow.
  const of = (side: Color) => moments.filter((ply) => sideAt(line, ply) === side).length;
  const hero = winner ?? (of('black') > of('white') ? 'black' : 'white');
  const guess = moments.filter((ply) => sideAt(line, ply) === hero);
  const { text, gaveUp } = endingOf(game);
  const [mine, theirs] = hero === 'white' ? [white, black] : [black, white];
  return {
    id: `event:${game.id}`,
    title: `${white.short} vs ${black.short}`,
    about,
    white: white.name,
    black: black.name,
    detail: { white: detail(white), black: detail(black) },
    line,
    hero,
    name: mine.short,
    guess,
    notes: Object.fromEntries(
      labels.flatMap((label, ply) => {
        const better = game.better[ply];
        return ply === known?.ply ? [[ply, known.idea]] : label ? [[ply, `${label === 'blunder' ? 'A big mistake' : 'A mistake'}.${better ? ` ${better} was better.` : ''}`]] : [];
      }),
    ),
    effect: (ply) => effectIn(game, ply),
    labels,
    key: known ? known.ply : guess.length ? guess.reduce((a, b) => (weightOf(game, b) > weightOf(game, a) ? b : a)) : null,
    keyName: known ? 'A move to remember' : 'This makes the mistake pay',
    story: storyOf(game),
    turn: decisive(game),
    lesson: text,
    ask: gaveUp ? `Why did ${theirs.short} give up here, and how does ${mine.short} win?` : null,
    live: game.live,
    note: `This is a tournament game, ${white.name} (${detail(white)}) against ${black.name} (${detail(black)}), ${about}. The student is watching it and plays neither side.`,
  };
}

/** The best moments of a round, not more than two from the same game. */
export function pickMoments(games: TournamentGame[], limit = 10): { game: TournamentGame; ply: number }[] {
  return games
    .flatMap((game) => game.moments.toSorted((a, b) => weightOf(game, b) - weightOf(game, a)).slice(0, 2).map((ply) => ({ game, ply })))
    .sort((a, b) => weightOf(b.game, b.ply) - weightOf(a.game, a.ply))
    .slice(0, limit);
}

/** `event` says where it was played, `to` where the game can be seen. */
export function momentCard({ game, ply }: { game: TournamentGame; ply: number }, event: string, to: string): Card {
  const { line, white, black } = game;
  return {
    from: 'event',
    moment: {
      fen: fenAt(line, ply),
      lead: lastMoveAt(line, ply)!,
      line: line.plies.slice(ply, ply + 9).map((p) => p.uci),
      white: white.short,
      black: black.short,
      event,
      to: `${to}&ply=${ply + 1}`,
    },
  };
}

// ---- Names and times -------------------------------------------------------------------------------------

/** "World Rapid 2026 | Open | Boards 1-30" is an event and one of its sections. */
export function splitName(name: string): { title: string; section: string } {
  const [title = name, ...rest] = name.split(/\s*\|\s*/);
  return { title, section: rest.join(', ') };
}

const DAY = 86_400_000;
const midnight = (time: number) => new Date(time).setHours(0, 0, 0, 0);

/** "today at 17:00", "tomorrow at 9:05", "on Monday at 12:00", "on 3 January" */
export function whenIs(time: number, now = Date.now()): string {
  const days = Math.round((midnight(time) - midnight(now)) / DAY);
  const date = new Date(time);
  const clock = date.toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit' });
  if (days === 0) return `today at ${clock}`;
  if (days === 1) return `tomorrow at ${clock}`;
  if (days > 1 && days < 7) return `on ${date.toLocaleDateString('en-GB', { weekday: 'long' })} at ${clock}`;
  return `on ${date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}`;
}

/** The days a tournament takes: "5 to 6 December", "24 November to 10 December 2026". */
export function daysOf([from, to]: [number, number], now = Date.now()): string {
  const [a, b] = [new Date(from), new Date(to)];
  const year = b.getFullYear() === new Date(now).getFullYear() ? '' : ` ${b.getFullYear()}`;
  const month = (date: Date) => date.toLocaleDateString('en-GB', { month: 'long' });
  if (midnight(from) === midnight(to)) return `${b.getDate()} ${month(b)}${year}`;
  return `${a.getDate()}${month(a) === month(b) ? '' : ` ${month(a)}`} to ${b.getDate()} ${month(b)}${year}`;
}

/** Whose move it is in a game that is still on. */
export const thinking = ({ line, white, black }: TournamentGame) => (turnOf(fenAt(line, line.plies.length)) === 'white' ? white : black);
