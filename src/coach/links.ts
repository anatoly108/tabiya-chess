// Finds the moves in the coach's answer and works out the position each one belongs to, so
// they can be shown on the board. Anything that is not legal stays plain text.
import { parseSan, makeSanAndPlay } from 'chessops/san';
import { fenOf, opposite, positionFromFen, turnOf, uciOf, type Color } from '../chess/core.ts';

export type LinkedMove = {
  text: string;
  uci: string;
  before: string;
  after: string;
  /** How the move is reached: a starting position and every move from there, this one included. */
  from: string;
  line: string[];
};
export type Piece = string | LinkedMove;

const MOVE = /(\d+)(\.{1,3}|…)\s?(?=[KQRBNOa-h])|\b(O-O-O|O-O|0-0-0|0-0|[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h](?:x[a-h])?[1-8](?:=[QRBN])?)([+#])?(?![A-Za-z0-9])/g;

/** Who is said to make the next move. "Your knight" does not count: it may be the one that is attacked. */
const WHO = /\b(?:(you|we)|(they|them|opponent|enemy)|(White)|(Black))\b(?!['’])|\b(?:(your)|(their|opponent['’]s)|(White['’]s)|(Black['’]s))(?: (?:best|only|next|own|natural|strongest|main))*(?: (?:move|answer|reply|response|idea|threat|check))?(?: (?:is|was|would be))?[\s,:"“]*$/gi;
/** The move goes back to the position the question is about. */
const AGAIN = /\b(?:better|best(?! (?:answer|reply|response|defence|defense))|instead|should|could have|there (?:was|is)|you (?:had|played|chose)|stronger|rather|in the game)\b/i;
/** The move answers the one before it. Within a sentence more words say so than at the start of a new one. */
const GOES_ON = /\b(?:then|go(?:es)? on|continu\w*|answer\w*|repl(?:y|ies|ied)|respon\w+|follow\w*|takes? back|recaptur\w*)\b/i;
const SAME_BREATH = /\b(?:after|comes?|next|allow\w*|lets?|runs? into|walks? into|has|have|can|could|will|would)\b/i;
/** A bare square is a pawn move after these words: "play d4". */
const PLAYED = /\b(?:play(?:s|ed|ing)?|push(?:es|ed|ing)?|repl(?:y|ies|ied)|answer(?:s|ed)?|with|after|allow(?:s|ed|ing)?|instead(?: of)?|(?:better|best|move|answer|reply|response|threat|idea) (?:is|was|would be))[\s,:"“]*$/i;
/** And it is a place after these ones, or before "pawn": "the pawn on d4". */
const PLACE = /(?:\b(?:on|to|at|from|of|for|the|an?|and|or|your|their|its|wants?|needs?|eyes?|king|queen|rook|bishop|knight|pawns?|squares?|control\w*|attack\w*|guard\w*|defend\w*|cover\w*|protect\w*|reach\w*|through|via|into|around|over|past|behind|towards?|between)|['’]s)\s*$/i;
const PLACED = /^(?:-|\s(?:pawn|square)s?\b)/i;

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

/**
 * Reads an answer paragraph by paragraph. What one says goes on in the next, so the reader keeps
 * its place. The first of `starts` is the position the question is about, and `you` the side of the
 * reader.
 */
export function moveReader(starts: readonly string[], you: Color | null = null): (paragraph: string) => Piece[] {
  const [root, ...others] = starts;
  const reachable: string[] = [];
  const paths = new Map<string, { from: string; line: string[] }>();
  /** Where the last move led, or null when it could not be placed. */
  let current: string | null = null;

  return (text) => {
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
      const san = match[3]!.replaceAll('0', 'O') + (match[4] ?? '');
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
      /** A move that is said to capture or to give check has to do it. With `exact` it may not do more than it is said to. */
      const tryFrom = (fen: string, exact: boolean): LinkedMove | null => {
        const pos = positionFromFen(fen);
        if (numbered && (pos.fullmoves !== number!.value || (pos.turn === 'black') !== number!.black)) return null;
        const move = parseSan(pos, san.replace(/[+#]$/, ''));
        if (!move) return null;
        const uci = uciOf(pos, move);
        const real = makeSanAndPlay(pos, move);
        if (['x', '+', '#'].some((mark) => (san.includes(mark) ? !real.includes(mark) : exact && real.includes(mark)))) return null;
        const path = paths.get(fen) ?? { from: fen, line: [] };
        return {
          text: text.slice(numbered ? from : match.index, end),
          uci,
          before: fen,
          after: fenOf(pos),
          from: path.from,
          line: [...path.line, uci],
        };
      };
      // In "9.Qd2 Nd4" the second move only makes sense after the first, so when that one could not
      // be placed this one cannot either.
      const lost = follows && !numbered && current === null;
      const { side, order } = follows || numbered ? { side: null, order: 'on' } : hintsIn(words, you);
      const places = (order === 'on' ? [current, root, ...reachable, ...others] : [root, current, ...reachable, ...others]).filter((fen) => typeof fen === 'string');
      const candidates = lost ? [] : side ? [...places.filter((fen) => turnOf(fen) === side), ...places.filter((fen) => turnOf(fen) !== side)] : places;
      let linked: LinkedMove | null = null;
      for (const exact of [true, false])
        for (const fen of candidates) {
          const found: LinkedMove | null = linked ? null : tryFrom(fen, exact);
          if (found && (!bare || played || (starts.includes(found.before) && starts.includes(found.after)))) linked = found;
        }
      if (bare && !linked) {
        number = null;
        continue;
      }
      if (linked) {
        push(text.slice(written, numbered ? from : match.index));
        push(linked);
        reachable.unshift(linked.after);
        if (!starts.includes(linked.after)) paths.set(linked.after, { from: linked.from, line: linked.line });
      }
      current = linked?.after ?? null;
      number = null;
      last = end;
    }
    push(text.slice(written));
    return out;
  };
}
