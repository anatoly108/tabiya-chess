// What a phone shows before it has its own copy: how to put Tabiya on the Home Screen, and how to connect it.
import { Check, CloudDownload, Ellipsis, Share, SquarePlus } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { PATTERNS } from '../practice/patterns.ts';
import { ApiError, wordsFor } from '../state/errors.ts';
import { useLibrary } from '../state/library.ts';
import { Boot } from '../ui/Frame.tsx';
import { count } from '../words.ts';
import { useSync } from './sync.ts';

/** Opened from the Home Screen and not in a browser. */
const installed = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

const COOKIE = 'tabiya-code';
/** The code comes in the address. What is installed also gets it as a cookie, which an iPhone copies along. */
const codeHere = () => new URLSearchParams(location.search).get('c') ?? /(?:^|; )tabiya-code=([A-Za-z0-9]+)/.exec(document.cookie)?.[1] ?? '';

/** The app, once it has what it needs. */
export function Door({ children }: { children: ReactNode }) {
  const { connected, begin } = useSync();
  const [here, setHere] = useState(installed);
  /** Connecting has begun, and ends with the user seeing that everything is there. */
  const [connecting, setConnecting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    // An iPhone sometimes cannot open the copy at the first try.
    begin().catch(begin).catch(() => setProblem('Your exercises could not be opened. They are still on this phone.'));
  }, [begin]);
  if (connected === null) return <Boot problem={problem} />;
  if (connected && !connecting) return children;
  return here ? <Connect onBegin={() => setConnecting(true)} onStart={() => setConnecting(false)} /> : <Install onHere={() => setHere(true)} />;
}

const Head = ({ children }: { children: string }) => (
  <header className="door-head">
    <img src="/icon.svg" alt="" />
    <h1>{children}</h1>
  </header>
);

/** In the browser: the way onto the Home Screen. */
function Install({ onHere }: { onHere: () => void }) {
  useEffect(() => {
    const code = codeHere();
    if (code) document.cookie = `${COOKIE}=${code}; path=/; max-age=3600; samesite=strict; secure`;
  }, []);
  return (
    <div className="door">
      <Head>Put Tabiya on your Home Screen</Head>
      <ol className="door-steps">
        <li><Ellipsis aria-hidden /><span>Tap <b>···</b> in Safari’s bar, then <b>Share</b>. If there is a <Share className="in-text" aria-label="Share" /> in the bar, tap that.</span></li>
        <li><SquarePlus aria-hidden /><span>Scroll down and tap <b>Add to Home Screen</b>, then <b>Add</b>. Leave <b>Open as Web App</b> switched on.</span></li>
        <li><CloudDownload aria-hidden /><span>Open Tabiya from your Home Screen <b>while you are still at home</b>. It copies your exercises, and then it works anywhere.</span></li>
      </ol>
      <button className="text-link" onClick={onHere}>Or use it here in the browser</button>
    </div>
  );
}

type Stage = 'code' | 'connecting' | 'failed' | 'ready';

/** In the app: fetches everything, by itself when it was opened with a code. */
function Connect({ onBegin, onStart }: { onBegin: () => void; onStart: () => void }) {
  const connect = useSync((s) => s.connect);
  const [given] = useState(codeHere);
  /** The code that was typed, so that it can be corrected or tried again. */
  const [typed, setTyped] = useState('');
  const [stage, setStage] = useState<Stage>(given ? 'connecting' : 'code');
  const [problem, setProblem] = useState<string | null>(null);
  const go = (code: string) => {
    onBegin();
    setStage('connecting');
    setProblem(null);
    connect(code).then(
      () => {
        document.cookie = `${COOKIE}=; path=/; max-age=0`;
        history.replaceState(null, '', '/');
        setStage('ready');
      },
      (error: Error) => {
        const status = error instanceof ApiError ? error.status : null;
        setProblem(`${wordsFor(error)}${status === 0 ? ' This phone has to be in the same Wi-Fi as the Mac, and Tabiya has to be running there.' : ''}`);
        setStage(status === 403 ? 'code' : 'failed');
      },
    );
  };
  const begun = useRef(false);
  useEffect(() => {
    if (!given || begun.current) return;
    begun.current = true;
    go(given);
  });

  if (stage === 'connecting')
    return (
      <div className="door" aria-busy="true">
        <Head>One moment</Head>
        <p role="status">Copying Tabiya and your exercises from your Mac.<span className="dots" aria-hidden><i /><i /><i /></span></p>
      </div>
    );
  if (stage === 'ready') return <Ready onStart={onStart} />;
  if (stage === 'failed')
    return (
      <div className="door">
        <Head>Not connected yet</Head>
        <div className="card bad" role="alert"><p>{problem}</p></div>
        <button className="button primary big" onClick={() => go(typed || given)}>Try again</button>
      </div>
    );
  return (
    <div className="door">
      <Head>Connect with your Mac</Head>
      {problem && <div className="card bad" role="alert"><p>{problem}</p></div>}
      <p>On your Mac, open Tabiya, <b>Settings</b>, <b>On your iPhone</b>. Type the code that you see there.</p>
      <CodeForm
        start={typed}
        onCode={(code) => {
          setTyped(code);
          go(code);
        }}
      />
    </div>
  );
}

/** The code that the Mac shows, typed in. */
export function CodeForm({ onCode, start = '', disabled = false }: { onCode: (code: string) => void; start?: string; disabled?: boolean }) {
  const [code, setCode] = useState(start);
  return (
    <form
      className="code-form"
      onSubmit={(event) => {
        event.preventDefault();
        onCode(code);
      }}
    >
      <input value={code} onChange={(event) => setCode(event.target.value)} placeholder="ABCD EFGH" aria-label="Code" autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false} maxLength={12} />
      <button className="button primary" disabled={disabled || code.replace(/[^A-Za-z0-9]/g, '').length < 8}>Connect</button>
    </form>
  );
}

function Ready({ onStart }: { onStart: () => void }) {
  const { mistakes, games } = useLibrary();
  return (
    <div className="door">
      <Head>Ready for the road</Head>
      <ul className="door-list">
        <li><Check aria-hidden /> {mistakes.length ? `${count(mistakes.length, 'exercise')} from your own games` : 'Your exercises'}</li>
        <li><Check aria-hidden /> {PATTERNS.length * 90} puzzles, your openings and all lessons</li>
        <li><Check aria-hidden /> {games.length ? `Your ${count(games.length, 'game')}, with everything Stockfish found` : 'Your games'}</li>
      </ul>
      <p>All of it is on this phone now and works without the internet. When you open Tabiya at home again, your results go to your Mac by themselves.</p>
      <button className="button primary big" onClick={onStart}>Start</button>
    </div>
  );
}
