export type Player = "user" | "maya";
export type LudoToken = -1 | number;

export type LudoState = {
  user: LudoToken[];
  maya: LudoToken[];
  turn: Player;
  winner: Player | null;
};

/** Positions 0–50 are the shared lap, 51–55 the private home column, and 56 is home. */
export const LUDO_FINISH = 56;
export const LUDO_LAST_LAP_SQUARE = 50;

export function createLudoState(): LudoState {
  return { user: [-1, -1, -1, -1], maya: [-1, -1, -1, -1], turn: "user", winner: null };
}

export function ludoTrackSquare(player: Player, position: LudoToken) {
  if (position < 0 || position > LUDO_LAST_LAP_SQUARE) return null;
  return (position + (player === "maya" ? 26 : 0)) % 52;
}

/** Start squares and the starred squares, where tokens cannot be captured. */
export function isLudoSafeSquare(square: number) {
  return square % 13 === 0 || square % 13 === 8;
}

export function ludoLegalTokens(state: LudoState, player: Player, roll: number) {
  if (state.turn !== player || state.winner || roll < 1 || roll > 6) return [];
  return state[player].flatMap((position, index) => {
    if (position === -1) return roll === 6 ? [index] : [];
    return position < LUDO_FINISH && position + roll <= LUDO_FINISH ? [index] : [];
  });
}

export function ludoWinner(state: LudoState): Player | null {
  if (state.user.every((token) => token === LUDO_FINISH)) return "user";
  if (state.maya.every((token) => token === LUDO_FINISH)) return "maya";
  return null;
}

export function applyLudoMove(state: LudoState, player: Player, tokenIndex: number, roll: number): LudoState {
  if (!ludoLegalTokens(state, player, roll).includes(tokenIndex)) return state;
  const own = [...state[player]];
  own[tokenIndex] = own[tokenIndex] === -1 ? 0 : own[tokenIndex] + roll;
  const otherPlayer: Player = player === "user" ? "maya" : "user";
  const other = [...state[otherPlayer]];
  const landing = ludoTrackSquare(player, own[tokenIndex]);
  let captured = false;
  if (landing !== null && !isLudoSafeSquare(landing)) {
    other.forEach((position, index) => {
      if (ludoTrackSquare(otherPlayer, position) === landing) { other[index] = -1; captured = true; }
    });
  }
  const next = player === "user" ? { ...state, user: own, maya: other } : { ...state, maya: own, user: other };
  const winner = ludoWinner(next);
  const rollsAgain = roll === 6 || captured || own[tokenIndex] === LUDO_FINISH;
  return { ...next, winner, turn: winner || rollsAgain ? player : otherPlayer };
}

export function passLudoTurn(state: LudoState): LudoState {
  if (state.winner) return state;
  return { ...state, turn: state.turn === "user" ? "maya" : "user" };
}

export type SnakesLaddersState = { user: number; maya: number; turn: Player; winner: Player | null };

export const SNAKES_AND_LADDERS: Record<number, number> = {
  4: 14, 9: 31, 20: 38, 28: 84, 40: 59, 51: 67, 63: 81, 71: 91,
  17: 7, 54: 34, 62: 19, 64: 60, 87: 24, 93: 73, 95: 75, 99: 78,
};

export function createSnakesLaddersState(): SnakesLaddersState {
  return { user: 0, maya: 0, turn: "user", winner: null };
}

export function resolveSnakesLaddersSquare(square: number) {
  return SNAKES_AND_LADDERS[square] ?? square;
}

export function applySnakesLaddersRoll(state: SnakesLaddersState, player: Player, roll: number): SnakesLaddersState {
  if (state.turn !== player || state.winner || roll < 1 || roll > 6) return state;
  const landing = state[player] + roll;
  const position = landing > 100 ? state[player] : resolveSnakesLaddersSquare(landing);
  const winner = position === 100 ? player : null;
  const next = { ...state, [player]: position, winner } as SnakesLaddersState;
  return { ...next, turn: winner ? player : roll === 6 ? player : player === "user" ? "maya" : "user" };
}

export type ConnectFourCell = "U" | "M" | "";
export type ConnectFourBoard = ConnectFourCell[][];

export function createConnectFourBoard(): ConnectFourBoard {
  return Array.from({ length: 6 }, () => Array<ConnectFourCell>(7).fill(""));
}

export function connectFourDrop(board: ConnectFourBoard, column: number, player: ConnectFourCell): ConnectFourBoard {
  if (player === "" || column < 0 || column > 6 || connectFourResult(board)) return board;
  const row = [...board].map((line, index) => ({ line, index })).reverse().find(({ line }) => !line[column])?.index;
  if (row === undefined) return board;
  return board.map((line, index) => index === row ? line.map((cell, col) => col === column ? player : cell) : [...line]);
}

/** The four winning squares as [row, column], or an empty list. */
export function connectFourLine(board: ConnectFourBoard): Array<[number, number]> {
  for (let row = 0; row < 6; row += 1) for (let col = 0; col < 7; col += 1) {
    const player = board[row][col];
    if (!player) continue;
    for (const [rowStep, colStep] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
      const line = [0, 1, 2, 3].map((step): [number, number] => [row + rowStep * step, col + colStep * step]);
      if (line.every(([r, c]) => board[r]?.[c] === player)) return line;
    }
  }
  return [];
}

