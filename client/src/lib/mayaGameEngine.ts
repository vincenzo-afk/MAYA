import { Chess, type Color, type PieceSymbol } from "chess.js";
import type { MayaSettings } from "@shared/mayaSettings";
import { bestTicTacToeMove, type TicTacToeCell } from "./mayaActivityUtils";
import { applyLudoMove, connectFourResult, LUDO_FINISH, ludoLegalTokens, type ConnectFourBoard, type LudoState } from "./mayaExpandedGameUtils";
import { friendlyChessMove, friendlyConnectFourMove, friendlyLudoToken, friendlyMayaDice, friendlyTicTacToeMove, type FriendlyChessMove, type RandomSource } from "./mayaGamePolicy";

/** Maya's moves come from this file alone. No game waits for, or asks, an AI model. */
export type GameLevel = MayaSettings["games"]["level"];

const VALUE: Record<PieceSymbol, number> = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
const MATE = 100_000;
const OUT_OF_TIME = Symbol("time");

/** Material, central control, pawn progress and a king that stays home while queens are on. Positive is good for the side to move. */
function evaluateChess(game: Chess) {
  let score = 0;
  let queens = 0;
  const kings: Array<[Color, number]> = [];
  game.board().forEach((row, r) => row.forEach((piece, c) => {
    if (!piece) return;
    const centre = 3.5 - Math.max(Math.abs(r - 3.5), Math.abs(c - 3.5));
    const progress = piece.color === "w" ? 6 - r : r - 1;
    if (piece.type === "q") queens += 1;
    if (piece.type === "k") { kings.push([piece.color, centre]); return; }
    const place = piece.type === "p" ? progress * 6 + centre * 7 : piece.type === "n" ? centre * 14 : piece.type === "b" ? centre * 8 : piece.type === "q" ? centre * 2 : 0;
    score += (piece.color === "w" ? 1 : -1) * (VALUE[piece.type] + place);
  }));
  for (const [color, centre] of kings) score += (color === "w" ? 1 : -1) * centre * (queens ? -14 : 10);
  return game.turn() === "w" ? score : -score;
}

const loudness = (san: string) => (san.includes("#") ? 8 : 0) + (san.includes("=") ? 4 : 0) + (san.includes("x") ? 3 : 0) + (san.includes("+") ? 1 : 0);
const loudFirst = (moves: string[]) => moves.sort((a, b) => loudness(b) - loudness(a));

function searchChess(game: Chess, depth: number, alpha: number, beta: number, ply: number, deadline: number): number {
  if (performance.now() > deadline) throw OUT_OF_TIME;
  const moves = game.moves();
  if (!moves.length) return game.isCheck() ? -MATE + ply : 0;
  if (game.isDraw()) return 0;
  let best = -Infinity;
  if (depth <= 0) {
    // Finish exchanges before judging, or a defended piece looks free. Two extra moves are enough for a casual game.
    best = evaluateChess(game);
    if (best >= beta || depth <= -2) return best;
    alpha = Math.max(alpha, best);
  }
  for (const move of loudFirst(depth <= 0 ? moves.filter((san) => san.includes("x")) : moves)) {
    game.move(move);
    let score: number;
    try { score = -searchChess(game, depth - 1, -beta, -alpha, ply + 1, deadline); } finally { game.undo(); }
    best = Math.max(best, score);
    alpha = Math.max(alpha, score);
    if (alpha >= beta) break;
  }
  return best;
}

export function mayaChessMove(fen: string, level: GameLevel, random: RandomSource = Math.random, budgetMs = level === "sharp" ? 700 : 350): FriendlyChessMove | undefined {
  if (level === "relaxed") return friendlyChessMove(fen, random);
  const game = new Chess(fen);
  let ranked = loudFirst(game.moves()).map((san) => ({ san, score: 0 }));
  if (!ranked.length) return undefined;
  const started = performance.now();
  try {
    for (let depth = 1; depth <= (level === "sharp" ? 4 : 2); depth += 1) {
      // A slow phone still gets to see the user's answer to each move, or Maya would give pieces away.
      const deadline = started + (depth <= 2 ? Math.max(budgetMs, 2000) : budgetMs);
      const next: typeof ranked = [];
      let alpha = -Infinity;
      for (const { san } of ranked) {
        game.move(san);
        let score: number;
        // The small margin keeps near-equal moves comparable, so games do not all look the same.
        try { score = -searchChess(game, depth - 1, -Infinity, -(alpha - 40), 1, deadline); } finally { game.undo(); }
        next.push({ san, score });
        alpha = Math.max(alpha, score);
      }
      ranked = next.sort((a, b) => b.score - a.score);
      if (ranked[0].score > MATE - 100) break;
    }
  } catch (error) { if (error !== OUT_OF_TIME) throw error; }
  const close = ranked.filter(({ score }) => score >= ranked[0].score - (level === "sharp" ? 8 : 35));
  const { san } = ranked[0].score > MATE - 100 ? ranked[0] : close[Math.min(close.length - 1, Math.floor(random() * close.length))];
  const move = game.move(san);
  return { from: move.from, to: move.to, promotion: move.promotion, san: move.san, captured: move.captured };
}

