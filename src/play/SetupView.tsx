import { ArrowLeft, BookOpen, Check, ChevronRight, Search, Shuffle, Swords } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { FULL_STRENGTH, MIN_ELO, levelFor } from '../bot/bot.ts';
import { COLOR_NAME, INITIAL_FEN, opposite, parseSanLine, type Color } from '../chess/core.ts';
import type { Book, OpeningName } from '../chess/book.ts';
import { extend, newLine } from '../chess/game.ts';
import { lessonById, type Lesson } from '../data/repertoire.ts';
import { useSettings, type Clock, type Guide, type Setup } from '../state/settings.ts';
import { MaiaProgress, useMaiaFor } from '../rivals/MaiaProgress.tsx';
import { useLibrary } from '../state/library.ts';
import { CleanRuns } from '../practice/CleanRuns.tsx';
import { opponentsIn } from '../rivals/met.ts';
import { PieceIcon } from '../ui/Board.tsx';
import { Link, Segmented, Switch, useKeys } from '../ui/bits.tsx';
import { LinePreview } from '../ui/LinePreview.tsx';
import { play } from '../ui/sound.ts';
import { count } from '../words.ts';
import { SavedGames } from './SavedGames.tsx';
import { useSaved } from './saved.ts';
import { bookKey, findOpenings, lessonsFor, loadBook, openingLabel, targetFor, type Target } from './openings.ts';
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
  const played = useSaved((s) => s.games);
  const saved = played.length;
  const unfinished = played.some(({ about }) => !about.end);
  const [hovered, setHovered] = useState<string | null>(null);

  const only = setup.openings.length === 1 ? setup.openings[0]! : null;
  const shown = hovered ?? only ?? (picking ? (setup.openings.at(-1) ?? null) : null);
  const target = useMemo(() => (shown ? targetFor(shown, book) : null), [shown, book]);
  const line = useMemo(() => {
    const moves = target ? parseSanLine(INITIAL_FEN, target.moves) : null;
    return extend(newLine(), moves?.map((m) => m.uci) ?? []);
  }, [target]);
  const side: Color =
    setup.color !== 'random' ? setup.color : target?.lesson ? opposite(target.lesson.bot) : 'white';
  const level = levelFor(setup.elo);
  const maia = useMaiaFor(setup.bot === 'person');
  const games = useLibrary((s) => s.games);
  const met = useMemo(() => opponentsIn(games).length, [games]);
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
        <LinePreview line={line} orientation={side} label="Opening preview"><span className="done">The board is set.</span></LinePreview>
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
              {unfinished && (
                <section className="continue">
                  <header className="section-head">
                    <h2>Continue</h2>
                    {saved > 1 && <button className="text-link" onClick={() => setBrowsing(true)}>All {saved} games</button>}
                  </header>
                  <SavedGames unfinished limit={1} />
                </section>
              )}
              <header className="section-head">
                <h1>New game</h1>
                {!unfinished && saved > 0 && <button className="text-link" onClick={() => setBrowsing(true)}>Your games</button>}
              </header>

              <fieldset>
                <legend>You play</legend>
                <div className="sides">
                  {(['white', 'random', 'black'] as const).map((color) => (
                    <label key={color} className={setup.color === color ? 'on' : ''}>
                      <input type="radio" name="side" checked={setup.color === color} onChange={() => chooseColor(color)} />
                      {color === 'random' ? <Shuffle aria-hidden /> : <PieceIcon role="king" color={color} />}
                      <span>{color === 'random' ? 'Either' : COLOR_NAME[color]}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <fieldset>
                <legend>Opening</legend>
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
                        ? 'Choose one to learn, move by move'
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
                <Segmented
                  label="Kind of opponent"
                  value={setup.bot}
                  onChange={(bot) => changeSetup({ bot })}
                  options={[
                    { value: 'stockfish', label: 'Stockfish' },
                    { value: 'person', label: 'Like a person' },
                  ]}
                />
                {setup.bot === 'person' ? (
                  <>
                    <div className="level">
                      <strong>{setup.rating}</strong>
                      <span>on chess.com</span>
                    </div>
                    <Strength label="Rating" min={300} max={2400} step={50} value={setup.rating} said={`${setup.rating} on chess.com`} onChange={(rating) => changeSetup({ rating })} />
                    <p className="hint">Maia learned from millions of games between people. It plays the moves players with this rating choose, good and bad.</p>
                    <MaiaProgress maia={maia} />
                  </>
                ) : (
                  <>
                    <div className="level">
                      <strong>{level.name}</strong>
                      <span>{setup.elo >= FULL_STRENGTH ? 'no limits' : `about ${setup.elo}`}</span>
                    </div>
                    <Strength label="Strength" min={MIN_ELO} max={FULL_STRENGTH} step={100} value={setup.elo} said={`${level.name}, about ${setup.elo}`} onChange={(elo) => changeSetup({ elo })} />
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
                  </>
                )}
                <Link to="/rivals" className="choice">
                  <Swords aria-hidden />
                  <span>
                    <strong>Rematch someone from chess.com</strong>
                    <small>{met ? `${met === 1 ? 'The person' : `One of the ${met} people`} you met there, or anybody else` : 'Their openings, their level, their habits'}</small>
                  </span>
                  <ChevronRight aria-hidden />
                </Link>
              </fieldset>

              <TimeChoice />

              <Switch checked={setup.alarm} onChange={(alarm) => changeSetup({ alarm })}>
                <strong>Blunder alarm</strong>
                <small>Stops you before the bot replies to a bad mistake</small>
              </Switch>
            </div>
            <div className="panel-foot">
              <button className="button primary big" onClick={begin} disabled={(setup.openings.some((k) => k.startsWith('book:')) && !book) || (setup.bot === 'person' && !maia.ready)}>
                Start game
              </button>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}

function Strength({ label, said, onChange, ...range }: { label: string; said: string; min: number; max: number; step: number; value: number; onChange: (value: number) => void }) {
  return (
    <input
      type="range"
      aria-label={label}
      aria-valuetext={said}
      {...range}
      onChange={(event) => onChange(Number(event.target.value))}
      style={{ '--fill': `${((range.value - range.min) / (range.max - range.min)) * 100}%` } as React.CSSProperties}
    />
  );
}

export function TimeChoice() {
  const { clock } = useSettings((s) => s.settings.setup);
  const changeSetup = useSettings((s) => s.changeSetup);
  return (
    <fieldset>
      <legend>Time</legend>
      <Segmented
        label="Time"
        value={CLOCKS.find((c) => c.clock?.initial === clock?.initial && c.clock?.increment === clock?.increment)?.value ?? 'none'}
        onChange={(value) => changeSetup({ clock: CLOCKS.find((c) => c.value === value)!.clock })}
        options={CLOCKS.map(({ value, label }) => ({ value, label }))}
      />
      <p className="hint">
        {!clock ? 'Think as long as you like.' : `${clock.initial / 60} minutes each for the whole game${clock.increment ? `, and ${clock.increment} seconds more after every move` : ''}.`}
      </p>
    </fieldset>
  );
}

function Known({ id }: { id: string }) {
  const progress = useSettings((s) => s.openings[id]);
  return progress && <CleanRuns clean={progress.clean} />;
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
  const search = findOpenings(query, lessons, all);
  const visible: readonly Lesson[] = search?.lessons ?? lessons;
  const groups = [...new Set(visible.map((l) => l.group))];
  const found = search?.book ?? [];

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
  const use = useRef<HTMLButtonElement>(null);
  useKeys((event) => event.key === 'Escape' && onDone());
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
          onKeyDown={(event) => {
            // With something in the field, the browser clears it first.
            if (event.key === 'Escape' && !query) return onDone();
            const first = event.key === 'Enter' && search && (visible[0]?.id ?? (found[0] && bookKey(found[0].name)));
            if (!first) return;
            // The first one found is chosen, and the next press goes on with it.
            if (!setup.openings.includes(first)) toggle(first);
            use.current?.focus();
          }}
          placeholder="A name, or moves such as e4 e5 Nf3"
          aria-label="Search openings"
        />
      </label>
      <div className="panel-scroll openings">
        {!search && (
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
        {search && (found.length > 0 || !visible.length) && (
          <section>
            <h2>Full opening book</h2>
            {found.length ? (
              <ul>{found.map((o) => row(bookKey(o.name), o.name, `${count(Math.ceil(o.line.length / 2), 'move')} long`))}</ul>
            ) : (
              <p className="hint">{book ? 'Nothing by that name. Try a shorter word, such as “gambit”, or the first moves.' : 'Loading the book…'}</p>
            )}
          </section>
        )}
      </div>
      <div className="panel-foot">
        <button ref={use} className="button primary big" onClick={onDone}>
          {setup.openings.length === 0 ? 'Any opening' : setup.openings.length === 1 ? 'Use this opening' : `Use these ${setup.openings.length}`}
        </button>
      </div>
    </>
  );
}