export function connectFourResult(board: ConnectFourBoard): "U" | "M" | "draw" | null {
  const line = connectFourLine(board);
  if (line.length) return board[line[0][0]][line[0][1]] as "U" | "M";
  return board.every((row) => row.every(Boolean)) ? "draw" : null;
}

export function connectFourAvailableColumns(board: ConnectFourBoard) {
  return board[0].flatMap((cell, index) => cell ? [] : [index]);
}

export function immediateConnectFourMove(board: ConnectFourBoard, player: Exclude<ConnectFourCell, "">) {
  return connectFourAvailableColumns(board).find((column) => connectFourResult(connectFourDrop(board, column, player)) === player);
}

export type TileBoard = number[][];
export type TileDirection = "left" | "right" | "up" | "down";

export function create2048Board(random: () => number = Math.random): TileBoard {
  return spawn2048Tile(spawn2048Tile(Array.from({ length: 4 }, () => [0, 0, 0, 0]), random), random);
}

export function spawn2048Tile(board: TileBoard, random: () => number = Math.random): TileBoard {
  const empty = board.flatMap((row, r) => row.flatMap((cell, c) => cell ? [] : [[r, c] as const]));
  if (!empty.length) return board.map((row) => [...row]);
  const [row, col] = empty[Math.min(empty.length - 1, Math.floor(Math.max(0, Math.min(.999, random())) * empty.length))];
  return board.map((line, r) => line.map((cell, c) => r === row && c === col ? (random() < .9 ? 2 : 4) : cell));
}

function merge2048Line(line: number[]) {
  const compact = line.filter(Boolean);
  const merged: number[] = [];
  let score = 0;
  for (let index = 0; index < compact.length; index += 1) {
    if (compact[index] === compact[index + 1]) { const value = compact[index] * 2; merged.push(value); score += value; index += 1; } else merged.push(compact[index]);
  }
  return { line: [...merged, ...Array(4 - merged.length).fill(0)], score };
}

export function move2048(board: TileBoard, direction: TileDirection, random: () => number = Math.random) {
  const rotated = direction === "left" || direction === "right" ? board.map((row) => [...row]) : Array.from({ length: 4 }, (_, row) => Array.from({ length: 4 }, (_, col) => board[col][row]));
  let score = 0;
  const next = rotated.map((row) => {
    const line = direction === "right" || direction === "down" ? [...row].reverse() : row;
    const result = merge2048Line(line);
    score += result.score;
    return direction === "right" || direction === "down" ? result.line.reverse() : result.line;
  });
  const returned = direction === "left" || direction === "right" ? next : Array.from({ length: 4 }, (_, row) => Array.from({ length: 4 }, (_, col) => next[col][row]));
  const moved = returned.some((row, r) => row.some((cell, c) => cell !== board[r][c]));
  return { board: moved ? spawn2048Tile(returned, random) : returned, score, moved };
}

export function is2048GameOver(board: TileBoard) {
  if (board.flat().some((cell) => !cell)) return false;
  return !(["left", "right", "up", "down"] as TileDirection[]).some((direction) => move2048(board, direction, () => 0).moved);
}

export const WOULD_YOU_RATHER: Array<{ first: string; second: string; maya: "first" | "second"; why: string }> = [
  { first: "Always be ten minutes late", second: "Always be twenty minutes early", maya: "second", why: "Twenty spare minutes is a cup of chai." },
  { first: "Relive one good day", second: "Skip one bad day", maya: "first", why: "Bad days usually end up as good stories." },
  { first: "Give up spicy food", second: "Give up sweets", maya: "second", why: "Life without pickle is not a life." },
  { first: "Have a rewind button", second: "Have a pause button", maya: "second", why: "Rewinding would mean redoing every awkward moment." },
  { first: "Live by the sea", second: "Live in the mountains", maya: "first", why: "Noisy waves beat quiet hills." },
  { first: "Read minds for a day", second: "Be invisible for a day", maya: "second", why: "I don’t want to know what people think of my jokes." },
  { first: "Never use a phone again", second: "Never watch a film again", maya: "second", why: "Books would cover for the films." },
  { first: "Win every argument", second: "Never have to argue", maya: "second", why: "Winning still costs you the evening." },
  { first: "Cook every meal yourself", second: "Never cook again", maya: "first", why: "Midnight Maggi has to stay on the table." },
  { first: "Speak every language", second: "Play every instrument", maya: "first", why: "Imagine the street food you could ask about." },
  { first: "Always feel a bit cold", second: "Always feel a bit warm", maya: "first", why: "You can always add a blanket." },
  { first: "Know how your story ends", second: "Be surprised", maya: "second", why: "No spoilers, please." },
];

export function nextWouldYouRatherIndex(current: number) {
  return (current + 1) % WOULD_YOU_RATHER.length;
}
