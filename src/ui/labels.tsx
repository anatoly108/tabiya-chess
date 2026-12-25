import type { Label } from '../review/analyse.ts';

/** Colour in this app always means one thing: how good a move was. */
export const LABELS: Record<Label, { name: string; glyph: string; tone: string }> = {
  'missed-mate': { name: 'Missed checkmate', glyph: '#', tone: '#8a4fc0' },
  blunder: { name: 'Blunder', glyph: '??', tone: '#cf3f2e' },
  'missed-chance': { name: 'Missed chance', glyph: '✕', tone: '#c94f86' },
  mistake: { name: 'Mistake', glyph: '?', tone: '#d9772b' },
  inaccuracy: { name: 'Inaccuracy', glyph: '?!', tone: '#c79a1c' },
  brilliant: { name: 'Brilliant', glyph: '!!', tone: '#1c9c9c' },
  great: { name: 'Great find', glyph: '!', tone: '#3b7fc4' },
  best: { name: 'Best move', glyph: '★', tone: '#3f9b5b' },
  excellent: { name: 'Excellent', glyph: '✓', tone: '#5fa04f' },
  good: { name: 'Good', glyph: '✓', tone: '#7a9a58' },
  forced: { name: 'Only move', glyph: '→', tone: '#7d8a88' },
  book: { name: 'Book move', glyph: '≡', tone: '#a07c4f' },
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
