import { ArrowUp, Lightbulb, Square } from 'lucide-react';
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { CoachErrorCode } from '../../shared/types.ts';
import { fenAfter, sanOf, type Color } from '../chess/core.ts';
import { termsIn } from '../data/terms.ts';
import { answersOn } from '../demo/coach.ts';
import { DEMO } from '../demo/here.ts';
import { CoachNote } from '../demo/InTheApp.tsx';
import { THREADS, liveEngine } from '../engine/browser.ts';
import { here } from '../state/router.ts';
import { Link } from '../ui/bits.tsx';
import { MoveName, Say, inSequences } from '../ui/MoveName.tsx';
import { pageInSight, scrollerOf } from '../ui/touch.ts';
import { BEST_LINE, INSTRUCTIONS, gatherFacts, questionFor, type CoachContext } from './facts.ts';
import { goesOn, moveReader, paragraphsOf, readQuestion, type Before, type LinkedMove, type Piece } from './links.ts';
import { EMPTY_THREAD, useCoach, type Topic } from './store.ts';

const ERRORS: Record<CoachErrorCode, { text: string; action: 'settings' | 'usage' | 'retry' }> = {
  connect: { text: 'Your ChatGPT sign-in has ended. Connect again to go on.', action: 'settings' },
  consent: { text: 'ChatGPT is connected, but Tabiya may not use your plan yet.', action: 'settings' },
  limit: { text: 'You have reached your ChatGPT usage limit for now.', action: 'usage' },
  ineligible: { text: 'This ChatGPT account cannot share its plan with apps.', action: 'settings' },
  model: { text: 'That model is not available on your account. Pick another one.', action: 'settings' },
  unavailable: { text: 'ChatGPT could not be reached. The coach needs the internet. Everything else here works without it.', action: 'retry' },
};

/** Facts about a position take Stockfish a moment, and the next question needs the same ones. */
const known = new Map<string, string>();
async function factsAbout(key: string, context: CoachContext, signal: AbortSignal): Promise<string> {
  const facts = known.get(key) ?? (await gatherFacts(context, liveEngine, signal, THREADS));
  known.set(key, facts);
  return facts;
}

/** Questions about a position. */
export function CoachPanel({
  threadKey,
  context,
  suggestions = [],
  onPlay,
  autoAsk = false,
}: {
  threadKey: string;
  context: CoachContext;
  suggestions?: string[];
  /** Plays the line up to a move of the answer on the board. */
  onPlay?: ((move: LinkedMove) => void) | undefined;
  /** Ask the main question right away, because the user pressed "Why?". */
  autoAsk?: boolean;
}) {
  const { fen, played, best, user } = context;
  const reading = useMemo(
    () => ({
      starts: [fen, ...(played ? [fenAfter(fen, [played])] : []), ...(best?.line[0] ? [fenAfter(fen, [best.line[0]])] : [])],
      you: user,
      known: best?.line.slice(0, BEST_LINE),
    }),
    [fen, played, best, user],
  );
  const topic: Topic = {
    instructions: INSTRUCTIONS,
    about: 'the position',
    facts: (signal) => factsAbout(`${threadKey}|${context.user}`, context, signal),
  };
  return (
    <Conversation
      threadKey={threadKey}
      topic={topic}
      questions={[questionFor(context), ...suggestions]}
      placeholder={`Why not ${played && played !== best?.line[0] ? sanOf(fen, played) : 'another move'}?`}
      showQuestion={(question, said) => <Question text={question} said={said} {...reading} onPlay={onPlay} />}
      show={(answer, said) => <Answer text={answer} said={said} {...reading} onPlay={onPlay} />}
      autoAsk={autoAsk}
    />
  );
}

/** Goes along with an answer while it is written. Its question stays in sight, as the answer is read from there. */
function follow(end: Element, wanted: boolean) {
  const panel = scrollerOf(end);
  // Where everything else scrolls with it, nobody is led to what was there before, unless they asked for it.
  if (!wanted && (!panel || panel.matches('.panel'))) return;
  const question = [...end.parentElement!.querySelectorAll('.asked')].at(-1);
  // Whoever points at a move in this answer is reading there, and it must not slide away.
  if (question?.nextElementSibling?.querySelector(':is(.move-link, .spot-link):hover')) return;
  const { top, bottom } = panel?.getBoundingClientRect() ?? pageInSight();
  const foot = panel?.querySelector('.panel-foot')?.getBoundingClientRect().height ?? 0;
  const room = question ? question.getBoundingClientRect().top - top - MARGIN : Infinity;
  const hidden = end.getBoundingClientRect().bottom + (parseFloat(getComputedStyle(end).scrollMarginBottom) || 0) + foot - bottom;
  if (hidden > 0) (panel ?? window).scrollBy(0, Math.min(hidden, room));
}
/** Above the question. */
const MARGIN = 8;

