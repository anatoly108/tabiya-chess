import { Copy, RotateCcw, SquarePen, Swords } from 'lucide-react';
import { useEffect, useState } from 'react';
import { INITIAL_FEN, turnOf, type Color } from '../chess/core.ts';
import { fenAt, moveLabel } from '../chess/game.ts';
import { exportPgn } from '../chess/pgn.ts';
import { PHONE } from '../phone/here.ts';
import { finished } from '../review/analyse.ts';
import { PlayOn } from '../rivals/PlayOn.tsx';
import { navigate, useRoute } from '../state/router.ts';
import { PASTE, copyText } from '../ui/bits.tsx';
import { MiniBoard } from '../ui/MiniBoard.tsx';
import { Term } from '../ui/MoveName.tsx';
import { TOUCH } from '../ui/touch.ts';
import { FreeStage } from './FreeStage.tsx';
import { freeBoard, fromLink, restored, type FreeBoard } from './lines.ts';
import { SetUp } from './SetUp.tsx';
import { bringBack, open, put, useFree } from './store.ts';

/** What was on the board before, to be brought back with a click. */
const Before = ({ boards, orientation }: { boards: FreeBoard[]; orientation: Color }) => (
  <section className="boards-before">
    <h2>What was here before</h2>
    <div className="small-boards">
      {boards.map((one, i) => (
        <button key={i} onClick={() => bringBack(one)}>
          <MiniBoard fen={fenAt(one.line, one.ply || one.line.plies.length)} orientation={orientation} />
          <small>{one.line.plies.length ? one.line.plies.slice(0, 3).map(({ san }, ply) => `${ply && ply % 2 ? '' : moveLabel(one.line, ply)}${san}`).join(' ') : 'A position'}</small>
        </button>
      ))}
    </div>
  </section>
);

/** A board to try things on: both sides move, any position can be set up, and every line is kept. */
export function BoardPage() {
  const { search } = useRoute();
  /** A position that is being put on the board by hand. */
  const [setting, setSetting] = useState<string | null>(null);
  const [flipped, setFlipped] = useState(false);
  const address = search.toString();
  // Links bring a position with them. From then on the board keeps what happens on it by itself.
  useEffect(() => {
    const wanted = fromLink(new URLSearchParams(address));
    if (!wanted) return;
    const next = restored(wanted);
    if (next) {
      open(next);
      setFlipped(turnOf(fenAt(next.line, 0)) === 'black');
      setSetting(null);
    } else setSetting(wanted.fen);
    navigate('/board', { replace: true });
  }, [address]);
  const orientation: Color = flipped ? 'black' : 'white';
  /** Each of the two begins at its top, wherever the button was on a phone. */
  const setUp = (fen: string | null) => {
    setSetting(fen);
    scrollTo(0, 0);
  };

  if (setting !== null)
    return (
      <SetUp
        key={setting}
        fen={setting}
        orientation={orientation}
        onCancel={() => setUp(null)}
        onDone={(fen) => {
          const { board } = useFree.getState();
          // The same position again keeps what was tried from it.
          if (fen === board.line.startFen) put({ ...board, ply: 0 });
          else open(freeBoard(fen));
          setUp(null);
        }}
      />
    );
  return <Free orientation={orientation} onTurn={() => setFlipped(!flipped)} onSetUp={setUp} />;
}

function Free({ orientation, onTurn, onSetUp }: { orientation: Color; onTurn: () => void; onSetUp: (fen: string) => void }) {
  const { board, before } = useFree();
  const { line, ply, others } = board;
  const [playingOn, setPlayingOn] = useState(false);
  const last = line.plies.length;
  const fresh = line.startFen === INITIAL_FEN;
  return (
    <>
      <FreeStage
        board={board}
        onBoard={put}
        orientation={orientation}
        onTurn={onTurn}
        title="Free board"
        about={fresh ? 'Move for both sides, as you like' : 'From a position of your own'}
        after={
          <button className="icon-button" title="Copy as PGN" aria-label="Copy as PGN" onClick={() => void copyText(exportPgn({ Event: 'Free board', White: 'White', Black: 'Black', Result: '*' }, line, others.map((plies) => ({ plies }))), 'PGN copied')}><Copy /></button>
        }
        begin={
          <>
            {!finished(line.startFen) && (
              <p>
                {last ? 'This is where it starts. Play something else from here, and the line you have is kept.'
                  : 'Try any idea here. Go back and play something else, and every line you tried is kept.'}
              </p>
            )}
            {!last && !PHONE && !TOUCH && <p className="hint">You can also paste a position (<Term id="fen">FEN</Term>) or a few moves, such as 1. e4 e5 2. Nf3, with {PASTE}.</p>}
            <div className="row">
              <button className="button" onClick={() => onSetUp(line.startFen)}><SquarePen aria-hidden /> Set up a position</button>
            </div>
            {before.length > 0 && <Before boards={before} orientation={orientation} />}
          </>
        }
        note="The student is trying out moves for both sides on an analysis board. This is not a game anybody played."
        tools={({ fen, turn }) => (
          <>
            <button onClick={() => onSetUp(fen)}><SquarePen aria-hidden />Set up</button>
            {!PHONE && <button onClick={() => setPlayingOn(true)} disabled={finished(fen) !== null}><Swords aria-hidden />Play on</button>}
            {turn}
            <button onClick={() => open(freeBoard())} disabled={!last && fresh}><RotateCcw aria-hidden />Start over</button>
          </>
        )}
      />
      {playingOn && <PlayOn from={{ startFen: line.startFen, plies: line.plies.slice(0, ply) }} color={turnOf(fenAt(line, ply))} opponent={null} onClose={() => setPlayingOn(false)} />}
    </>
  );
}
