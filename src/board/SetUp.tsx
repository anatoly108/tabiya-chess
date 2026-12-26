import { ArrowLeft, Eraser, Hand } from 'lucide-react';
import { useRef, useState } from 'react';
import { INITIAL_FEN, problemWith, turnOf, type Color, type Role } from '../chess/core.ts';
import { PieceIcon } from '../ui/Board.tsx';
import { Segmented } from '../ui/bits.tsx';
import { TOUCH } from '../ui/touch.ts';
import { EditBoard, type EditHandle, type Tool } from './EditBoard.tsx';
import { fenOfSetup, wholeFen } from './lines.ts';

const ROLES: Role[] = ['king', 'queen', 'rook', 'bishop', 'knight', 'pawn'];
const EMPTY = '8/8/8/8/8/8/8/8';
const placementOf = (fen: string) => fen.split(' ')[0]!;

/** Puts any position on the board: from a video, a book, or one's head. */
export function SetUp({ fen, orientation, onDone, onCancel }: { fen: string; orientation: Color; onDone: (fen: string) => void; onCancel: () => void }) {
  const [placement, setPlacement] = useState(placementOf(fen));
  const [turn, setTurn] = useState<Color>(turnOf(fen));
  const [tool, setTool] = useState<Tool>(null);
  const [typed, setTyped] = useState<string | null>(null);
  const editor = useRef<EditHandle>(null);
  const made = fenOfSetup(placement, turn);
  // What was typed or handed in may know more than the pieces show, such as who may still castle.
  const known = typed ? wholeFen(typed) : fen;
  const position = placementOf(known) === placement && turnOf(known) === turn && !problemWith(known) ? known : made;
  const problem = problemWith(position);
  const change = (next: string) => {
    setPlacement(next);
    setTyped(null);
  };
  /** A new position has nothing to do with whose move it was in the one before. */
  const begin = (next: string) => {
    change(next);
    setTurn('white');
  };
  const type = (text: string) => {
    setTyped(text);
    const whole = wholeFen(text);
    if (!/^(?:[pnbrqk1-8]+\/){7}[pnbrqk1-8]+$/i.test(placementOf(whole))) return;
    setPlacement(placementOf(whole));
    setTurn(turnOf(whole));
  };
  const chosen = (color: Color, role: Role) => tool !== null && tool !== 'bin' && tool.color === color && tool.role === role;

  return (
    <div className="stage">
      <section className="table">
        <div className="table-in alone">
          <EditBoard ref={editor} placement={placement} orientation={orientation} tool={tool} onChange={change} />
        </div>
      </section>
      <aside className="panel">
        <header className="panel-head">
          <button className="icon-button" onClick={onCancel}><ArrowLeft aria-label="Back" /></button>
          <h1>Set up a position</h1>
        </header>
        <div className="panel-scroll set-up">
          <p>
            {TOUCH
              ? 'Tap a piece here, then every square it stands on. With Move you can drag the pieces on the board, and off it to take them away.'
              : 'Drag the pieces where they belong, and off the board to take them away. Or choose a piece and click on every square it stands on.'}
          </p>
          <div className="tray" role="radiogroup" aria-label="What a click on the board does">
            <div>
              <button role="radio" aria-checked={tool === null} onClick={() => setTool(null)}><Hand aria-hidden /><span>Move</span></button>
              <button role="radio" aria-checked={tool === 'bin'} onClick={() => setTool('bin')}><Eraser aria-hidden /><span>Remove</span></button>
            </div>
            {(['white', 'black'] as const).map((color) => (
              <div key={color}>
                {ROLES.map((role) => (
                  <button
                    key={role}
                    role="radio"
                    aria-checked={chosen(color, role)}
                    aria-label={`${color} ${role}`}
                    onMouseDown={(event) => event.button === 0 && editor.current!.drag({ color, role }, event.nativeEvent)}
                    onClick={() => setTool(chosen(color, role) ? null : { color, role })}
                  >
                    <PieceIcon role={role} color={color} />
                  </button>
                ))}
              </div>
            ))}
          </div>
          <div className="row">
            <button className="button" onClick={() => begin(EMPTY)}>Empty board</button>
            <button className="button" onClick={() => begin(placementOf(INITIAL_FEN))}>All pieces</button>
          </div>
          <fieldset>
            <legend>Whose move is it?</legend>
            <Segmented<Color> label="Whose move is it?" value={turn} onChange={(value) => { setTurn(value); setTyped(null); }} options={[{ value: 'white', label: 'White' }, { value: 'black', label: 'Black' }]} />
          </fieldset>
          <label className="fen">
            <span>The same as text (FEN)</span>
            <input value={typed ?? position} onChange={(event) => type(event.target.value)} spellCheck={false} aria-label="Position as text" />
          </label>
        </div>
        <div className="panel-foot">
          {problem && <p className="hint" role="status">{problem}</p>}
          <button className="button primary big" disabled={problem !== null} onClick={() => onDone(position)}>Use this position</button>
        </div>
      </aside>
    </div>
  );
}