type Show = (text: string, /** Everything before it, a question and its answer in turn. */ said: string[]) => ReactNode;
const asItIs: Show = (text) => text;

/** Asking the coach about something, with everything asked about it before. */
export function Conversation({
  threadKey,
  topic,
  questions,
  placeholder,
  show,
  showQuestion = asItIs,
  autoAsk = false,
  onPage = false,
}: {
  threadKey: string;
  topic: Topic;
  /** Questions to start with. The first one is the main one. */
  questions: string[];
  placeholder: string;
  /** Draws an answer. */
  show: Show;
  showQuestion?: Show;
  autoAsk?: boolean;
  /** Part of a page instead of the panel beside the board: it grows with every answer, and can be started over. */
  onPage?: boolean;
}) {
  const { status, ask, stop, forget } = useCoach();
  const thread = useCoach((s) => s.threads[threadKey]) ?? EMPTY_THREAD;
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);
  const recorded = useMemo(() => (DEMO ? answersOn(threadKey) : null), [threadKey]);
  /** The demo only knows what was asked before. */
  const main = recorded ? recorded[0]?.question : questions[0]!;
  const connected = status?.state === 'connected';

  const send = (question: string) => {
    if (!question.trim() || thread.pending) return;
    setText('');
    void ask(threadKey, topic, question.trim());
  };

  const asked = useRef<string | null>(null);
  useEffect(() => {
    if (!autoAsk || !connected || !main || asked.current === threadKey) return;
    asked.current = threadKey;
    if (!thread.turns.length && !thread.pending) void ask(threadKey, topic, main);
  }, [autoAsk, connected, threadKey, thread, ask, topic, main]);

  const { turns, pending } = thread;
  const said = useMemo(() => turns.flatMap(({ question, answer }) => [question, answer]), [turns]);
  const part = (all: string[], i: number) => {
    const [text, before] = [all[i]!, all.slice(0, i)];
    return i % 2 ? <Fragment key={i}>{show(text, before)}</Fragment> : <p key={i} className="asked">{showQuestion(text, before)}</p>;
  };
  // It stays as it is while the next answer is being written.
  const soFar = useMemo(() => said.map((_, i) => part(said, i)), [said, show, showQuestion]);
  // The next one is written where it will stay. A move that is pointed at would be gone if another text took its place in the end.
  const all = pending ? [...said, pending.question, ...(pending.text ? [pending.text] : [])] : said;

  const writing = pending !== null;
  /** How many answers there were when this conversation came up. */
  const before = useMemo(() => turns.length, [threadKey]);
  useEffect(() => {
    // Without an account there is no answer to follow.
    if (end.current) follow(end.current, writing || autoAsk || (!onPage && turns.length > before));
  }, [pending?.text, turns.length, onPage, writing, autoAsk, before]);

  if (status && !connected)
    return (
      <div className="coach-connect">
        <Lightbulb aria-hidden />
        <h3>Ask why, in your own words</h3>
        <p>Connect your ChatGPT account and a coach explains any move. It uses your own plan.</p>
        <ConnectButton consent={status.state === 'consent_required'} />
        {status.email && <ConnectButton switchAccount />}
      </div>
    );

  const error = thread.error ? ERRORS[thread.error] : null;
  const offered = pending || error ? [] : recorded ? recorded.map(({ question }) => question).filter((question) => !said.includes(question)) : turns.length ? [] : questions;
  return (
    <div className={`coach${onPage ? ' on-page' : ''}`}>
      <div className="coach-thread" aria-live="polite">
        {all.map((_, i) => soFar[i] ?? part(all, i))}
        {pending && !pending.text && (
          <p className="coach-stage">
            <span className="dots"><i /><i /><i /></span>
            {pending.stage === 'engine' ? 'Checking every move with Stockfish' : 'Thinking it through'}
          </p>
        )}
        {error && thread.failed && <p className="asked">{showQuestion(thread.failed, said)}</p>}
        {error && (
          <div className="coach-error" role="alert">
            <p>{error.text}</p>
            {error.action === 'usage' ? (
              <a className="button" href="https://chatgpt.com/settings/usage" target="_blank" rel="noreferrer">Manage usage</a>
            ) : error.action === 'settings' ? (
              <Link className="button" to="/settings">Open settings</Link>
            ) : (
              <button className="button" onClick={() => send(thread.failed ?? main ?? '')}>Try again</button>
            )}
          </div>
        )}
        {offered.length > 0 && (
          <div className="suggestions">
            {offered.map((question) => (
              <button key={question} onClick={() => send(question)}>{question}</button>
            ))}
          </div>
        )}
        <div ref={end} />
      </div>
      {DEMO && recorded ? (
        <CoachNote list={recorded} />
      ) : (
        <>
          <form
            className="coach-input"
            onSubmit={(event) => {
              event.preventDefault();
              send(text);
            }}
          >
            <input
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder={turns.length ? 'Ask a follow-up' : placeholder}
              aria-label="Your question"
            />
            {pending ? (
              <button type="button" aria-label="Stop" onClick={() => stop(threadKey)}><Square /></button>
            ) : (
              <button aria-label="Send question" disabled={!text.trim()}><ArrowUp /></button>
            )}
          </form>
          <p className="model-note">
            <ModelNote />
            {onPage && turns.length > 0 && !writing && <> <button className="text-link" onClick={() => forget(threadKey)}>Start over</button></>}
          </p>
        </>
      )}
    </div>
  );
}

