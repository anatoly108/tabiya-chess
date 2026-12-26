import type { Label } from '../review/analyse.ts';

/** Colour in this app always means one thing: how good a move was. */
export const LABELS: Record<Label, { name: string; glyph: string; tone: string; about: string }> = {
  'missed-mate': { name: 'Missed checkmate', glyph: '#', tone: '#8a4fc0', about: 'There was a checkmate that nobody could stop, and this move lets it go or makes it take longer.' },
  blunder: { name: 'Blunder', glyph: '??', tone: '#cf3f2e', about: 'A big mistake. It throws away a good part of the chances to win or to draw.' },
  'missed-chance': { name: 'Missed chance', glyph: '✕', tone: '#c94f86', about: 'The other side had just made a mistake, and this move does not punish it.' },
  mistake: { name: 'Mistake', glyph: '?', tone: '#d9772b', about: 'It makes the chances clearly worse, but not everything is lost yet.' },
  inaccuracy: { name: 'Inaccuracy', glyph: '?!', tone: '#c79a1c', about: 'A small mistake. Something better was there, and this move gives a little away.' },
  brilliant: { name: 'Brilliant', glyph: '!!', tone: '#1c9c9c', about: 'The best move, and it gives up a piece on purpose.' },
  great: { name: 'Great find', glyph: '!', tone: '#3b7fc4', about: 'The one move that works here. Every other move is clearly worse.' },
  best: { name: 'Best move', glyph: '★', tone: '#3f9b5b', about: 'Stockfish would play the same.' },
  excellent: { name: 'Excellent', glyph: '✓', tone: '#5fa04f', about: 'As good as the best move, or very nearly.' },
  good: { name: 'Good', glyph: '✓', tone: '#7a9a58', about: 'A sound move, although there was something a little better.' },
  forced: { name: 'Only move', glyph: '→', tone: '#7d8a88', about: 'The rules allowed no other move.' },
  book: { name: 'Book move', glyph: '≡', tone: '#a07c4f', about: 'A known move of the opening, played many times before.' },
};

export const isError = (label: Label) =>
  ['missed-mate', 'blunder', 'missed-chance', 'mistake', 'inaccuracy'].includes(label);

export function Glyph({ label, size = 'm' }: { label: Label; size?: 's' | 'm' | 'l' }) {
  const { glyph, tone, name } = LABELS[label];
  return (
    <span className={`glyph ${size}`} style={{ background: tone }} title={name} aria-label={name} role="img">
      {glyph}
    </span>
  );
}
