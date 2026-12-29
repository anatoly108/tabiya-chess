import { ClipboardPaste, FileUp } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { pagePath } from '../base.ts';
import { boardLink } from '../board/lines.ts';
import { importPgn, kindOfText } from '../chess/pgn.ts';
import { useLibrary, type ImportReport } from '../state/library.ts';
import { navigate } from '../state/router.ts';
import { PASTE, toast } from '../ui/bits.tsx';

const HOW = 'On chess.com, open the game, choose Share, then copy the PGN.';
const WHAT = 'A PGN is a game written down as text.';

/** Imports games and opens the result. Returns a message when nothing could be read. */
export async function importAndOpen(text: string): Promise<string | null> {
  const kind = kindOfText(text);
  if (kind === 'position') {
    navigate(`/board?fen=${encodeURIComponent(text.trim())}`);
    return null;
  }
  // Whoever has the free board open wants to see the moves there.
  if (kind === 'moves' && pagePath() === '/board') {
    const { games: [game], skipped } = importPgn(text);
    if (!game) return skipped[0]!;
    if (game.problem) toast(game.problem, true);
    navigate(boardLink(game.line));
    return null;
  }
  if (kind !== 'games' && kind !== 'moves') return `${kind === 'link' ? 'A link does not have the moves in it.' : 'No chess moves found in that text.'} ${HOW}`;
  let report: ImportReport;
  try {
    report = await useLibrary.getState().importText(text);
  } catch (error) {
    return (error as Error).message;
  }
  if (!report.ids.length) return report.skipped[0] ?? `No chess moves found in that text. ${HOW}`;
  if (report.problems.length) toast(report.problems[0]!, true);
  if (report.skipped.length)
    toast(`${report.skipped.length === 1 ? 'One game was' : `${report.skipped.length} games were`} left out. ${report.skipped[0]}`, true);
  if (report.ids.length === 1) {
    toast(report.known ? 'You already had this game' : 'Game added');
    navigate(`/review/${report.ids[0]}`);
  } else {
    toast(
      [report.added && `${report.added} games added`, report.known && `${report.known} you already had`].filter(Boolean).join(', '),
    );
    navigate('/games');
  }
  return null;
}

/** Games can be pasted or dropped anywhere in the app. */
export function useImportAnywhere(): boolean {
  const [over, setOver] = useState(false);
  useEffect(() => {
    const fail = (message: string | null) => message && toast(message, true);
    const paste = (event: ClipboardEvent) => {
      if ((event.target as HTMLElement).closest?.('input, textarea')) return;
      const text = event.clipboardData?.getData('text/plain') ?? '';
      const kind = kindOfText(text);
      if (!kind || (kind === 'link' && !/chess/i.test(text))) {
        // The free board says what can be pasted there, so it does not keep quiet about anything else.
        if (text.trim() && pagePath() === '/board') toast('There are no chess moves in that text, and no position.', true);
        return;
      }
      event.preventDefault();
      void importAndOpen(text).then(fail);
    };
    const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files');
    const drag = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      setOver(true);
    };
    const leave = (event: DragEvent) => !event.relatedTarget && setOver(false);
    const drop = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      setOver(false);
      void readFiles(event.dataTransfer!.files).then(importAndOpen).then(fail);
    };
    addEventListener('paste', paste);
    addEventListener('dragover', drag);
    addEventListener('dragleave', leave);
    addEventListener('drop', drop);
    return () => {
      removeEventListener('paste', paste);
      removeEventListener('dragover', drag);
      removeEventListener('dragleave', leave);
      removeEventListener('drop', drop);
    };
  }, []);
  return over;
}

const readFiles = async (files: FileList) => (await Promise.all([...files].map((file) => file.text()))).join('\n\n');

export function ImportBox({ autoFocus = false, onAdded }: { autoFocus?: boolean; onAdded: () => void }) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  const run = async (pgn: string) => {
    setBusy(true);
    setError(null);
    const problem = await importAndOpen(pgn);
    setBusy(false);
    setError(problem);
    if (problem) return;
    setText('');
    onAdded();
  };
  const fromClipboard = async () => {
    let clip = '';
    try {
      clip = await navigator.clipboard.readText();
    } catch {
      setError(`The browser did not allow reading the clipboard. Click into the box and press ${PASTE}.`);
      return;
    }
    if (!clip.trim()) return setError(`Nothing is copied yet. ${HOW}`);
    await run(clip);
  };

  return (
    <div className="import">
      <textarea
        value={text}
        onChange={(event) => setText(event.target.value)}
        onPaste={(event) => {
          const pasted = event.clipboardData.getData('text/plain');
          if (text.trim() || !kindOfText(pasted)) return;
          event.preventDefault();
          setText(pasted);
          void run(pasted);
        }}
        placeholder="Paste a PGN here: one game or a whole file of them"
        aria-label="PGN"
        rows={autoFocus ? 3 : 7}
        spellCheck={false}
        autoFocus={autoFocus}
      />
      {error ? <p className="field-error" role="alert">{error}</p> : <p className="hint">{WHAT} {HOW}</p>}
      <div className="row">
        {text.trim() ? (
          <button className="button primary" disabled={busy} onClick={() => void run(text)}>Add and analyse</button>
        ) : (
          <button className="button primary" disabled={busy} onClick={() => void fromClipboard()}><ClipboardPaste aria-hidden /> Paste from clipboard</button>
        )}
        <button className="button" disabled={busy} onClick={() => file.current?.click()}><FileUp aria-hidden /> Open files</button>
        <input
          ref={file}
          type="file"
          accept=".pgn,.txt,application/x-chess-pgn,text/plain"
          multiple
          hidden
          onChange={(event) => {
            const { files } = event.target;
            if (files?.length) void readFiles(files).then(run);
            event.target.value = '';
          }}
        />
      </div>
    </div>
  );
}
