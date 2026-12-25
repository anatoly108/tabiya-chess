import { Crown, Eye, Grid2x2, ShieldOff, Siren, StepForward } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { fenOf, opposite, positionFromFen, turnOf } from '../chess/core.ts';
import { describeLine, passMove, scan, type MoveFacts, type Previous, type Scan } from '../chess/tactics.ts';
import { liveEngine } from '../engine/browser.ts';
import type { EngineLine } from '../engine/uci.ts';
import { useSettings } from '../state/settings.ts';
import type { Shape } from '../ui/Board.tsx';
import { letGo } from '../ui/bits.tsx';
import { MoveName, Say, usePointed, type Said } from '../ui/MoveName.tsx';
import { changePicture, controlPicture, kingPicture, loosePicture, pointAt, type Eyes, type Picture, type Row } from './pictures.ts';
import { useLook } from './store.ts';

export const LENSES = [
  { id: 'scan', name: 'Checks first', icon: Eye },
  { id: 'threat', name: 'Threat', icon: Siren },
  { id: 'loose', name: 'Loose', icon: ShieldOff },
  { id: 'control', name: 'Control', icon: Grid2x2 },
  { id: 'change', name: 'Last move', icon: StepForward },
  { id: 'king', name: 'Kings', icon: Crown },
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

/** Shows a picture on the board for as long as the component that asks for it is there. */
export function usePicture(fen: string, { squares, shapes }: Pick<Picture, 'squares' | 'shapes'>) {
  useEffect(() => {
    useLook.setState({ picture: { fen, squares, shapes } });
  }, [fen, squares, shapes]);
  useEffect(() => () => useLook.setState({ picture: null }), []);
}

/** What is going on where the pointer is on the board. `watch` is whether to look at all. */
export function usePointAt(fen: string, user: Eyes, watch = true): Picture | null {
  const at = useLook((s) => s.at);
  const pointed = usePointed((s) => s.move);
  useEffect(() => {
    if (!watch) return;
    useLook.setState({ watching: true });
    return () => useLook.setState({ watching: false, at: null });
  }, [watch]);
  // What was pointed at has moved on together with the position.
  useEffect(() => useLook.setState({ at: null }), [fen]);
  return useMemo(() => (at && !pointed ? pointAt(fen, at, user) : null), [fen, at, user, pointed]);
}

/**
 * Different ways to look at the position on the board. Whatever is chosen, pointing at a piece or a
 * square on the board says what is going on there.
 */
export function LookCard({ fen, user, last, without = [] }: { fen: string; user: Eyes; last: Previous; without?: Lens[] }) {
  const chosen = useSettings((s) => s.settings.lens);
  const change = useSettings((s) => s.change);
  const lenses = LENSES.filter(({ id }) => !without.includes(id));
  const lens = lenses.some(({ id }) => id === chosen) ? chosen : lenses[0]!.id;
  const piece = usePointAt(fen, user);
  const pointed = usePointed((s) => s.move);
  const [arrows, setArrows] = useState<Shape[]>([]);
  useEffect(() => setArrows([]), [fen, lens]);

  const whole = useMemo(() => draw(lens, fen, last, user), [lens, fen, last, user]);
  // While a move is being tried out, the overview is of the position after it.
  const shown = pointed?.after ?? fen;
  const drawn = useMemo(
    () => piece ?? (shown === fen ? { ...whole, shapes: [...whole.shapes, ...arrows] } : lens === 'change' ? NOTHING : draw(lens, shown, null, user)),
    [piece, whole, arrows, shown, fen, lens, user],
  );
  usePicture(shown, drawn);

  return (
    <div className="card look">
      <div className="lenses" role="radiogroup" aria-label="Ways to look">
        {lenses.map(({ id, name, icon: Icon }) => (
          <label key={id} className={lens === id ? 'on' : ''}>
            <input type="radio" name="lens" checked={lens === id} onChange={() => change({ lens: id })} onClick={letGo} />
            <Icon aria-hidden />
            <span>{name}</span>
          </label>
        ))}
      </div>
      <div className="look-text">
        {piece ? (
          <Rows picture={piece} />
        ) : lens === 'scan' ? (
          <ScanRows fen={fen} user={user ?? turnOf(fen)} onShow={setArrows} />
        ) : lens === 'threat' ? (
          <Threat fen={fen} user={user ?? turnOf(fen)} onShow={setArrows} />
        ) : (
          <Rows picture={whole} />
        )}
      </div>
      <p className="hint">Point at any piece or square on the board.</p>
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
function ScanRows({ fen, user, onShow }: { fen: string; user: 'white' | 'black'; onShow: (shapes: Shape[]) => void }) {
  const pos = useMemo(() => positionFromFen(fen), [fen]);
  // Nobody can skip a turn while in check, so there is nothing to scan for the other side then.
  const checked = pos.isCheck() && !pos.isEnd() ? (pos.turn === user ? 'you' : 'them') : null;
  const sides = useMemo(
    () =>
      [user, opposite(user)].map((side) => {
        const view = pos.turn === side ? pos : passMove(pos);
        return view && { fen: fenOf(view), ...scan(view) };
      }),
    [pos, user],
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
      {checked && <p>{checked === 'you' ? 'You are in check. Move the king, block, or take the attacker.' : 'They are in check and have to answer it.'}</p>}
      {sides.map(
        (found, i) =>
          found && (
            <div key={i} className="look-row" role="group" aria-label={i ? 'Their options' : 'Your options'}>
              <span>{i ? 'Them' : 'You'}</span>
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
        <p className="look-moves">
          {group[kind].map((facts) => (
            <span key={facts.uci}><MoveName move={{ fen: group.fen, uci: facts.uci, kind: side === '1' ? 'threat' : 'hint' }} /> <small>{worthOf(facts)}</small></span>
          ))}
        </p>
      )}
    </>
  );
}

const worthOf = ({ mate, gain, capture, attacks }: MoveFacts): string =>
  mate ? 'checkmate' : gain > 0 ? 'wins material' : gain < 0 ? 'loses material' : capture ? 'even trade' : attacks[0] ? `on ${attacks[0].square}` : '';

type Found = { fen: string; line: string[]; mate: number | null };

/** What the opponent would like to do, found by letting them move now. */
function Threat({ fen, user, onShow }: { fen: string; user: 'white' | 'black'; onShow: (shapes: Shape[]) => void }) {
  const pos = useMemo(() => positionFromFen(fen), [fen]);
  const view = useMemo(() => {
    const seen = pos.turn === user ? passMove(pos) : pos;
    return seen && !seen.isEnd() ? fenOf(seen) : null;
  }, [pos, user]);
  const [found, setFound] = useState<Found | 'failed' | null>(null);

  useEffect(() => {
    if (!view) return;
    const abort = new AbortController();
    let shown: string | undefined;
    const show = ({ pv, score }: EngineLine) => {
      shown = pv[0]!;
      setFound({ fen: view, line: pv, mate: 'mate' in score && score.mate > 0 ? score.mate : null });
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
  if (!view) text = pos.isEnd() ? 'The game is over.' : 'You are in check. That comes first.';
  else if (found === 'failed') text = 'The engine did not answer. Try again in a moment.';
  else if (found?.fen !== view) text = 'Looking at what they want to do';
  else {
    const said: Said = [{ fen: view, uci: found.line[0]!, kind: 'threat' }, '. '];
    const does = describeLine(view, found.line);
    if (found.mate === 1) said.push('That would be checkmate.');
    else if (found.mate) said.push(`It leads to checkmate in ${found.mate} moves.`);
    else said.push(does ?? 'It threatens nothing by force. You are free to follow your own plan.');
    text = <><Say said={[pos.turn === user ? 'If they could move now: ' : 'They would like to play ']} /><Say said={said} /></>;
  }
  return <p>{text}</p>;
}
