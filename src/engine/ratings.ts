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

function convert(value: number, from: 0 | 1, to: 0 | 1): number {
  const i = Math.max(1, PAIRS.findIndex((pair) => value <= pair[from]));
  const [low, high] = value > PAIRS.at(-1)![from] ? [PAIRS.at(-1)!, PAIRS.at(-1)!] : [PAIRS[i - 1]!, PAIRS[i]!];
  if (low === high || value <= low[from]) return low[to];
  return Math.round(low[to] + ((value - low[from]) / (high[from] - low[from])) * (high[to] - low[to]));
}

export const toLichess = (chessCom: number) => convert(chessCom, 0, 1);
export const toChessCom = (lichess: number) => convert(lichess, 1, 0);
