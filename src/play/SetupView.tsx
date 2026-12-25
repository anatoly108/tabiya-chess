import { ArrowLeft, BookOpen, Check, ChevronRight, Search, Shuffle } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { FULL_STRENGTH, MIN_ELO, levelFor } from '../bot/bot.ts';
import { INITIAL_FEN, opposite, parseSanLine, type Color } from '../chess/core.ts';
import type { Book, OpeningName } from '../chess/book.ts';
import { extend, fenAt, newLine } from '../chess/game.ts';
import { lessonById, type Lesson } from '../data/repertoire.ts';
import { useSettings, type Clock, type Guide, type Setup } from '../state/settings.ts';
import { Board, PieceIcon } from '../ui/Board.tsx';
import { Segmented, Switch } from '../ui/bits.tsx';
import { play } from '../ui/sound.ts';
import { SavedGames } from './SavedGames.tsx';
import { useSaved } from './saved.ts';
import { bookKey, lessonsFor, loadBook, matcher, openingLabel, searchOpenings, targetFor, type Target } from './openings.ts';
import { usePlay } from './store.ts';

const CLOCKS: { value: string; label: string; clock: Clock }[] = [
  { value: 'none', label: 'No clock', clock: null },
  { value: '5', label: '5 min', clock: { initial: 300, increment: 0 } },
  { value: '10', label: '10 min', clock: { initial: 600, increment: 0 } },
  { value: '10+5', label: '10 + 5', clock: { initial: 600, increment: 5 } },
  { value: '15', label: '15 + 10', clock: { initial: 900, increment: 10 } },
];

const GUIDES: Record<Guide, { label: string; about: string }> = {
  show: { label: 'Show me', about: 'An arrow and a reason for every move of the line.' },
  test: { label: 'Test me', about: 'No arrows. If you leave the line, you get another try.' },
  off: { label: 'Just play', about: 'No help. The bot picks its own variations.' },
};

export function useBook(): Book | null {
  const [book, setBook] = useState<Book | null>(null);
  useEffect(() => {
    let live = true;
    void loadBook().then((b) => live && setBook(b));
    return () => {
      live = false;
    };
  }, []);
  return book;
}

/** Chooses the opening for this game and, with a random colour, the side that goes with it. */
export function deal(setup: Setup, book: Book | null): { target: Target | null; user?: Color } {
  const key = setup.openings[Math.floor(Math.random() * setup.openings.length)];
  const target = key ? targetFor(key, book) : null;
  return setup.color === 'random' && target?.lesson ? { target, user: opposite(target.lesson.bot) } : { target };
}

