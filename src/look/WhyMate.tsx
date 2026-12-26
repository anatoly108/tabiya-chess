import { Crown } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { positionFromFen } from '../chess/core.ts';
import { Rows, usePicture } from './LookCard.tsx';
import { kingPicture, type Eyes } from './pictures.ts';

/** Explains a checkmate or a stalemate on the board: the check, and why each way out is closed. */
export function WhyMate({ fen, user, open: opened = false }: { fen: string; user: Eyes; /** Right away, without being asked. */ open?: boolean }) {
  const [open, setOpen] = useState(opened);
  const [mated, stuck] = useMemo(() => [positionFromFen(fen).isCheckmate(), positionFromFen(fen).isStalemate()], [fen]);
  if (!mated && !stuck) return null;
  return open ? (
    <Explained fen={fen} user={user} />
  ) : (
    <button className="button" onClick={() => setOpen(true)}><Crown aria-hidden /> Why is it {mated ? 'checkmate' : 'stalemate'}?</button>
  );
}

function Explained({ fen, user }: { fen: string; user: Eyes }) {
  const picture = useMemo(() => kingPicture(fen, user), [fen, user]);
  usePicture(fen, picture);
  const text = useRef<HTMLDivElement>(null);
  useEffect(() => {
    text.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  return <div className="look-text why-mate" ref={text}><Rows picture={picture} /></div>;
}
