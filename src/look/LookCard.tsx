import { Crown, Eye, Grid2x2, Hand, ShieldOff, Siren, StepForward } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { COLOR_NAME, fenOf, opposite, positionFromFen, turnOf } from '../chess/core.ts';
import { describeLine } from '../chess/describe.ts';
import { passMove, scan, type Previous, type Scan } from '../chess/tactics.ts';
import { liveEngine } from '../engine/browser.ts';
import type { EngineLine } from '../engine/uci.ts';
import { playedOut, pointing } from '../review/explain.ts';
import { leadOf, mateFor, toWhite } from '../review/score.ts';
import { useSettings } from '../state/settings.ts';
import type { Shape } from '../ui/Board.tsx';
import { letGo } from '../ui/letGo.ts';
import { MoveName, Say, usePointed, type Said } from '../ui/MoveName.tsx';
import { TOUCH, showBoard, showInPanel } from '../ui/touch.ts';
import { changePicture, comesTo, controlPicture, kingPicture, loosePicture, pointAt, type Eyes, type Picture, type Row } from './pictures.ts';
import { useLook } from './store.ts';

const LENSES = [
  { id: 'scan', name: 'Checks first', about: 'Every check, capture and threat there is', icon: Eye },
  { id: 'threat', name: 'Threat', about: 'What the other side wants to do next', icon: Siren },
  { id: 'loose', name: 'Loose', about: 'What can be taken, and what nobody protects', icon: ShieldOff },
  { id: 'control', name: 'Control', about: 'Which side has a grip on each square', icon: Grid2x2 },
  { id: 'change', name: 'Last move', about: 'What the last move changed', icon: StepForward },
  { id: 'king', name: 'Kings', about: 'Where the kings can still go', icon: Crown },
] as const;
export type Lens = (typeof LENSES)[number]['id'];

const NOTHING: Picture = { title: null, rows: [], squares: {}, shapes: [] };

function draw(lens: Lens, fen: string, last: Previous, user: Eyes): Picture {
  switch (lens) {
    case 'loose':
      return loosePicture(fen, user);
    case 'control':
      return controlPicture(fen, user);
    case 'king':
      return kingPicture(fen, user);
    case 'change':
      return last ? changePicture(last.fen, last.uci, user) : { ...NOTHING, rows: [{ said: ['No move has been made yet.'] }] };
    default:
      return NOTHING;
  }
}

/** Shows a picture on the board for as long as the component that asks for it is there. The one before it comes back after that. */
export function usePicture(fen: string, { squares, shapes }: Pick<Picture, 'squares' | 'shapes'>) {
  const id = useId();
  useEffect(() => {
    useLook.setState(({ pictures }) => ({ pictures: [...pictures.filter((p) => p.id !== id), { id, fen, squares, shapes }] }));
  }, [id, fen, squares, shapes]);
  useEffect(() => () => useLook.setState(({ pictures }) => ({ pictures: pictures.filter((p) => p.id !== id) })), [id]);
}

/** What is going on where the pointer is on the board, or else on the square that is held. */
export function usePointAt(fen: string, user: Eyes, quiet = false): Picture | null {
  const at = useLook((s) => s.at);
  useEffect(() => {
    useLook.setState({ watching: true });
    return () => useLook.setState({ watching: false, at: null, held: null });
  }, []);
  // What was pointed at has moved on together with the position.
  useEffect(() => useLook.setState({ at: null, held: null }), [fen]);
  return useMemo(() => (at ? pointAt(fen, at, user, quiet) : null), [fen, at, user, quiet]);
}

/** The ways to look that would give the answer of an exercise away. */
const ANSWERS: Lens[] = ['threat', 'loose'];

/**
 * Different ways to look at the position on the board. Whatever is chosen, pointing at a piece or a
 * square on the board says what is going on there. During an exercise it is `quiet`: it shows what
 * there is, and leaves it to the user to say what is good.
 */
