// The words of chess, each with an example on the board.
import { ArrowLeft, Dumbbell } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { INITIAL_FEN } from '../chess/core.ts';
import { TERM_GROUPS, type Example, type Term } from '../data/terms.ts';
import { usePicture } from '../look/LookCard.tsx';
import type { Mark } from '../look/pictures.ts';
import { useChoice } from '../state/router.ts';
import { Board } from '../ui/Board.tsx';
import { Link, useKeys } from '../ui/bits.tsx';
import { LABELS, Glyph } from '../ui/labels.tsx';
import { letGo } from '../ui/letGo.ts';
import { MiniBoard } from '../ui/MiniBoard.tsx';
import { Say, usePointed } from '../ui/MoveName.tsx';
import { Movie, explanationOf } from '../ui/TermCard.tsx';
import { showTask } from '../ui/touch.ts';
import { scenesOf, useScene } from '../ui/useScene.ts';
import type { Label } from '../review/analyse.ts';

const MARKS: Term[] = (Object.keys(LABELS) as Label[]).reverse().map((label) => explanationOf(`label-${label}`)!);
const GROUPS = [...TERM_GROUPS, { name: 'What a move was worth', terms: MARKS }];
const WORDS = GROUPS.flatMap((group) => group.terms);
export const WORDS_WITH_PICTURES = WORDS.filter((term) => term.show);
/** Signs and numbers have no picture of their own. */
const NOTHING: Example = { fen: INITIAL_FEN };

/** One word at a time on the board, and all of them next to it. Pointing at one is enough to see it. */
export function WordsPage() {
  const [chosen, choose] = useChoice('word');
  const [over, setOver] = useState<string | null>(null);
  const at = Math.max(0, WORDS.findIndex(({ id }) => id === (over ?? chosen)));
  const word = WORDS[at]!;
  const { fen, move, arrows, lit } = useScene(word.show ?? NOTHING);
  usePicture(fen, useMemo(() => ({ squares: Object.fromEntries(lit.map((square): [string, Mark] => [square, 'spot'])), shapes: [] }), [lit]));
  const spot = usePointed((s) => s.spot);
  const list = useRef<HTMLDivElement>(null);
  useKeys((event) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    setOver(null);
    choose(WORDS[(at + step + WORDS.length) % WORDS.length]!.id);
  });
  useEffect(() => {
    const box = list.current!;
    // On a phone the list does not scroll by itself, and what it is about is further up.
    if (box.scrollHeight > box.clientHeight) box.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
    else showTask();
  }, [chosen]);

  return (
    <div className="stage">
      <section className="table">
        <div className="table-in alone">
          <Board
            fen={fen}
            orientation="white"
            lastMove={move}
            shapes={spot ? [] : arrows.map((arrow) => ({ from: arrow.slice(0, 2), to: arrow.slice(2), kind: 'threat' }))}
            label={`An example of: ${word.name}`}
          />
        </div>
      </section>
      <aside className="panel">
        <header className="panel-head">
          <Link to="/learn" className="icon-button"><ArrowLeft aria-label="Back" /></Link>
          <h1>Chess words</h1>
        </header>
        <div className="card word" aria-live="polite">
          <h2>
            {word.id.startsWith('label-') && <Glyph label={word.id.slice(6) as Label} />}
            <span>{word.name}</span>
            {word.to && <Link to={word.to} className="button"><Dumbbell aria-hidden /> Practise it</Link>}
          </h2>
          <p><Say said={word.text} seen={[word.id]} /></p>
        </div>
        <div className="panel-scroll" ref={list}>
          {GROUPS.map(({ name, terms }) => (
            <section key={name}>
              <h3>{name}</h3>
              <div className="chips">
                {terms.map(({ id, name }) => (
                  <button
                    key={id}
                    className={`chip${id === over ? ' over' : ''}`}
                    aria-current={id === (chosen ?? WORDS[0]!.id) || undefined}
                    onPointerEnter={(event) => event.pointerType !== 'touch' && setOver(id)}
                    onPointerLeave={() => setOver(null)}
                    onClick={(event) => { choose(id); letGo(event); }}
                  >
                    {name}
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      </aside>
    </div>
  );
}

/** The picture of a word. It plays itself while it is being pointed at. */
export function WordTile({ word }: { word: Term }) {
  const [pointed, setPointed] = useState(false);
  const { fen, arrows, lit } = useMemo(() => {
    const scenes = scenesOf(word.show!);
    return scenes.find((scene) => scene.arrows.length + scene.lit.length > 0) ?? scenes.at(-1)!;
  }, [word]);
  return (
    <Link to={`/learn/words?word=${word.id}`} className="tile" onPointing={setPointed}>
      {pointed ? <Movie example={word.show!} /> : <MiniBoard fen={fen} orientation="white" arrows={arrows} lit={lit} />}
      <span>
        <strong>{word.name}</strong>
        <small className="tile-about">{word.text}</small>
      </span>
    </Link>
  );
}
