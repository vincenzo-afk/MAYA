export type TicTacToeCell = "X" | "O" | "";

export const SUDOKU_DIFFICULTIES = { Easy: 38, Medium: 48, Hard: 56 } as const;
export type SudokuDifficulty = keyof typeof SUDOKU_DIFFICULTIES;

export const SOLUTION = [
  [5, 3, 4, 6, 7, 8, 9, 1, 2], [6, 7, 2, 1, 9, 5, 3, 4, 8], [1, 9, 8, 3, 4, 2, 5, 6, 7],
  [8, 5, 9, 7, 6, 1, 4, 2, 3], [4, 2, 6, 8, 5, 3, 7, 9, 1], [7, 1, 3, 9, 2, 4, 8, 5, 6],
  [9, 6, 1, 5, 3, 7, 2, 8, 4], [2, 8, 7, 4, 1, 9, 6, 3, 5], [3, 4, 5, 2, 8, 6, 1, 7, 9],
];

function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const next = [...items];
  for (let index = next.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [next[index], next[other]] = [next[other], next[index]];
  }
  return next;
}

/** Relabels digits and reorders rows and columns within the rules, giving a different valid solution each round. */
function createSudokuSolution(random: () => number) {
  const digits = shuffled([1, 2, 3, 4, 5, 6, 7, 8, 9], random);
  const lines = () => shuffled([0, 1, 2], random).flatMap((band) => shuffled([0, 1, 2], random).map((line) => band * 3 + line));
  const rows = lines();
  const cols = lines();
  return rows.map((row) => cols.map((col) => digits[SOLUTION[row][col] - 1]));
}

/** Counts solutions up to the limit, always branching on the most constrained empty cell. */
export function countSudokuSolutions(board: number[][], limit = 2): number {
  // Each mask holds the digits already used in a row, column, or box.
  const rows = Array<number>(9).fill(0);
  const cols = Array<number>(9).fill(0);
  const boxes = Array<number>(9).fill(0);
  const empty: number[] = [];
  const boxOf = (row: number, col: number) => Math.floor(row / 3) * 3 + Math.floor(col / 3);
  const toggle = (row: number, col: number, bit: number) => { rows[row] ^= bit; cols[col] ^= bit; boxes[boxOf(row, col)] ^= bit; };
  board.forEach((line, row) => line.forEach((digit, col) => { if (digit) toggle(row, col, 1 << digit); else empty.push(row * 9 + col); }));

  const search = (remaining: number, wanted: number): number => {
    if (!remaining) return 1;
    let best = 0;
    let bestOptions = 0;
    let bestCount = 10;
    for (let index = 0; index < remaining && bestCount > 1; index += 1) {
      const row = Math.floor(empty[index] / 9);
      const col = empty[index] % 9;
      const options = 0b1111111110 & ~(rows[row] | cols[col] | boxes[boxOf(row, col)]);
      let count = 0;
      for (let bits = options; bits; bits &= bits - 1) count += 1;
      if (count < bestCount) { best = index; bestOptions = options; bestCount = count; }
    }
    const cell = empty[best];
    empty[best] = empty[remaining - 1];
    empty[remaining - 1] = cell;
    let found = 0;
    for (let bits = bestOptions; bits && found < wanted; bits &= bits - 1) {
      const bit = bits & -bits;
      toggle(Math.floor(cell / 9), cell % 9, bit);
      found += search(remaining - 1, wanted - found);
      toggle(Math.floor(cell / 9), cell % 9, bit);
    }
    return found;
  };
  return search(empty.length, limit);
}