function ModelNote() {
  const { models } = useCoach();
  const name = models?.list.find((m) => m.slug === models.model)?.name;
  return <>Using ChatGPT plan{name ? `, ${name}, ${models!.effort} effort` : ''}. <Link to="/settings">Change</Link></>;
}

type Read = Before & {
  text: string;
  starts: string[];
  /** The side of the reader, when the text speaks to one. */
  you?: Color | null;
  onPlay?: ((move: LinkedMove) => void) | undefined;
};

/** Text about a position, in which every move, piece and square can be pointed at. */
export function Answer({ text, starts, you = null, onPlay, ...before }: Read) {
  const read = moveReader(starts, you, before);
  return (
    <Paragraphs text={text}>
      {(paragraph) => {
        const pieces = read(paragraph);
        return withMoves(pieces, onPlay, (words, i) => (
          <Say key={i} said={words} seen={pieces.slice(0, i).flatMap((earlier) => (typeof earlier === 'string' ? termsIn(earlier) : []))} />
        ));
      }}
    </Paragraphs>
  );
}

/** What was asked, in which the moves can be pointed at. */
const Question = ({ text, starts, you = null, onPlay, ...before }: Read) =>
  withMoves(readQuestion(text, starts, you, before), onPlay, (words) => words);

/** The words and the moves of a text. Those that follow one another belong together, whatever is said between them. */
function withMoves(pieces: Piece[], onPlay: Read['onPlay'], write: (words: string, i: number) => ReactNode): ReactNode[] {
  const parts = pieces.map((piece, i) => (typeof piece === 'string' ? write(piece, i) : <Linked key={i} move={piece} onPlay={onPlay} />));
  const moves = pieces.flatMap((piece, i) => (typeof piece === 'string' ? [] : [i]));
  return inSequences(parts, moves, (move, before) => goesOn(pieces[move] as LinkedMove, pieces[before] as LinkedMove));
}

/** A move in a text. One that is not allowed shows what would take the king, and cannot be played. */
export function Linked({ move, onPlay }: { move: LinkedMove; onPlay?: ((move: LinkedMove) => void) | undefined }) {
  const { before, uci, text, forbidden } = move;
  return (
    <MoveName
      move={{ fen: before, uci, ...(forbidden && { kind: 'slip', shapes: forbidden.map((way) => ({ ...way, kind: 'threat' })) }) }}
      onPlay={onPlay && !forbidden ? () => onPlay(move) : undefined}
    >
      {text}
    </MoveName>
  );
}

/** An answer paragraph by paragraph, with its list items and the line to remember. */
export function Paragraphs({ text, children }: { text: string; children: (paragraph: string) => ReactNode }) {
  return (
    <div className="answer">
      {paragraphsOf(text).map((paragraph, i) =>
        paragraph.kind === 'remember' ? (
          <p key={i} className="remember"><Lightbulb aria-hidden /><span>{children(paragraph.text)}</span></p>
        ) : (
          <p key={i} className={paragraph.kind ?? ''}>{children(paragraph.text)}</p>
        ),
      )}
    </div>
  );
}

export function ConnectButton({ consent = false, switchAccount = false }: { consent?: boolean; switchAccount?: boolean }) {
  const signIn = useCoach((s) => s.signIn);
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
  return (
    <>
      <button
        className={switchAccount ? 'text-link' : 'button chatgpt'}
        disabled={state === 'busy'}
        onClick={() => {
          setState('busy');
          signIn(here(), switchAccount).catch(() => setState('failed'));
        }}
      >
        {switchAccount ? 'Use another account' : consent ? 'Allow plan usage' : 'Continue with ChatGPT'}
      </button>
      {state === 'failed' && <p className="field-error" role="alert">The sign-in page could not be opened. Try again.</p>}
    </>
  );
}