export function SetupView() {
  const { setup } = useSettings((s) => s.settings);
  const { changeSetup } = useSettings();
  const start = usePlay((s) => s.start);
  const book = useBook();
  const [picking, setPicking] = useState(false);
  const [browsing, setBrowsing] = useState(false);
  const saved = useSaved((s) => s.games.length);
  const [hovered, setHovered] = useState<string | null>(null);

  const only = setup.openings.length === 1 ? setup.openings[0]! : null;
  const shown = hovered ?? only ?? (picking ? (setup.openings.at(-1) ?? null) : null);
  const target = useMemo(() => (shown ? targetFor(shown, book) : null), [shown, book]);
  const side: Color =
    setup.color !== 'random' ? setup.color : target?.lesson ? opposite(target.lesson.bot) : 'white';
  const level = levelFor(setup.elo);
  const lesson = only ? lessonById(only) : undefined;

  const begin = () => {
    const { target: dealt, user } = deal(setup, book);
    play('start');
    start(setup, dealt, user ? { user } : {});
  };

  const chooseColor = (color: Setup['color']) => {
    // Openings belong to the side the bot plays, so they change with the colour.
    const fits = (key: string) => color === 'random' || lessonById(key)?.bot !== color;
    changeSetup({ color, openings: setup.openings.filter(fits) });
  };

  return (
    <div className="stage">
      <section className="table">
        <PreviewBoard target={target} orientation={side} />
      </section>
      <aside className="panel">
        {browsing ? (
          <>
            <header className="panel-head">
              <button className="icon-button" aria-label="Back" onClick={() => setBrowsing(false)}><ArrowLeft /></button>
              <h1>Your games</h1>
            </header>
            <div className="panel-scroll"><SavedGames /></div>
          </>
        ) : picking ? (
          <OpeningPicker setup={setup} book={book} onHover={setHovered} onDone={() => { setPicking(false); setHovered(null); }} />
        ) : (
          <>
            <div className="panel-scroll setup">
              {saved > 0 && (
                <section className="continue">
                  <header className="section-head">
                    <h2>Continue</h2>
                    {saved > 1 && <button className="text-link" onClick={() => setBrowsing(true)}>All {saved} games</button>}
                  </header>
                  <SavedGames limit={1} />
                </section>
              )}
              <h1>New game</h1>

              <fieldset>
                <legend>You play</legend>
                <div className="sides">
                  {(['white', 'random', 'black'] as const).map((color) => (
                    <label key={color} className={setup.color === color ? 'on' : ''}>
                      <input type="radio" name="side" checked={setup.color === color} onChange={() => chooseColor(color)} />
                      {color === 'random' ? <Shuffle aria-hidden /> : <PieceIcon role="king" color={color} />}
                      <span>{color === 'random' ? 'Either' : color === 'white' ? 'White' : 'Black'}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <fieldset>
                <legend>Opening your opponent plays</legend>
                <button className="choice" onClick={() => setPicking(true)}>
                  <BookOpen aria-hidden />
                  <span>
                    <strong>
                      {setup.openings.length === 0
                        ? 'Any opening'
                        : only
                          ? openingLabel(only)
                          : `One of ${setup.openings.length} openings`}
                    </strong>
                    <small>
                      {setup.openings.length === 0
                        ? 'Choose one to train against it'
                        : only
                          ? (lesson?.about ?? 'From the full opening book')
                          : setup.openings.map(openingLabel).join(', ')}
                    </small>
                  </span>
                  <ChevronRight aria-hidden />
                </button>
                {setup.openings.length > 0 && (
                  <>
                    <Segmented
                      label="Help with the opening"
                      value={setup.guide}
                      onChange={(guide) => changeSetup({ guide })}
                      options={(Object.keys(GUIDES) as Guide[]).map((value) => ({ value, label: GUIDES[value].label }))}
                    />
                    <p className="hint">{GUIDES[setup.guide].about}</p>
                  </>
                )}
              </fieldset>

              <fieldset>
                <legend>Opponent</legend>
                <div className="level">
                  <strong>{level.name}</strong>
                  <span>{setup.elo >= FULL_STRENGTH ? 'no limits' : `about ${setup.elo}`}</span>
                </div>
                <input
                  type="range"
                  aria-label="Strength"
                  aria-valuetext={`${level.name}, about ${setup.elo}`}
                  min={MIN_ELO}
                  max={FULL_STRENGTH}
                  step={100}
                  value={setup.elo}
                  onChange={(event) => changeSetup({ elo: Number(event.target.value) })}
                  style={{ '--fill': `${((setup.elo - MIN_ELO) / (FULL_STRENGTH - MIN_ELO)) * 100}%` } as React.CSSProperties}
                />
                <p className="hint">{level.about}</p>
                <Segmented
                  label="Style"
                  value={setup.style}
                  onChange={(style) => changeSetup({ style })}
                  options={[
                    { value: 'balanced', label: 'Balanced' },
                    { value: 'attacking', label: 'Attacking' },
                    { value: 'solid', label: 'Solid' },
                  ]}
                />
              </fieldset>

              <fieldset>
                <legend>Time</legend>
                <Segmented
                  label="Time"
                  value={CLOCKS.find((c) => c.clock?.initial === setup.clock?.initial && c.clock?.increment === setup.clock?.increment)?.value ?? 'none'}
                  onChange={(value) => changeSetup({ clock: CLOCKS.find((c) => c.value === value)!.clock })}
                  options={CLOCKS.map(({ value, label }) => ({ value, label }))}
                />
              </fieldset>

              <Switch checked={setup.alarm} onChange={(alarm) => changeSetup({ alarm })}>
                <strong>Blunder alarm</strong>
                <small>Stops you before the bot replies to a bad mistake</small>
              </Switch>
            </div>
            <div className="panel-foot">
              <button className="button primary big" onClick={begin} disabled={setup.openings.some((k) => k.startsWith('book:')) && !book}>
                Start game
              </button>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}

/** Plays the opening on the board, over and over, so its shape sinks in before the game. */
function PreviewBoard({ target, orientation }: { target: Target | null; orientation: Color }) {
  const line = useMemo(() => {
    const moves = target ? parseSanLine(INITIAL_FEN, target.moves) : null;
    return extend(newLine(), moves?.map((m) => m.uci) ?? []);
  }, [target]);
  const [ply, setPly] = useState(0);
  const last = line.plies.length;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => setPly(still ? last : 0), [line, still, last]);
  useEffect(() => {
    if (!last || still) return;
    const timer = setTimeout(() => setPly(ply >= last ? 0 : ply + 1), ply >= last ? 2600 : ply === 0 ? 500 : 750);
    return () => clearTimeout(timer);
  }, [ply, last, still]);

  const at = Math.min(ply, last);
  return (
    <div className="preview">
      <Board fen={fenAt(line, at)} orientation={orientation} lastMove={line.plies[at - 1]?.uci ?? null} label="Opening preview" />
      <p className="preview-line" aria-live="off">
        {target ? (
          line.plies.map((move, i) => (
            <span key={i} className={i < at ? 'done' : ''}>
              {i % 2 === 0 && <i>{i / 2 + 1}.</i>}
              {move.san}
            </span>
          ))
        ) : (
          <span className="done">The board is set.</span>
        )}
      </p>
    </div>
  );
}

function Known({ id }: { id: string }) {
  const progress = useSettings((s) => s.openings[id]);
  if (!progress) return null;
  const clean = Math.min(3, progress.clean);
  return (
    <span className="pips" title={clean === 3 ? 'You know this one' : `${clean} of 3 clean runs from memory`}>
      {[0, 1, 2].map((i) => <i key={i} className={i < clean ? 'on' : ''} />)}
    </span>
  );
}

function OpeningPicker({
  setup,
  book,
  onHover,
  onDone,
}: {
  setup: Setup;
  book: Book | null;
  onHover: (key: string | null) => void;
  onDone: () => void;
}) {
  const { changeSetup } = useSettings();
  const [query, setQuery] = useState('');
  const all = useMemo<OpeningName[]>(() => book?.all() ?? [], [book]);
  const lessons = setup.color === 'random' ? [...lessonsFor('black'), ...lessonsFor('white')] : lessonsFor(opposite(setup.color));
  const words = matcher(query);
  const visible = words ? lessons.filter((lesson: Lesson) => words(`${lesson.name} ${lesson.book.join(' ')}`)) : lessons;
  const groups = [...new Set(visible.map((l) => l.group))];
  const found = words ? searchOpenings(all, query) : [];

  const toggle = (key: string) =>
    changeSetup({
      openings: setup.openings.includes(key) ? setup.openings.filter((k) => k !== key) : [...setup.openings, key],
    });
  const row = (key: string, name: string, detail: string, extra?: React.ReactNode) => {
    const on = setup.openings.includes(key);
    return (
      <li key={key}>
        <button
          className={`opening${on ? ' on' : ''}`}
          aria-pressed={on}
          onClick={() => toggle(key)}
          onPointerEnter={() => onHover(key)}
          onPointerLeave={() => onHover(null)}
          onFocus={() => onHover(key)}
          onBlur={() => onHover(null)}
        >
          <span className="tick" aria-hidden>{on && <Check />}</span>
          <span>
            <strong>{name}</strong>
            <small>{detail}</small>
          </span>
          {extra}
        </button>
      </li>
    );
  };
  const picked = setup.openings.filter((key) => !lessonById(key) && !found.some((o) => bookKey(o.name) === key));

  return (
    <>
      <header className="panel-head">
        <button className="icon-button" aria-label="Back" onClick={onDone}><ArrowLeft /></button>
        <h1>Openings</h1>
      </header>
      <label className="search">
        <Search aria-hidden />
        <input
          type="search"
          autoFocus
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search 3,000 openings"
          aria-label="Search openings"
        />
      </label>
      <div className="panel-scroll openings">
        {!words && (
          <button className={`opening any${setup.openings.length ? '' : ' on'}`} onClick={() => changeSetup({ openings: [] })}>
            <span className="tick" aria-hidden>{!setup.openings.length && <Check />}</span>
            <span><strong>Any opening</strong><small>The bot decides</small></span>
          </button>
        )}
        {groups.map((group) => (
          <section key={group}>
            <h2>{group}</h2>
            <ul>
              {visible.filter((l) => l.group === group).map((lesson) =>
                row(
                  lesson.id,
                  lesson.name,
                  lesson.about,
                  <span className="opening-side">
                    {lesson.common === 3 && <em>Common</em>}
                    <Known id={lesson.id} />
                  </span>,
                ),
              )}
            </ul>
          </section>
        ))}
        {picked.length > 0 && (
          <section>
            <h2>Also chosen</h2>
            <ul>{picked.map((key) => row(key, openingLabel(key), 'From the full opening book'))}</ul>
          </section>
        )}
        {words && (
          <section>
            <h2>Full opening book</h2>
            {found.length ? (
              <ul>{found.map((o) => row(bookKey(o.name), o.name, `${o.eco}, ${Math.ceil(o.line.length / 2)} ${o.line.length <= 2 ? 'move' : 'moves'}`))}</ul>
            ) : (
              <p className="hint">{book ? 'Nothing by that name. Try a shorter word, such as “gambit”.' : 'Loading the book…'}</p>
            )}
          </section>
        )}
      </div>
      <div className="panel-foot">
        <button className="button primary big" onClick={onDone}>
          {setup.openings.length === 0 ? 'Any opening' : setup.openings.length === 1 ? 'Use this opening' : `Use these ${setup.openings.length}`}
        </button>
      </div>
    </>
  );
}
