// The opening book as a graph of positions. Because positions are connected by every legal move
// that leads to another known position, transpositions are found without special handling.
import type { Color } from '../../shared/types.ts';

export type BookData = {
  names: [eco: string, name: string, line: string][];
  positions: [epd: string, name: number, lines: number, cp: number, edges: (string | number)[]][];
};

export type OpeningName = { eco: string; name: string; line: string[] };
export type BookMove = { uci: string; to: number; lines: number; cp: number };

/** Whether a name means this opening, or a variation of it. */
export const belongs = (name: string, family: string) =>
  name === family || name.startsWith(family + ':') || name.startsWith(family + ',');

export class Book {
  private readonly ids = new Map<string, number>();
  private readonly parents: number[][];
  private readonly targets = new Map<string, Map<number, number>>();
  private readonly routes = new Map<string, Map<number, Map<string, number>>>();
  private distinct: OpeningName[] | null = null;
  private readonly data: BookData;

  constructor(data: BookData) {
    this.data = data;
    data.positions.forEach(([epd], id) => this.ids.set(epd, id));
    this.parents = data.positions.map(() => []);
    data.positions.forEach(([, , , , edges], id) => {
      for (let i = 1; i < edges.length; i += 2) this.parents[edges[i] as number]!.push(id);
    });
  }

  find(epd: string): number | undefined {
    return this.ids.get(epd);
  }

  moves(id: number): BookMove[] {
    const edges = this.data.positions[id]![4];
    const out: BookMove[] = [];
    for (let i = 0; i < edges.length; i += 2) {
      const to = edges[i + 1] as number;
      const [, , lines, cp] = this.data.positions[to]!;
      out.push({ uci: edges[i] as string, to, lines, cp });
    }
    return out;
  }

  /** Engine evaluation from White's side, in centipawns. */
  cp(id: number): number {
    return this.data.positions[id]![3];
  }

  private opening(index: number): OpeningName {
    const [eco, name, line] = this.data.names[index]!;
    return { eco, name, line: line.split(' ') };
  }

  /** The most specific name reached by these positions, given in the order they were played. */
  nameOf(epds: readonly string[]): { eco: string; name: string; ply: number } | null {
    for (let ply = epds.length - 1; ply >= 0; ply--) {
      const id = this.ids.get(epds[ply]!);
      const name = id === undefined ? -1 : this.data.positions[id]![1];
      if (name >= 0) return { ...this.opening(name), ply };
    }
    return null;
  }

  /** Every distinct opening name with its shortest line. */
  all(): readonly OpeningName[] {
    if (this.distinct) return this.distinct;
    const shortest = new Map<string, number>();
    this.data.names.forEach(([, name, line], index) => {
      const known = shortest.get(name);
      if (known === undefined || line.length < this.data.names[known]![2].length)
        shortest.set(name, index);
    });
    return (this.distinct = [...shortest.values()].map((index) => this.opening(index)));
  }

  /**
   * Every position from which one of these openings can still arise, with the number of moves
   * it takes to get there. Named positions of the opening itself are at distance 0.
   */
  reaching(families: readonly string[]): Map<number, number> {
    const key = families.join('|');
    const cached = this.targets.get(key);
    if (cached) return cached;
    const reach = new Map<number, number>();
    const queue: number[] = [];
    this.data.positions.forEach(([, name], id) => {
      if (name >= 0 && families.some((family) => belongs(this.data.names[name]![1], family))) {
        reach.set(id, 0);
        queue.push(id);
      }
    });
    for (let head = 0; head < queue.length; head++)
      for (const parent of this.parents[queue[head]!]!)
        if (!reach.has(parent)) {
          reach.set(parent, reach.get(queue[head]!)! + 1);
          queue.push(parent);
        }
    this.targets.set(key, reach);
    return reach;
  }

  /** How these openings are usually reached: for each position, the next moves and how many lines use them. */
  private usual(families: readonly string[]): Map<number, Map<string, number>> {
    const key = families.join('|');
    const cached = this.routes.get(key);
    if (cached) return cached;
    const routes = new Map<number, Map<string, number>>();
    for (const [, name, line] of this.data.names) {
      if (!families.some((family) => belongs(name, family))) continue;
      let id = 0;
      for (const uci of line.split(' ')) {
        const counts = routes.get(id) ?? new Map<string, number>();
        routes.set(id, counts.set(uci, (counts.get(uci) ?? 0) + 1));
        id = this.moves(id).find((move) => move.uci === uci)!.to;
      }
    }
    this.routes.set(key, routes);
    return routes;
  }

  isInside(epds: readonly string[], families: readonly string[]): boolean {
    return epds.some((epd) => {
      const id = this.ids.get(epd);
      const name = id === undefined ? -1 : this.data.positions[id]![1];
      return name >= 0 && families.some((family) => belongs(this.data.names[name]![1], family));
    });
  }

  /**
   * Picks a book move at random, favouring well-trodden and healthy ones.
   * With `families`, the bot heads for one of those openings by its most usual move order, or by the
   * shortest detour after a surprise, even when that takes a dubious move. Once there it varies
   * freely inside the opening.
   * `path` holds the positions so far, the current one last.
   */
  pick(
    path: readonly string[],
    side: Color,
    options: { families?: readonly string[] | undefined; random?: () => number } = {},
  ): string | null {
    const id = this.ids.get(path.at(-1)!);
    if (id === undefined) return null;
    const reach = options.families?.length ? this.reaching(options.families) : null;
    const sign = side === 'white' ? 1 : -1;
    let candidates = this.moves(id).filter((move) => !reach || reach.has(move.to));
    if (!candidates.length) return null;
    if (reach && !this.isInside(path, options.families!)) {
      const usual = this.usual(options.families!).get(id);
      const shortest = Math.min(...candidates.map((move) => reach.get(move.to)!));
      const most = usual ? Math.max(...usual.values()) : 0;
      candidates = usual
        ? candidates.filter((move) => usual.get(move.uci) === most)
        : candidates.filter((move) => reach.get(move.to) === shortest);
    }

    const best = Math.max(...candidates.map((move) => move.cp * sign));
    const limit = reach ? 90 : 50;
    const healthy = candidates.filter((move) => best - move.cp * sign <= limit);
    // Outside a chosen opening, leave the book rather than follow it into a bad position.
    if (!reach && best < this.cp(id) * sign - 80) return null;

    const top = Math.max(...healthy.map((move) => move.lines));
    const choices = healthy.filter((move) => move.lines >= top * 0.08);
    const weights = choices.map((move) => move.lines * Math.exp((move.cp * sign - best) / 60));
    let roll = (options.random ?? Math.random)() * weights.reduce((a, b) => a + b, 0);
    for (let i = 0; i < choices.length; i++) {
      roll -= weights[i]!;
      if (roll <= 0) return choices[i]!.uci;
    }
    return choices.at(-1)!.uci;
  }
}