export function createSudoku(difficulty: SudokuDifficulty, random: () => number = Math.random) {
  const blanks = SUDOKU_DIFFICULTIES[difficulty];
  for (;;) {
    const solution = createSudokuSolution(random);
    const board = solution.map((row) => [...row]);
    let removed = 0;
    for (const cell of shuffled(Array.from({ length: 81 }, (_, index) => index), random)) {
      if (removed === blanks) break;
      const row = Math.floor(cell / 9);
      const col = cell % 9;
      board[row][col] = 0;
      if (countSudokuSolutions(board) === 1) removed += 1; else board[row][col] = solution[row][col];
    }
    // Some solutions cannot reach the hardest blank count with one answer, so start from another one.
    if (removed === blanks) return { board, solution, givens: board.map((row) => row.map(Boolean)) };
  }
}

export type MathProblem = { left: number; right: number };

export function createMathProblem(random: () => number = Math.random): MathProblem {
  return { left: 12 + Math.floor(random() * 87), right: 3 + Math.floor(random() * 7) };
}

export function mathClue({ left, right }: MathProblem) {
  const tens = Math.floor(left / 10) * 10;
  return left % 10 ? `${tens} × ${right} is ${tens * right}, then add ${left % 10} × ${right}.` : `${left / 10} × ${right} is ${left / 10 * right}, then add a zero.`;
}

const YOUTUBE_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "www.youtube-nocookie.com"]);

export function youtubeId(url: string) {
  let parsed: URL;
  try { parsed = new URL(url.trim()); } catch { return ""; }
  const [first, second] = parsed.pathname.split("/").filter(Boolean);
  const id = parsed.hostname === "youtu.be" ? first
    : !YOUTUBE_HOSTS.has(parsed.hostname) ? ""
    : ["shorts", "embed", "live"].includes(first) ? second
    : parsed.searchParams.get("v");
  return id && /^[\w-]{11}$/.test(id) ? id : "";
}

const WIN_LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]] as const;

export function ticTacToeLine(cells: TicTacToeCell[]): number[] {
  return [...WIN_LINES.find(([a, b, c]) => cells[a] && cells[a] === cells[b] && cells[b] === cells[c]) ?? []];
}

/** Indexes (0–80) of filled cells that repeat a digit in their row, column or box. */
export function sudokuConflicts(board: number[][]) {
  const clashes = new Set<number>();
  const seen = new Map<string, number>();
  board.forEach((row, r) => row.forEach((digit, c) => {
    if (!digit) return;
    for (const unit of [`r${r}`, `c${c}`, `b${Math.floor(r / 3)}${Math.floor(c / 3)}`]) {
      const key = `${unit}:${digit}`;
      const earlier = seen.get(key);
      if (earlier === undefined) seen.set(key, r * 9 + c);
      else { clashes.add(earlier); clashes.add(r * 9 + c); }
    }
  }));
  return clashes;
}

export function ticTacToeResult(cells: TicTacToeCell[]) {
  const line = ticTacToeLine(cells);
  if (line.length) return cells[line[0]] as Exclude<TicTacToeCell, "">;
  return cells.every(Boolean) ? "draw" : null;
}

export function applyUserTicTacToeMove(cells: TicTacToeCell[], index: number) {
  if (cells[index] || ticTacToeResult(cells)) return cells;
  const next = [...cells];
  next[index] = "X";
  return next;
}

export function bestTicTacToeMove(cells: TicTacToeCell[]) {
  const score = (board: TicTacToeCell[], maximizing: boolean): number => {
    const result = ticTacToeResult(board);
    if (result === "O") return 10;
    if (result === "X") return -10;
    if (result === "draw") return 0;
    const free = board.map((cell, index) => cell ? -1 : index).filter((index) => index >= 0);
    const values = free.map((index) => { const next = [...board]; next[index] = maximizing ? "O" : "X"; return score(next, !maximizing); });
    return maximizing ? Math.max(...values) : Math.min(...values);
  };
  const options = cells.map((cell, index) => cell ? -1 : index).filter((index) => index >= 0);
  return options.map((index) => { const next = [...cells]; next[index] = "O"; return { index, score: score(next, false) }; }).sort((a, b) => b.score - a.score)[0]?.index;
}
