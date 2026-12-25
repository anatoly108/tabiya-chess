import { ArrowUp, Lightbulb, Square } from 'lucide-react';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import type { CoachErrorCode } from '../../shared/types.ts';
import { fenAfter, sanOf } from '../chess/core.ts';
import { Link } from '../ui/bits.tsx';
import { questionFor, type CoachContext } from './facts.ts';
import { moveReader, type LinkedMove } from './links.ts';
import { EMPTY_THREAD, useCoach } from './store.ts';

const ERRORS: Record<CoachErrorCode, { text: string; action: 'settings' | 'usage' | 'retry' }> = {
  connect: { text: 'Your ChatGPT sign-in has ended. Connect again to go on.', action: 'settings' },
  consent: { text: 'ChatGPT is connected, but Tabiya may not use your plan yet.', action: 'settings' },
  limit: { text: 'You have reached your ChatGPT usage limit for now.', action: 'usage' },
  ineligible: { text: 'This ChatGPT account cannot share its plan with apps.', action: 'settings' },
  model: { text: 'That model is not available on your account. Pick another one.', action: 'settings' },
  unavailable: { text: 'ChatGPT could not be reached.', action: 'retry' },
};

export type MovePreview = (move: LinkedMove | null) => void;

export function CoachPanel({
  threadKey,
  context,
  suggestions = [],
  onPreview,
  onPlay,
  autoAsk = false,
}: {
  threadKey: string;
  context: CoachContext;
  suggestions?: string[];
  /** Shows a move from the answer on the board while it is pointed at. */
  onPreview: MovePreview;
  onPlay?: ((move: LinkedMove) => void) | undefined;
  /** Ask the main question right away, because the user pressed "Why?". */
  autoAsk?: boolean;
}) {
  const { status, ask, stop } = useCoach();
  const thread = useCoach((s) => s.threads[threadKey]) ?? EMPTY_THREAD;
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);
  const main = questionFor(context);
  const connected = status?.state === 'connected';

  const starts = useMemo(() => {
    const { fen, played, best } = context;
    return [fen, ...(played ? [fenAfter(fen, [played])] : []), ...(best?.line[0] ? [fenAfter(fen, [best.line[0]])] : [])];
  }, [context]);

  const send = (question: string) => {
    if (!question.trim() || thread.pending) return;
    setText('');
    void ask(threadKey, context, question.trim());
  };

  const asked = useRef<string | null>(null);
  useEffect(() => {
    if (!autoAsk || !connected || asked.current === threadKey) return;
    asked.current = threadKey;
    if (!thread.turns.length && !thread.pending) void ask(threadKey, context, main);
  }, [autoAsk, connected, threadKey, thread, ask, context, main]);

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [thread.pending?.text, thread.turns.length]);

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
    <div className="coach">
      <div className="coach-thread" aria-live="polite">
        {thread.turns.map((turn, i) => (
          <Fragment key={i}>
            <p className="asked">{turn.question}</p>
            <Answer text={turn.answer} starts={starts} onPreview={onPreview} onPlay={onPlay} />
          </Fragment>
        ))}
        {thread.pending && (
          <>
            <p className="asked">{thread.pending.question}</p>
            {thread.pending.text ? (
              <Answer text={thread.pending.text} starts={starts} onPreview={onPreview} onPlay={onPlay} />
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
            {[main, ...suggestions].map((question) => (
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
          placeholder={thread.turns.length ? 'Ask a follow-up' : `Why not ${context.played ? sanOf(context.fen, context.played) : 'another move'}?`}
          aria-label="Your question"
        />
        {thread.pending ? (
          <button type="button" aria-label="Stop" onClick={() => stop(threadKey)}><Square /></button>
        ) : (
          <button aria-label="Send question" disabled={!text.trim()}><ArrowUp /></button>
        )}
      </form>
      <ModelNote />
    </div>
  );
}

function ModelNote() {
  const { models } = useCoach();
  const name = models?.list.find((m) => m.slug === models.model)?.name;
  return (
    <p className="model-note">
      Using ChatGPT plan{name ? `, ${name}, ${models!.effort} effort` : ''}. <Link to="/settings">Change</Link>
    </p>
  );
}

function Answer({
  text,
  starts,
  onPreview,
  onPlay,
}: {
  text: string;
  starts: string[];
  onPreview: MovePreview;
  onPlay?: ((move: LinkedMove) => void) | undefined;
}) {
  const paragraphs = text.split(/\n+/).filter((p) => p.trim());
  const read = moveReader(starts);
  return (
    <div className="answer">
      {paragraphs.map((paragraph, i) => {
        const remember = /^\**Remember:?\**:?\s*/i.exec(paragraph);
        const bullet = /^\s*(?:[-*•]|\d+[.)])\s+(?=\S)/.exec(paragraph);
        const body = paragraph.slice(remember?.[0].length ?? bullet?.[0].length ?? 0);
        const content = read(body.replaceAll('**', '').replaceAll('`', '')).map((piece, j) =>
          typeof piece === 'string' ? (
            piece
          ) : (
            <button
              key={j}
              className="move-link"
              onPointerEnter={() => onPreview(piece)}
              onPointerLeave={() => onPreview(null)}
              onFocus={() => onPreview(piece)}
              onBlur={() => onPreview(null)}
              onClick={() => (onPlay ?? onPreview)(piece)}
            >
              {piece.text}
            </button>
          ),
        );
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
