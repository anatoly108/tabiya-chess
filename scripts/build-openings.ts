// Turns the public-domain lichess-org/chess-openings tables into the opening book the app
// plays from: every position on a named line, how it connects to the others (including by
// transposition), how many named lines run through it, and a quick engine evaluation.
import { availableParallelism } from 'node:os';
import { readFileSync, writeFileSync } from 'node:fs';
import { Chess } from 'chessops/chess';
import { parsePgn } from 'chessops/pgn';
import { parseSan } from 'chessops/san';
import { nodeEngine } from '../src/engine/node.ts';
import { epdOf, fenOf, legalMove, legalMoves, positionFromFen, turnOf, uciOf } from '../src/chess/core.ts';

type Built = { fen: string; name: number; lines: number; cp: number; edges: [string, number][] };

const index = new Map<string, number>();
const positions: Built[] = [];
const names: [eco: string, name: string, line: string][] = [];

function positionId(pos: Chess): number {
  const epd = epdOf(pos);
  let id = index.get(epd);
  if (id === undefined) {
    id = positions.length;
    index.set(epd, id);
    positions.push({ fen: fenOf(pos), name: -1, lines: 0, cp: 0, edges: [] });
  }
  return id;
}

for (const file of ['a', 'b', 'c', 'd', 'e']) {
  const rows = readFileSync(`data/openings-src/${file}.tsv`, 'utf8').trim().split('\n').slice(1);
  for (const row of rows) {
    const [eco, name, pgn] = row.split('\t') as [string, string, string];
    const pos = Chess.default();
    const ucis: string[] = [];
    const seen = new Set([positionId(pos)]);
    for (const node of parsePgn(pgn)[0]!.moves.mainline()) {
      const move = parseSan(pos, node.san);
      if (!move) throw new Error(`Illegal move ${node.san} in ${name}`);
      ucis.push(uciOf(pos, move));
      pos.play(move);
      seen.add(positionId(pos));
    }
    for (const id of seen) positions[id]!.lines++;
    positions[positionId(pos)]!.name = names.length;
    names.push([eco, name, ucis.join(' ')]);
  }
}

for (const position of positions) {
  const pos = positionFromFen(position.fen);
  for (const { uci } of legalMoves(pos)) {
    const next = pos.clone();
    next.play(legalMove(pos, uci)!);
    const child = index.get(epdOf(next));
    if (child !== undefined) position.edges.push([uci, child]);
  }
}

console.log(`${names.length} lines, ${positions.length} positions. Evaluating…`);
let cursor = 0;
await Promise.all(
  Array.from({ length: Math.max(2, availableParallelism() - 2) }, async () => {
    const engine = nodeEngine();
    while (cursor < positions.length) {
      const position = positions[cursor++]!;
      const { lines } = await engine.search({ fen: position.fen, limit: { nodes: 40_000 } });
      const score = lines[0]?.score ?? { cp: 0 };
      const cp = 'mate' in score ? Math.sign(score.mate || -1) * 2000 : score.cp;
      position.cp = turnOf(position.fen) === 'white' ? cp : -cp;
    }
    engine.dispose();
  }),
);

const epds = [...index.keys()];
writeFileSync(
  'src/data/openings.json',
  JSON.stringify({
    names,
    positions: positions.map((p, i) => [epds[i], p.name, p.lines, p.cp, p.edges.flat()]),
  }),
);
console.log('Wrote src/data/openings.json');