const COLUMNS = [3, 2, 4, 1, 5, 0, 6];
const LINES = Array.from({ length: 42 }, (_, index) => [Math.floor(index / 7), index % 7]).flatMap(([row, col]) =>
  [[0, 1], [1, 0], [1, 1], [1, -1]].map(([dr, dc]) => [0, 1, 2, 3].map((step) => [row + dr * step, col + dc * step])))
  .filter((cells) => cells.every(([r, c]) => r >= 0 && r < 6 && c >= 0 && c < 7)).map((cells) => cells.map(([r, c]) => r * 7 + c));

const LINE_CELLS = Int8Array.from(LINES.flat());
const LINE_VALUE = [0, 1, 6, 30];

// Called for every position the search looks at, so it creates nothing.
function scoreConnect(cells: Int8Array) {
  let score = 0;
  for (let line = 0; line < LINE_CELLS.length; line += 4) {
    let maya = 0;
    let user = 0;
    for (let step = 0; step < 4; step += 1) {
      const cell = cells[LINE_CELLS[line + step]];
      if (cell === 1) maya += 1; else if (cell === -1) user += 1;
    }
    if (maya === 4) return MATE;
    if (user === 4) return -MATE;
    if (!maya || !user) score += LINE_VALUE[maya] - LINE_VALUE[user];
  }
  return score;
}

function searchConnect(cells: Int8Array, player: 1 | -1, depth: number, alpha: number, beta: number): number {
  const score = scoreConnect(cells) * player;
  if (Math.abs(score) === MATE) return score > 0 ? MATE + depth : -MATE - depth;
  const open = COLUMNS.filter((column) => !cells[column]);
  if (!depth || !open.length) return open.length ? score : 0;
  let best = -Infinity;
  for (const column of open) {
    let slot = column + 35;
    while (cells[slot]) slot -= 7;
    cells[slot] = player;
    best = Math.max(best, -searchConnect(cells, player === 1 ? -1 : 1, depth - 1, -beta, -alpha));
    cells[slot] = 0;
    alpha = Math.max(alpha, best);
    if (alpha >= beta) break;
  }
  return best;
}

export function mayaConnectFourMove(board: ConnectFourBoard, level: GameLevel, random: RandomSource = Math.random) {
  if (level === "relaxed") return friendlyConnectFourMove(board, random);
  if (connectFourResult(board)) return undefined;
  const cells = Int8Array.from(board.flat(), (cell) => cell === "M" ? 1 : cell === "U" ? -1 : 0);
  const margin = level === "sharp" ? 0 : 5;
  let best = -Infinity;
  const ranked = COLUMNS.filter((column) => !cells[column]).map((column) => {
    let slot = column + 35;
    while (cells[slot]) slot -= 7;
    cells[slot] = 1;
    const score = -searchConnect(cells, -1, level === "sharp" ? 5 : 2, -Infinity, -(best - margin - 1));
    cells[slot] = 0;
    best = Math.max(best, score);
    return { column, score };
  }).sort((a, b) => b.score - a.score);
  const close = ranked.filter(({ score }) => score >= ranked[0].score - margin);
  return close[Math.min(close.length - 1, Math.floor(random() * close.length))]?.column;
}

export function mayaTicTacToeMove(cells: TicTacToeCell[], level: GameLevel, random: RandomSource = Math.random) {
  // Perfect play can only draw or win, so an even game slips now and then.
  return level === "sharp" || (level === "even" && random() < .75) ? bestTicTacToeMove(cells) ?? undefined : friendlyTicTacToeMove(cells, random);
}

/** Only relaxed games bend the dice in the user's favour. */
export function mayaDice(level: GameLevel, random: RandomSource = Math.random) {
  return level === "relaxed" ? friendlyMayaDice(random) : 1 + Math.min(5, Math.floor(random() * 6));
}

export function mayaLudoToken(state: LudoState, roll: number, level: GameLevel, random: RandomSource = Math.random) {
  if (level === "relaxed" || (level === "even" && random() < .25)) return friendlyLudoToken(state, roll, random);
  const inYard = (positions: number[]) => positions.filter((position) => position < 0).length;
  const rate = (token: number) => {
    const next = applyLudoMove(state, "maya", token, roll);
    const caught = inYard(next.user) - inYard(state.user);
    return caught * 100 + (next.maya[token] === LUDO_FINISH ? 60 : 0) + (state.maya[token] < 0 ? 50 : 0) + next.maya[token];
  };
  return [...ludoLegalTokens(state, "maya", roll)].sort((a, b) => rate(b) - rate(a))[0];
}
