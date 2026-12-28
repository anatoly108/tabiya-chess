// Finds the moves in the coach's answer and works out the position each one belongs to, so
// they can be shown on the board. Anything that is not legal stays plain text.
import { attacks } from 'chessops/attacks';
import type { Position } from 'chessops/chess';
import { parseSan, makeSanAndPlay } from 'chessops/san';
import { charToRole, makeSquare, parseSquare } from 'chessops/util';
import { fenAfter, fenOf, opposite, positionFromFen, sanLine, sanOf, turnOf, uciOf, type Color } from '../chess/core.ts';

export type LinkedMove = {
  text: string;
  uci: string;
  before: string;
  after: string;
  /** How the move is reached: a starting position and every move from there, this one included. */
  from: string;
  line: string[];
  /** The move is not allowed, because this is how the king would be taken after it. The board stays as it is. */
  forbidden?: { from: string; to: string }[];
};
export type Piece = string | LinkedMove;

/** Whether a move is played from where the other one led, or later on. */
export const goesOn = (move: LinkedMove, before: LinkedMove) =>
  move.before === before.after || (move.from === before.from && before.line.every((uci, i) => move.line[i] === uci));

const MOVE = /(\d+)(\.{1,3}|…)\s?(?=[KQRBNOa-h])|\b(O-O-O|O-O|0-0-0|0-0|[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h](?:x[a-h])?[1-8](?:=[QRBN])?)([+#])?(?![A-Za-z0-9])/g;

/** Who is said to make the next move. "Your knight" does not count: it may be the one that is attacked. */
const WHO = /\b(?:(you|we)|(they|them|opponent|enemy)|(White)|(Black))\b(?!['’])|\b(?:(your)|(their|opponent['’]s)|(White['’]s)|(Black['’]s))(?: (?:best|only|next|own|natural|strongest|main))*(?: (?:move|answer|reply|response|idea|threat|check))?(?: (?:is|was|would be))?[\s,:"“]*$/gi;
/** The move goes back to the position the question is about. */
const AGAIN = /\b(?:better|best(?! (?:answer|reply|response|defence|defense))|instead|should|could have|there (?:was|is)|you (?:had|played|chose)|stronger|rather|in the game)\b/i;
/** The move answers the one before it. Within a sentence more words say so than at the start of a new one. */
const GOES_ON = /\b(?:then|go(?:es)? on|continu\w*|answer\w*|repl(?:y|ies|ied)|respon\w+|follow\w*|takes? back|recaptur\w*)\b/i;
const SAME_BREATH = /\b(?:after|comes?|next|allow\w*|lets?|runs? into|walks? into|has|have|can|could|will|would)\b/i;
/** A bare square is a pawn move after these words: "play d4". */
const PLAYED = /\b(?:why not|(?:what|how) about|play(?:s|ed|ing)?|push(?:es|ed|ing)?|repl(?:y|ies|ied)|answer(?:s|ed)?|with|after|allow(?:s|ed|ing)?|instead(?: of)?|(?:better|best|move|answer|reply|response|threat|idea) (?:is|was|would be))[\s,:"“]*$/i;
/** And it is a place after these ones, or before "pawn": "the pawn on d4". */
const PLACE = /(?:\b(?:on|to|at|from|of|for|the|an?|and|or|your|their|its|wants?|needs?|eyes?|king|queen|rook|bishop|knight|pawns?|squares?|control\w*|attack\w*|guard\w*|defend\w*|cover\w*|protect\w*|reach\w*|through|via|into|around|over|past|behind|towards?|between)|['’]s)\s*$/i;
const PLACED = /^(?:-|\s(?:pawn|square)s?\b)/i;
/** The sentence says that a move cannot be played. */
const NOT_THERE = /\b(?:can(?:not| not|['’]t)|could(?: not|n['’]t)|may not|not (?:possible|legal|allowed)|impossible|illegal|pinned|(?:in|into) check)\b/i;

/** What the words since the last move say about the next one: whose it is, and whether it goes on or goes back. */
function hintsIn(words: string, you: Color | null): { side: Color | null; order: 'on' | 'back' | null } {
  const said = words.split(/[.!?;:]\s/);
  const now = said.at(-1)!;
  const [who] = [...now.matchAll(WHO)].slice(-1);
  const [, a, b, c, d, e, f, g, h] = who ?? [];
  const side = c || g ? 'white' : d || h ? 'black' : a || e ? you : b || f ? you && opposite(you) : null;
  const order = AGAIN.test(now) ? 'back' : GOES_ON.test(now) || (said.length === 1 && SAME_BREATH.test(now)) ? 'on' : null;
  return { side, order };
}

/** A move that would be there if it did not leave the king to be taken, and what would take it. */
function forbiddenMove(pos: Position, san: string): { uci: string; forbidden: { from: string; to: string }[] } | null {
  const [, letter, file, rank, takes, square] = /^([KQRBN])?([a-h])?([1-8])?(x)?([a-h][1-8])$/.exec(san) ?? [];
  if (!square) return null;
  const { board, turn } = pos;
  const role = letter ? charToRole(letter)! : 'pawn';
  const to = parseSquare(square)!;
  if (board[turn].has(to) || (takes ? !board[opposite(turn)].has(to) : role === 'pawn')) return null;
  const able = [...board.pieces(turn, role)].filter((from) => {
    const [f, r] = makeSquare(from);
    return (!file || f === file) && (!rank || r === rank) && attacks({ color: turn, role }, from, board.occupied).has(to);
  });
  if (able.length !== 1) return null;
  const next = pos.clone();
  next.play({ from: able[0]!, to });
  const king = next.board.kingOf(turn)!;
  const by = [...next.kingAttackers(king, opposite(turn), next.board.occupied)];
  return by.length ? { uci: makeSquare(able[0]!) + square, forbidden: by.map((from) => ({ from: makeSquare(from), to: makeSquare(king) })) } : null;
}

export type Paragraph = { kind: 'remember' | 'bullet' | null; text: string };

/** An answer paragraph by paragraph, without the marks of its list items and of the line to remember. */
export const paragraphsOf = (text: string): Paragraph[] =>
  text.split(/\n+/).filter((p) => p.trim()).map((paragraph) => {
    const remember = /^\**Remember:?\**:?\s*/i.exec(paragraph);
    const bullet = /^\s*(?:[-*•]|\d+[.)])\s+(?=\S)/.exec(paragraph);
    const body = paragraph.slice((remember ?? bullet)?.[0].length ?? 0).replaceAll('**', '').replaceAll('`', '');
    // What follows "Remember:" stands on its own here. A square such as f7 keeps its small letter.
    return remember
      ? { kind: 'remember', text: body.replace(/^[a-z]+(?=[\s,])/, (word) => word[0]!.toUpperCase() + word.slice(1)) }
      : { kind: bullet ? 'bullet' : null, text: body };
  });

export type Before = {
  /** The engine's line from the position the question is about. The coach knows it, and may speak of any part of it. */
  known?: readonly string[] | undefined;
  /** What was said before in the same conversation: a question, its answer, the next question, and so on. */
  said?: readonly string[] | undefined;
};

/**
 * Reads an answer paragraph by paragraph. What one says goes on in the next, so the reader keeps
 * its place. The first of `starts` is the position the conversation is about, and `you` the side of
 * the reader.
 */
export function moveReader(starts: readonly string[], you: Color | null = null, before: Before = {}): (paragraph: string) => Piece[] {
  const read = reader(starts, you, before);
  return (paragraph) => read(paragraph);
}

/** Finds the moves in a question. */
export const readQuestion = (question: string, starts: readonly string[], you: Color | null = null, before: Before = {}): Piece[] => reader(starts, you, before)(question, true);

function reader(starts: readonly string[], you: Color | null, { known = [], said = [] }: Before): (text: string, question?: boolean) => Piece[] {
  const [root, ...others] = starts;
  /** Where the moves have led, the latest first: in this answer, and in what was said before it. */
  let reachable: string[] = [];
  let earlier: string[] = [];
  const paths = new Map<string, { from: string; line: string[] }>();
  /** Where the last move led, or null when it could not be placed. */
  let current: string | null = null;
  /** The moves the question names, each with its position. */
  let named = new Map<string, string>();
  /** What the question is about, the last position first. One such as "What if they play 14.Nd5 exd5?" is about where that leads. */
  let topic = [root!];

  /** The positions of the engine's line, each with the move that comes next. */
  const ahead = (known.length ? sanLine(root!, known) : []).map((next, i) => ({ next, fen: fenAfter(root!, known.slice(0, i)) }));
  ahead.forEach(({ fen }, i) => starts.includes(fen) || paths.set(fen, { from: root!, line: known.slice(0, i) }));

  const read = (text: string, question = false): Piece[] => {
    const out: Piece[] = [];
    let from = 0;
    let number: { value: number; black: boolean } | null = null;
    /** Where the last move or move number ended. */
    let last: number | null = null;
    let written = 0;
    const push = (piece: Piece) => {
      if (piece === '') return;
      written += (typeof piece === 'string' ? piece : piece.text).length;
      out.push(piece);
    };

    for (const match of text.matchAll(MOVE)) {
      const end = match.index + match[0].length;
      const follows: boolean = last !== null && /^[\s,]*$/.test(text.slice(last, match.index));
      if (match[1]) {
        number = { value: Number(match[1]), black: match[2] !== '.' };
        from = match.index;
        last = end;
        continue;
      }
      const plain = match[3]!.replaceAll('0', 'O');
      const san = plain + (match[4] ?? '');
      const numbered = number !== null && match.index === last;
      const words = text.slice(last ?? 0, match.index);
      // A bare square such as "e5" is a place or a pawn move, which the words before it have to tell,
      // unless it is part of a line. When they do not, it is the move the question is about or a place.
      const bare = /^[a-h][1-8]$/.test(match[3]!) && !numbered && !(follows && current);
      const played = bare && PLAYED.test(words);
      if (bare && !played && (PLACE.test(words) || PLACED.test(text.slice(end)))) {
        number = null;
        continue;
      }
      const link = (fen: string, uci: string, more: Pick<LinkedMove, 'after' | 'forbidden'>): LinkedMove => {
        const path = paths.get(fen) ?? { from: fen, line: [] };
        return { text: text.slice(numbered ? from : match.index, end), uci, before: fen, from: path.from, line: [...path.line, uci], ...more };
      };
      const fits = (pos: Position) => !numbered || (pos.fullmoves === number!.value && (pos.turn === 'black') === number!.black);
      /** A move that is said to capture or to give check has to do it. With `exact` it may not do more than it is said to. */
      const tryFrom = (fen: string, exact: boolean): LinkedMove | null => {
        const pos = positionFromFen(fen);
        const move = fits(pos) ? parseSan(pos, plain) : undefined;
        if (!move) return null;
        const uci = uciOf(pos, move);
        const real = makeSanAndPlay(pos, move);
        // Checkmate is a check as well.
        const does = (mark: string) => real.includes(mark) || (mark === '+' && real.includes('#'));
        if (['x', '+', '#'].some((mark) => (san.includes(mark) ? !does(mark) : exact && real.includes(mark)))) return null;
        return link(fen, uci, { after: fenOf(pos) });
      };
      const tryForbidden = (fen: string): LinkedMove | null => {
        const pos = positionFromFen(fen);
        const move = fits(pos) && san === plain ? forbiddenMove(pos, san) : null;
        return move && link(fen, move.uci, { after: fen, forbidden: move.forbidden });
      };
      // In "9.Qd2 Nd4" the second move only makes sense after the first, so when that one could not
      // be placed this one cannot either.
      const lost = follows && !numbered && current === null;
      const { side: whose, order } = follows || numbered ? { side: null, order: 'on' } : hintsIn(words, you);
      // What was better than a move in question is a move of the same side.
      const side = whose ?? (order === 'back' && topic.length > 1 ? turnOf(root!) : null);
      const repeated = named.get(plain);
      const near = order === 'on' ? [current, repeated, topic[0]] : order === 'back' ? [repeated, ...topic, current] : [repeated, topic[0], current];
      const places = [...new Set([...near, ...reachable, ...topic, ...earlier, ...others])].filter((fen) => typeof fen === 'string');
      const candidates = [
        ...(side ? [...places.filter((fen) => turnOf(fen) === side), ...places.filter((fen) => turnOf(fen) !== side)] : places),
        // The engine's line comes last. Without a number, only the very move that is next in it can be meant.
        ...ahead.filter(({ next }) => numbered || next === san).map(({ fen }) => fen),
      ];
      const close = candidates.filter((fen) => near.includes(fen));
      /** What cannot be played is said about the last position first. */
      const latest = [current, repeated, topic[0]].filter((fen) => typeof fen === 'string');
      const first = (from: readonly string[], find: (fen: string) => LinkedMove | null): LinkedMove | null => {
        for (const fen of lost ? [] : from) {
          const found = find(fen);
          if (found && (!bare || played || fen === repeated || (starts.includes(fen) && starts.includes(found.after)))) return found;
        }
        return null;
      };
      const legal = (from: readonly string[]) => first(from, (fen) => tryFrom(fen, true)) ?? first(from, (fen) => tryFrom(fen, false));
      /** A question often leaves out where its move belongs. When there is more than one place for it, nobody can tell. */
      const onlyOne = () => {
        const possible = candidates.filter((fen) => legal([fen]));
        return possible.length === 1 ? legal(possible) : null;
      };
      const sentence = words.split(/[.!?;:]\s/).at(-1)! + text.slice(end).split(/[.!?;:](?:\s|$)/)[0]!;
      const linked =
        (NOT_THERE.test(sentence) ? first(numbered ? candidates : latest, tryForbidden) : null) ??
        (question && !numbered ? (legal(close) ?? onlyOne()) : legal(candidates)) ??
        (numbered ? first(candidates, tryForbidden) : null);
      if (bare && !linked) {
        number = null;
        continue;
      }
      if (linked) {
        push(text.slice(written, numbered ? from : match.index));
        push(linked);
        if (!places.includes(linked.before)) reachable.unshift(linked.before);
        if (!linked.forbidden) {
          reachable.unshift(linked.after);
          if (!starts.includes(linked.after)) paths.set(linked.after, { from: linked.from, line: linked.line });
        }
      }
      current = linked && !linked.forbidden ? linked.after : null;
      number = null;
      last = end;
    }
    push(text.slice(written));
    return out;
  };

  said.forEach((text, i) => {
    const question = i % 2 === 0;
    const pieces = question ? read(text, true) : paragraphsOf(text).flatMap((paragraph) => read(paragraph.text));
    const moves = pieces.filter((piece) => typeof piece !== 'string');
    earlier = [...new Set([...reachable, ...earlier])];
    reachable = [];
    current = null;
    named = new Map(question ? moves.map(({ before, uci }) => [sanOf(before, uci).replace(/[+#]$/, ''), before]) : []);
    // One that names a few moves to choose from leads nowhere, and neither does one about the move that was played.
    const end = question && moves.every(({ before }, j) => !j || before === moves[j - 1]!.after) ? moves.at(-1)?.after : undefined;
    topic = end && !starts.includes(end) ? [end, ...moves.map(({ before }) => before).reverse(), root!] : [root!];
  });
  return read;
}
