// What a review says about the opening of a game: how it is called, and how the user plays against it.
import type { Color } from '../../shared/types.ts';
import type { Book } from '../chess/book.ts';
import { turnOf } from '../chess/core.ts';
import { epds, fenAt, lastMoveAt, type GameLine } from '../chess/game.ts';
import type { Lesson } from '../data/repertoire.ts';
import { keyFor, pageOf } from '../openings/names.ts';
import { lessonFor } from '../practice/heart.ts';
import type { Said } from '../ui/MoveName.tsx';
import type { Review } from './analyse.ts';
import { playIt, quietly, sentences, tells } from './explain.ts';
import { leadOf } from './score.ts';

export type Opening = {
  name: string;
  /** How many moves had been made when it got this name. */
  ply: number;
  /** The first turn of the user from there on. */
  turn: number;
  /** The other side chose it. Otherwise it is the user's own, and null when nobody knows who the user is. */
  against: boolean | null;
  lesson: Lesson | null;
  /** Where there is everything about it. */
  page: string;
};

/** What Black plays is called a defence, and most of the rest is White's idea. */
const BLACKS = /Defen[sc]e|Counter|Accepted|Declined|Indian (?!Attack)|Benoni|Englund/;

export function openingIn(line: GameLine, book: Book, side: Color | null): Opening | null {
  const named = book.nameOf(epds(line));
  if (!named?.ply) return null;
  const { name, ply } = named;
  const mine = side === null || turnOf(fenAt(line, ply)) === side;
  const seenFrom = side ?? 'white';
  return {
    name,
    ply,
    turn: mine ? ply : ply + 1,
    against: side && BLACKS.test(name) === (side === 'white'),
    lesson: side && lessonFor(name, side),
    page: pageOf(keyFor(name, seenFrom, book.all()), seenFrom),
  };
}

/** The first question to the coach about it. */
export function askAbout({ name, against }: Opening): string {
  const it = name.startsWith('Petrov') ? name : `the ${name}`;
  return against === null ? `What is the idea of ${it}?` : against ? `How do I play against ${it}?` : `How do I play ${it}?`;
}

/** The best answer to it in this game, and what the user did. Nothing when the game was over by then. */
export function answerTo(line: GameLine, review: Review, { ply, turn }: Pick<Opening, 'ply' | 'turn'>): Said {
  const made = line.plies[turn];
  const { line: best, score } = review.positions[turn] ?? { line: [], score: null };
  if (!made || !best[0] || !score) return [];
  const fen = fenAt(line, turn);
  const { label } = review.moves[turn]!;
  const how = ['inaccuracy', 'mistake', 'missed-chance'].includes(label) ? 'That is weaker.' : ['blunder', 'missed-mate'].includes(label) ? 'That was a mistake.' : 'That is fine too.';
  const why = tells(fen, best, lastMoveAt(line, turn), leadOf(score, turnOf(fen)));
  // The board shows the opening, and the other side may move first from there.
  const begin: Said = turn > ply ? ['After ', { ...lastMoveAt(line, turn)!, kind: 'idea' }, ' the best move is '] : ['The best move is '];
  return [
    ...sentences([...begin, { fen, uci: best[0], kind: 'best' }, '.'], why.length ? [...why, ...playIt(fen, best, 'best', 5)] : quietly(fen, best)),
    '\n',
    ...(made.uci === best[0] ? ['You played it.'] : sentences(['You played ', { fen, uci: made.uci, kind: 'played' }, '.'], how)),
  ];
}