export function LookCard({
  fen,
  user,
  last,
  quiet = false,
  onMove,
}: {
  fen: string;
  user: Eyes;
  last: Previous;
  quiet?: boolean;
  /** During an exercise a tap on the board only tells something. This makes it a board to play on again. */
  onMove?: (() => void) | undefined;
}) {
  const chosen = useSettings((s) => s.settings.lens);
  const change = useSettings((s) => s.change);
  const lenses = LENSES.filter(({ id }) => !quiet || !ANSWERS.includes(id));
  const lens = lenses.some(({ id }) => id === chosen) ? chosen : lenses[0]!.id;
  const piece = usePointAt(fen, user, quiet);
  const pointed = usePointed((s) => s.move);
  const [arrows, setArrows] = useState<Shape[]>([]);
  useEffect(() => setArrows([]), [fen, lens]);

  const whole = useMemo(() => draw(lens, fen, last, user), [lens, fen, last, user]);
  // While a move is being tried out, the overview is of the position after it.
  const shown = pointed?.after ?? fen;
  const drawn = useMemo(
    () => (shown === fen ? (piece ?? { ...whole, shapes: [...whole.shapes, ...arrows] }) : piece || lens === 'change' ? NOTHING : draw(lens, shown, null, user)),
    [piece, whole, arrows, shown, fen, lens, user],
  );
  usePicture(shown, drawn);
  // On a phone the page may be scrolled down to the button that opened it, which stays in its place first.
  const card = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const drawn = requestAnimationFrame(() => {
      showBoard();
      showInPanel(card.current);
    });
    return () => cancelAnimationFrame(drawn);
  }, []);
  useEffect(() => {
    if (piece) showInPanel(text.current);
  }, [piece]);
  /** What is chosen here is drawn on the board, instead of what there was to see about a piece. */
  const choose = (id: Lens) => {
    useLook.setState({ at: null, held: null });
    change({ lens: id });
    showBoard();
  };

  return (
    <div className={`card look${onMove ? ' reading' : ''}`} ref={card}>
      <div className="lenses" role="radiogroup" aria-label="Ways to look">
        {lenses.map(({ id, name, about, icon: Icon }) => (
          <label key={id} className={lens === id ? 'on' : ''} title={about}>
            <input type="radio" name="lens" checked={lens === id} onChange={() => choose(id)} onClick={letGo} />
            <Icon aria-hidden />
            <span>{name}</span>
          </label>
        ))}
      </div>
      <div className="look-text" ref={text}>
        {piece ? (
          <Rows picture={piece} />
        ) : lens === 'scan' ? (
          <ScanRows fen={fen} user={user} quiet={quiet} onShow={setArrows} />
        ) : lens === 'threat' ? (
          <Threat fen={fen} user={user} last={last} onShow={setArrows} />
        ) : (
          <Rows picture={whole} />
        )}
      </div>
      {onMove && <button className="button" onClick={() => { onMove(); showBoard(); }}><Hand aria-hidden /> Make my move</button>}
      <p className="hint">
        {!TOUCH ? 'Point at any piece or square on the board. A click keeps it here, so that you can point at the words.'
          : `Tap any piece or square on the board, or a word here. ${quiet ? 'Nothing is moved while you look.' : 'A second tap lets go of it.'}`}
      </p>
    </div>
  );
}

export const Rows = ({ picture: { title, rows } }: { picture: Pick<Picture, 'title' | 'rows'> }) => (
  <>
    {title && <h3><Say said={title} /></h3>}
    <ul className="look-rows">
      {rows.map(({ tone, said }: Row, i) => (
        <li key={i}>
          <i className={`tone ${tone ?? ''}`} aria-hidden />
          <p><Say said={said} /></p>
        </li>
      ))}
    </ul>
  </>
);


