import { ArrowUp, Lightbulb, Square } from 'lucide-react';
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { CoachErrorCode } from '../../shared/types.ts';
import { fenAfter, sanOf, type Color } from '../chess/core.ts';
import { termsIn } from '../data/terms.ts';
import { THREADS, liveEngine } from '../engine/browser.ts';
import { Link } from '../ui/bits.tsx';
import { MoveName, Say } from '../ui/MoveName.tsx';
import { INSTRUCTIONS, gatherFacts, questionFor, type CoachContext } from './facts.ts';
import { moveReader, type LinkedMove } from './links.ts';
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
  const starts = useMemo(() => {
    const { fen, played, best } = context;
    return [fen, ...(played ? [fenAfter(fen, [played])] : []), ...(best?.line[0] ? [fenAfter(fen, [best.line[0]])] : [])];
  }, [context]);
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
      placeholder={`Why not ${context.played && context.played !== context.best?.line[0] ? sanOf(context.fen, context.played) : 'another move'}?`}
      show={(answer) => <Answer text={answer} starts={starts} you={context.user} onPlay={onPlay} />}
      autoAsk={autoAsk}
    />
  );
}

/** Asking the coach about something, with everything asked about it before. */
export function Conversation({
  threadKey,
  topic,
  questions,
  placeholder,
  show,
  autoAsk = false,
  onPage = false,
}: {
  threadKey: string;
  topic: Topic;
  /** Questions to start with. The first one is the main one. */
  questions: string[];
  placeholder: string;
  show: (answer: string) => ReactNode;
  autoAsk?: boolean;
  /** Part of a page instead of the panel beside the board: it grows with every answer, and can be started over. */
  onPage?: boolean;
}) {
  const { status, ask, stop, forget } = useCoach();
  const thread = useCoach((s) => s.threads[threadKey]) ?? EMPTY_THREAD;
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);
  const main = questions[0]!;
  const connected = status?.state === 'connected';

  const send = (question: string) => {
    if (!question.trim() || thread.pending) return;
    setText('');
    void ask(threadKey, topic, question.trim());
  };

  const asked = useRef<string | null>(null);
  useEffect(() => {
    if (!autoAsk || !connected || asked.current === threadKey) return;
    asked.current = threadKey;
    if (!thread.turns.length && !thread.pending) void ask(threadKey, topic, main);
  }, [autoAsk, connected, threadKey, thread, ask, topic, main]);

  const writing = thread.pending !== null;
  useEffect(() => {
    // A page stays where it is until there is something new to read.
    if (!onPage || writing) end.current?.scrollIntoView({ block: 'nearest' });
  }, [thread.pending?.text, thread.turns.length, onPage, writing]);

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
  const first = !thread.turns.length && !thread.pending;
  return (
    <div className={`coach${onPage ? ' on-page' : ''}`}>
      <div className="coach-thread" aria-live="polite">
        {thread.turns.map((turn, i) => (
          <Fragment key={i}>
            <p className="asked">{turn.question}</p>
            {show(turn.answer)}
          </Fragment>
        ))}
        {thread.pending && (
          <>
            <p className="asked">{thread.pending.question}</p>
            {thread.pending.text ? (
              show(thread.pending.text)
            ) : (
              <p className="coach-stage">
                <span className="dots"><i /><i /><i /></span>
                {thread.pending.stage === 'engine' ? 'Checking every move with Stockfish' : 'Thinking it through'}
              </p>
            )}
          </>
        )}
        {error && thread.failed && <p className="asked">{thread.failed}</p>}
        {error && (
          <div className="coach-error" role="alert">
            <p>{error.text}</p>
            {error.action === 'usage' ? (
              <a className="button" href="https://chatgpt.com/settings/usage" target="_blank" rel="noreferrer">Manage usage</a>
            ) : error.action === 'settings' ? (
              <Link className="button" to="/settings">Open settings</Link>
            ) : (
              <button className="button" onClick={() => send(thread.failed ?? main)}>Try again</button>
            )}
          </div>
        )}
        {first && !error && (
          <div className="suggestions">
            {questions.map((question) => (
              <button key={question} onClick={() => send(question)}>{question}</button>
            ))}
          </div>
        )}
        <div ref={end} />
      </div>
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
          placeholder={thread.turns.length ? 'Ask a follow-up' : placeholder}
          aria-label="Your question"
        />
        {thread.pending ? (
          <button type="button" aria-label="Stop" onClick={() => stop(threadKey)}><Square /></button>
        ) : (
          <button aria-label="Send question" disabled={!text.trim()}><ArrowUp /></button>
        )}
      </form>
      <p className="model-note">
        <ModelNote />
        {onPage && thread.turns.length > 0 && !writing && <> <button className="text-link" onClick={() => forget(threadKey)}>Start over</button></>}
      </p>
    </div>
  );
}

function ModelNote() {
  const { models } = useCoach();
  const name = models?.list.find((m) => m.slug === models.model)?.name;
  return <>Using ChatGPT plan{name ? `, ${name}, ${models!.effort} effort` : ''}. <Link to="/settings">Change</Link></>;
}

/** Text about a position, in which every move, piece and square can be pointed at. */
export function Answer({
  text,
  starts,
  you = null,
  onPlay,
}: {
  text: string;
  starts: string[];
  /** The side of the reader, when the text speaks to one. */
  you?: Color | null;
  onPlay?: ((move: LinkedMove) => void) | undefined;
}) {
  const read = moveReader(starts, you);
  return (
    <Paragraphs text={text}>
      {(paragraph) => {
        const pieces = read(paragraph);
        return pieces.map((piece, i) =>
          typeof piece === 'string' ? (
            <Say key={i} said={piece} seen={pieces.slice(0, i).flatMap((earlier) => (typeof earlier === 'string' ? termsIn(earlier) : []))} />
          ) : (
            <MoveName key={i} move={{ fen: piece.before, uci: piece.uci }} onPlay={onPlay && (() => onPlay(piece))}>
              {piece.text}
            </MoveName>
          ),
        );
      }}
    </Paragraphs>
  );
}

/** An answer paragraph by paragraph, with its list items and the line to remember. */
export function Paragraphs({ text, children }: { text: string; children: (paragraph: string) => ReactNode }) {
  return (
    <div className="answer">
      {text.split(/\n+/).filter((p) => p.trim()).map((paragraph, i) => {
        const remember = /^\**Remember:?\**:?\s*/i.exec(paragraph);
        const bullet = /^\s*(?:[-*•]|\d+[.)])\s+(?=\S)/.exec(paragraph);
        const body = paragraph.slice(remember?.[0].length ?? bullet?.[0].length ?? 0).replaceAll('**', '').replaceAll('`', '');
        // What follows "Remember:" stands on its own here. A square such as f7 keeps its small letter.
        const content = children(remember ? body.replace(/^[a-z]+(?=[\s,])/, (word) => word[0]!.toUpperCase() + word.slice(1)) : body);
        return remember ? (
          <p key={i} className="remember"><Lightbulb aria-hidden /><span>{content}</span></p>
        ) : (
          <p key={i} className={bullet ? 'bullet' : ''}>{content}</p>
        );
      })}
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
          signIn(location.pathname + location.search, switchAccount).catch(() => setState('failed'));
        }}
      >
        {switchAccount ? 'Use another account' : consent ? 'Allow plan usage' : 'Continue with ChatGPT'}
      </button>
      {state === 'failed' && <p className="field-error" role="alert">The sign-in page could not be opened. Try again.</p>}
    </>
  );
}
