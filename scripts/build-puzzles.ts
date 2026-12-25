// Picks beginner-friendly pattern puzzles from the CC0 Lichess puzzle database.
// Usage: node scripts/build-puzzles.ts <lichess_db_puzzle.csv, or the first part of it>
import { createReadStream, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

const PER_THEME = 90;
const THEMES = [
  'mateIn1', 'mateIn2', 'mateIn3', 'backRankMate', 'smotheredMate',
  'hangingPiece', 'fork', 'pin', 'skewer', 'discoveredAttack', 'trappedPiece',
];
const MAX_RATING: Record<string, number> = { mateIn3: 1500, smotheredMate: 1500, skewer: 1400, discoveredAttack: 1400, trappedPiece: 1500 };

type Puzzle = [id: string, fen: string, moves: string, rating: number];
const pools = new Map<string, Puzzle[]>(THEMES.map((theme) => [theme, []]));

const rows = createInterface({ input: createReadStream(process.argv[2]!) });
let first = true;
for await (const row of rows) {
  if (first) { first = false; continue; }
  const [id, fen, moves, rating, deviation, popularity, plays, themes] = row.split(',');
  if (!themes || Number(deviation) > 90 || Number(popularity) < 90 || Number(plays) < 800) continue;
  const tags = themes.split(' ');
  for (const theme of THEMES) {
    if (tags.includes(theme) && Number(rating) <= (MAX_RATING[theme] ?? 1200)) {
      pools.get(theme)!.push([id!, fen!, moves!, Number(rating)]);
    }
  }
}

const used = new Set<string>();
const out: Record<string, Puzzle[]> = {};
// Rare themes choose first so a shared puzzle does not leave them short.
for (const [theme, pool] of [...pools].sort((a, b) => a[1].length - b[1].length)) {
  const free = pool.filter(([id]) => !used.has(id)).sort((a, b) => a[3] - b[3]);
  const count = Math.min(PER_THEME, free.length);
  // Spread evenly over the rating range, easiest first.
  out[theme] = Array.from({ length: count }, (_, i) => free[Math.floor((i * free.length) / count)]!);
  for (const [id] of out[theme]) used.add(id);
  console.log(theme, pool.length, '→', count, `(${out[theme][0]?.[3]}–${out[theme].at(-1)?.[3]})`);
}
writeFileSync('src/data/puzzles.json', JSON.stringify(Object.fromEntries(THEMES.map((t) => [t, out[t]]))));
