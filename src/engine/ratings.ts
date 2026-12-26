// Maia learned from games on lichess.org, whose ratings run higher than those on chess.com. The app
// speaks chess.com, where the user plays. The pairs follow public rapid games by chess.com players
// around 550, 1030, 1410 and 1900: Maia predicts their moves best when it is told about 800, 1300,
// 1690 and 1790. The last group was small, so the top end leans on what is known about the two sites.

const PAIRS: [chessCom: number, lichess: number][] = [
  [100, 450],
  [400, 680],
  [550, 800],
  [800, 1070],
  [1000, 1280],
  [1200, 1470],
  [1500, 1710],
  [1800, 1880],
  [2100, 2120],
  [2500, 2470],
  [3000, 2800],
];

export function toLichess(chessCom: number): number {
  const value = Math.max(PAIRS[0]![0], Math.min(PAIRS.at(-1)![0], chessCom));
  const i = Math.max(1, PAIRS.findIndex(([there]) => value <= there));
  const [[from, low], [to, high]] = [PAIRS[i - 1]!, PAIRS[i]!];
  return Math.round(low + ((value - from) / (to - from)) * (high - low));
}
