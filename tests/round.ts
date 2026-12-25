// A made-up round, written the way Lichess sends one: titles, clocks, scores and remarks.
const head = (id: string, white: [string, string, number], black: [string, string, number], result: string, more = '') => `[Event "Village Open"]
[Site "Somewhere"]
[Round "3.1"]
[White "${white[0]}"]
[Black "${black[0]}"]
[Result "${result}"]
[WhiteTitle "${white[1]}"]
[WhiteElo "${white[2]}"]
[BlackTitle "${black[1]}"]
[BlackElo "${black[2]}"]
${more}[GameURL "https://lichess.org/broadcast/village-open/round-3/abcdefgh/${id}"]
`;

/** Black takes the queen and is checkmated. One move is worth finding: 6.Bxf7+. */
const TRAP = `${head('gameTrap', ['Berg, Anna', 'GM', 2510], ['Holm, Lars', 'IM', 2433], '1-0')}
1. e4 { [%eval 0.2] [%clk 0:14:58] } 1... e5 { [%eval 0.2] [%clk 0:14:55] } 2. Nf3 { [%eval 0.2] [%clk 0:14:51] } 2... d6 { [%eval 0.5] [%clk 0:14:40] } 3. Bc4 { [%eval 0.4] [%clk 0:14:30] } 3... Bg4?! { [%eval 0.9] } { Inaccuracy. Nf6 was best. } { [%clk 0:14:02] } 4. Nc3 { [%eval 0.8] [%clk 0:14:01] } 4... g6? { [%eval 2.4] } { Mistake. Nc6 was best. } { [%clk 0:13:20] } 5. Nxe5 { [%eval 2.4] [%clk 0:13:50] } 5... Bxd1?? { [%eval #2] } { Checkmate is now unavoidable. dxe5 was best. } { [%clk 0:13:11] } 6. Bxf7+ { [%eval #1] [%clk 0:13:48] } 6... Ke7 { [%eval #1] [%clk 0:13:09] } 7. Nd5# { [%clk 0:13:47] } 1-0
`;

/** A short draw, in which nothing happens. */
const DRAW = `${head('gameDraw', ['Duda, Ola', 'WGM', 2301], ['Rossi, Pia', '', 0], '1/2-1/2')}
1. e4 { [%eval 0.2] } 1... e5 { [%eval 0.2] } 2. Nf3 { [%eval 0.2] } 2... Nc6 { [%eval 0.2] } 3. Bb5 { [%eval 0.1] } 3... a6 { [%eval 0.2] } 4. Bxc6 { [%eval 0.0] } 4... dxc6 { [%eval 0.1] } 5. O-O { [%eval 0.0] } 5... Bd6 { [%eval 0.1] } 1/2-1/2
`;

/** White opens the way to the own king and gives up at once, before 2...Qh4# is played. */
const GIVEN_UP = `${head('gameLost', ['Novak, Jan', 'FM', 2290], ['Silva, Rui', 'GM', 2602], '0-1')}
1. f3 { [%eval -0.4] [%clk 0:14:50] } 1... e5 { [%eval -0.4] [%clk 0:14:59] } 2. g4?? { [%eval #-1] } { Checkmate is now unavoidable. e4 was best. } { [%clk 0:14:01] } 0-1
`;

const playing = (moves: string) => `${head('gameLive', ['Kaya, Elif', 'IM', 2450], ['Wood, Sam', 'GM', 2555], '*')}
${moves} *
`;

export const FIRST_MOVES = '1. d4 { [%eval 0.2] [%clk 0:14:58] } 1... d5 { [%eval 0.2] [%clk 0:14:50] } 2. c4 { [%eval 0.2] [%clk 0:14:44] }';
export const MORE_MOVES = `${FIRST_MOVES} 2... e6 { [%eval 0.2] [%clk 0:14:31] } 3. Nc3 { [%eval 0.2] [%clk 0:14:20] }`;

export const roundPgn = (live = FIRST_MOVES) => [TRAP, DRAW, GIVEN_UP, playing(live)].join('\n\n');

/** The same words around any other game. */
export const gamePgn = (id: string, moves: string, result: string, more = '') => `${head(id, ['White, A', 'GM', 2700], ['Black, B', 'GM', 2700], result, more)}
${moves} ${result}
`;
