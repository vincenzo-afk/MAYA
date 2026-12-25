import { LUDO_FINISH, LUDO_LAST_LAP_SQUARE, ludoTrackSquare, SNAKES_AND_LADDERS, type Player } from "./mayaExpandedGameUtils";

export type Point = [x: number, y: number];

/** The 52 lap squares on a 15 × 15 board, clockwise from the left arm, as [column, row]. */
export const LUDO_LAP: Point[] = [
  [1, 6], [2, 6], [3, 6], [4, 6], [5, 6], [6, 5], [6, 4], [6, 3], [6, 2], [6, 1], [6, 0], [7, 0], [8, 0],
  [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [9, 6], [10, 6], [11, 6], [12, 6], [13, 6], [14, 6], [14, 7], [14, 8],
  [13, 8], [12, 8], [11, 8], [10, 8], [9, 8], [8, 9], [8, 10], [8, 11], [8, 12], [8, 13], [8, 14], [7, 14], [6, 14],
  [6, 13], [6, 12], [6, 11], [6, 10], [6, 9], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8], [0, 7], [0, 6],
];

/** The player starts from the bottom-left yard and Maya from the one opposite. */
export const LUDO_LAP_OFFSET = 39;
const YARDS: Record<Player, Point[]> = {
  user: [[1.5, 10.5], [3.5, 10.5], [1.5, 12.5], [3.5, 12.5]],
  maya: [[10.5, 1.5], [12.5, 1.5], [10.5, 3.5], [12.5, 3.5]],
};

/** Top-left corner of the square a token stands on. */
export function ludoSquare(player: Player, position: number, token: number): Point {
  if (position < 0) return YARDS[player][token];
  const lap = ludoTrackSquare(player, position);
  if (lap !== null) return LUDO_LAP[(lap + LUDO_LAP_OFFSET) % 52];
  const step = Math.min(position, LUDO_FINISH) - LUDO_LAST_LAP_SQUARE;
  return player === "user" ? [7, 14 - step] : [7, step];
}

/** Every position a token passes through, so it can be shown walking. A captured token goes straight back. */
export function ludoWalk(from: number, to: number) {
  return to <= from ? (to === from ? [] : [to]) : Array.from({ length: to - from }, (_, index) => from + index + 1);
}

/** Column and row of a Snakes & Ladders square; rows alternate direction as on a real board. */
export function snakesPoint(square: number): Point {
  const index = Math.max(0, square - 1);
  const row = Math.floor(index / 10);
  return [row % 2 ? 9 - (index % 10) : index % 10, 9 - row];
}

export function snakesWalk(from: number, to: number) {
  if (from === to) return [];
  if (to === 0) return [0];
  const steps: number[] = [];
  for (let square = from + 1; square <= from + 6; square += 1) {
    steps.push(square);
    if (square === to) return steps;
    if (SNAKES_AND_LADDERS[square] === to) return [...steps, to];
  }
  return [to];
}