/** Checks, captures, attacks: the scan worth doing before every move. */
function ScanRows({ fen, user, quiet, onShow }: { fen: string; user: Eyes; quiet: boolean; onShow: (shapes: Shape[]) => void }) {
  const pos = useMemo(() => positionFromFen(fen), [fen]);
  const first = user ?? pos.turn;
  // Nobody can skip a turn while in check, so there is nothing to scan for the other side then.
  const checked = pos.isCheck() && !pos.isEnd();
  const sides = useMemo(
    () =>
      [first, opposite(first)].map((side) => {
        const view = pos.turn === side ? pos : passMove(pos);
        return view && { fen: fenOf(view), ...scan(view) };
      }),
    [pos, first],
  );
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => setOpen(null), [fen]);

  const kinds: { id: keyof Scan; one: string; many: string }[] = [
    { id: 'checks', one: 'check', many: 'checks' },
    { id: 'captures', one: 'capture', many: 'captures' },
    { id: 'attacks', one: 'attack', many: 'attacks' },
  ];
  const [side, kind] = (open ?? ' ').split(' ') as [string, keyof Scan];
  const group = open ? sides[Number(side)] : null;
  return (
    <>
      {checked && (
        <p>
          {user === null ? `${COLOR_NAME[pos.turn]} is in check and has to answer it.`
            : pos.turn === user ? 'You are in check. Move the king, block, or take the attacker.'
            : 'They are in check and have to answer it.'}
        </p>
      )}
      {sides.map(
        (found, i) =>
          found && (
            <div key={i} className="look-row" role="group" aria-label={user === null ? `The options of ${COLOR_NAME[i ? opposite(first) : first]}` : i ? 'Their options' : 'Your options'}>
              <span>{user === null ? COLOR_NAME[i ? opposite(first) : first] : i ? 'Them' : 'You'}</span>
              {kinds.map(({ id, one, many }) => {
                const moves = found[id];
                const key = `${i} ${id}`;
                return (
                  <button
                    key={id}
                    className={open === key ? 'on' : ''}
                    aria-pressed={open === key}
                    disabled={!moves.length}
                    onClick={() => {
                      setOpen(open === key ? null : key);
                      showBoard();
                      onShow(open === key ? [] : moves.map(({ from, to }) => ({ from, to, kind: i ? 'threat' : 'hint' })));
                    }}
                  >
                    <b>{moves.length}</b> {moves.length === 1 ? one : many}
                  </button>
                );
              })}
            </div>
          ),
      )}
      {group && (
        <ul className={`look-moves${quiet ? ' names' : ''}`}>
          {group[kind].map((option) => (
            <li key={option.uci}>
              <MoveName move={{ fen: group.fen, uci: option.uci, kind: side === '1' ? 'threat' : 'hint' }} />
              {!quiet && <small><Say said={comesTo(group.fen, option, user)} /></small>}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

type Found = { fen: string; line: string[]; mate: number | null; lead: number };

/** What the opponent would like to do, found by letting them move now. */
function Threat({ fen, user: eyes, last, onShow }: { fen: string; user: Eyes; last: Previous; onShow: (shapes: Shape[]) => void }) {
  const user = eyes ?? turnOf(fen);
  const pos = useMemo(() => positionFromFen(fen), [fen]);
  const seen = useMemo(() => (pos.turn === user ? passMove(pos) : pos), [pos, user]);
  const view = useMemo(() => (seen && !seen.isEnd() ? fenOf(seen) : null), [seen]);
  const [found, setFound] = useState<Found | 'failed' | null>(null);

  useEffect(() => {
    if (!view) return;
    const abort = new AbortController();
    let shown: string | undefined;
    const show = ({ pv, score }: EngineLine) => {
      shown = pv[0]!;
      const [side, white] = [turnOf(view), toWhite(score, turnOf(view))];
      setFound({ fen: view, line: pv, mate: mateFor(white, side), lead: leadOf(white, side) });
      onShow([{ from: shown.slice(0, 2), to: shown.slice(2, 4), kind: 'threat' }]);
    };
    liveEngine
      .search({
        fen: view,
        limit: { nodes: 700_000 },
        signal: abort.signal,
        // The first good look is shown at once. After that only another move is news.
        onUpdate: ([first]) => !abort.signal.aborted && first?.pv[0] && first.depth >= 9 && first.pv[0] !== shown && show(first),
      })
      .then(({ lines: [first] }) => !abort.signal.aborted && first?.pv[0] && show(first))
      .catch(() => !abort.signal.aborted && setFound('failed'));
    return () => abort.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  let text: ReactNode;
  const [them, you] = eyes === null ? [COLOR_NAME[opposite(user)], COLOR_NAME[user]] : ['they', 'you'];
  if (!view)
    text =
      pos.isEnd() ? 'The game is over.'
      : !seen ? `${eyes === null ? `${you} is` : 'You are'} in check. That comes first.`
      : `${eyes === null ? `${them} has` : 'They have'} no move at all. Leave it so, and the game is a draw by stalemate.`;
  else if (found === 'failed') text = 'The engine did not answer. Try again in a moment.';
  else if (found?.fen !== view) text = 'Looking at what they want to do';
  else {
    const said: Said = [{ fen: view, uci: found.line[0]!, kind: 'threat' }, '. '];
    const does = pointing(view, found.line[0]!, describeLine(view, found.line, pos.turn === user ? null : last, found.lead));
    if (found.mate === 1) said.push('That would be checkmate.');
    else if (found.mate) said.push(`It leads to checkmate in ${found.mate} moves.`);
    else if (does.length) said.push(...does, ...playedOut(view, found.line, 'threat'));
    else said.push(`It threatens nothing by force. ${eyes === null ? `${you} is` : 'You are'} free to follow ${eyes === null ? 'a plan' : 'your own plan'}.`);
    const start = pos.turn === user ? `If ${them} could move now: ` : eyes === null ? `${them} would like to play ` : 'They would like to play ';
    text = <><Say said={[start]} /><Say said={said} /></>;
  }
  return <p>{text}</p>;
}
