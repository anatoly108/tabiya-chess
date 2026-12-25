// Measures how strong a given amount of noise is, by self-play. Players are a noise value or
// "sf" for Stockfish at its lowest rating, 1320. The steps in src/bot/bot.ts come from this.
// Usage: node scripts/calibrate-bot.ts '[[90,"sf"],[125,90]]' 20
import { BEGINNER_NODES, noisyChoice, engineMove } from '../src/bot/bot.ts';
import { endOf, extend, lastFen, newLine } from '../src/chess/game.ts';
import { legalMoves, positionFromFen } from '../src/chess/core.ts';
import { balance } from '../src/chess/tactics.ts';
import { nodeEngine } from '../src/engine/node.ts';
type P = number | 'sf';
const pairs = JSON.parse(process.argv[2]!) as [P, P][]; const games = Number(process.argv[3]);
const deadline = Date.now() + 55_000;
const jobs = Array.from({ length: games }, (_, i) => pairs.map((p) => ({ p, w: i % 2 === 0 }))).flat().reverse();
const score = new Map<string, [number, number]>();
await Promise.all(Array.from({ length: 6 }, async () => {
  const e = nodeEngine();
  for (let j = jobs.pop(); j && Date.now() < deadline; j = jobs.pop()) {
    let line = extend(newLine(), [['e2e4', 'e7e5'], ['d2d4', 'd7d5'], ['e2e4', 'c7c5'], ['g1f3', 'g8f6']][Math.floor(Math.random() * 4)]!);
    let r = 0.5;
    for (;;) {
      const end = endOf(line); const pos = positionFromFen(lastFen(line));
      if (end) { r = end.winner === null ? 0.5 : (end.winner === 'white') === j.w ? 1 : 0; break; }
      const lead = balance(pos) * (j.w ? 1 : -1);
      if (line.plies.length > 120 || (line.plies.length > 30 && Math.abs(lead) >= 12)) { r = lead > 3 ? 1 : lead < -3 ? 0 : 0.5; break; }
      const who = (pos.turn === 'white') === j.w ? j.p[0] : j.p[1];
      const uci = who === 'sf' ? await engineMove(e, line, { elo: 1320, style: 'balanced' })
        : noisyChoice((await e.search({ fen: line.startFen, moves: line.plies.map((p) => p.uci), limit: { nodes: BEGINNER_NODES }, multipv: legalMoves(pos).length })).lines, who, Math.random);
      line = extend(line, [uci]);
    }
    const k = j.p.join(' vs '); const s = score.get(k) ?? [0, 0]; score.set(k, [s[0] + r, s[1] + 1]);
  }
  e.dispose();
}));
for (const [k, [s, n]] of score) console.log(k, `${s}/${n}`, Math.round(-400 * Math.log10((n - s + 0.5) / (s + 0.5))), 'elo for the first');
