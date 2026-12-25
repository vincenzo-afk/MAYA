import type { GameLevel } from "./mayaGameEngine";
import type { RandomSource } from "./mayaGamePolicy";

/** Rules and Maya's moves for the table games. Everything here is plain code; no AI model is asked. */
export type Side = "user" | "maya";
export type Outcome = Side | "draw" | null;
export const other = (side: Side): Side => side === "user" ? "maya" : "user";
export const pick = <T,>(items: readonly T[], random: RandomSource) => items[Math.min(items.length - 1, Math.floor(random() * items.length))];
export function shuffle<T>(items: readonly T[], random: RandomSource = Math.random): T[] {
  const next = [...items];
  for (let index = next.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    [next[index], next[swap]] = [next[swap], next[index]];
  }
  return next;
}

/** Looks ahead with alpha-beta. A side may move twice in a row, so the turn is read from the state each time. */
export type Rules<S extends { turn: Side }, M> = { moves: (state: S) => M[]; play: (state: S, move: M) => S; outcome: (state: S) => Outcome; score: (state: S) => number };
const WIN = 100_000;
function lookAhead<S extends { turn: Side }, M>(rules: Rules<S, M>, state: S, depth: number, alpha: number, beta: number): number {
  const outcome = rules.outcome(state);
  if (outcome) return outcome === "draw" ? 0 : outcome === "maya" ? WIN + depth : -WIN - depth;
  if (depth <= 0) return rules.score(state);
  const mine = state.turn === "maya";
  let best = mine ? -Infinity : Infinity;
  for (const move of rules.moves(state)) {
    const value = lookAhead(rules, rules.play(state, move), depth - 1, alpha, beta);
    if (mine) { best = Math.max(best, value); alpha = Math.max(alpha, value); } else { best = Math.min(best, value); beta = Math.min(beta, value); }
    if (alpha >= beta) break;
  }
  return best;
}
export function chooseMove<S extends { turn: Side }, M>(rules: Rules<S, M>, state: S, depth: number, margin: number, random: RandomSource): M | undefined {
  let best = -Infinity;
  // Moves clearly worse than the best so far need no exact value, which saves most of the work.
  const ranked = rules.moves(state).map((move) => {
    const value = lookAhead(rules, rules.play(state, move), depth - 1, best - margin - 1, Infinity);
    best = Math.max(best, value);
    return { move, value };
  });
  if (!ranked.length) return undefined;
  return pick(ranked.filter((entry) => entry.value >= best - margin), random).move;
}

/* Checkers: captures are compulsory, a capture may go on, and a piece that is crowned stops there. */
export type Checker = { side: Side; king: boolean } | null;
export type CheckersState = { board: Checker[]; turn: Side; chain: number | null; quiet: number };
export type CheckersStep = { from: number; to: number; taken: number | null };
export const isDarkSquare = (index: number) => (Math.floor(index / 8) + index % 8) % 2 === 1;

export const createCheckers = (): CheckersState => ({
  board: Array.from({ length: 64 }, (_, index) => !isDarkSquare(index) ? null : index < 24 ? { side: "maya", king: false } : index >= 40 ? { side: "user", king: false } : null),
  turn: "user", chain: null, quiet: 0,
});
export function checkersSteps(state: CheckersState): CheckersStep[] {
  const slides: CheckersStep[] = [];
  const jumps: CheckersStep[] = [];
  state.board.forEach((piece, from) => {
    if (piece?.side !== state.turn || (state.chain !== null && state.chain !== from)) return;
    const [row, col] = [Math.floor(from / 8), from % 8];
    for (const dr of piece.king ? [-1, 1] : [piece.side === "user" ? -1 : 1]) for (const dc of [-1, 1]) {
      const at = (step: number) => { const [r, c] = [row + dr * step, col + dc * step]; return r >= 0 && r < 8 && c >= 0 && c < 8 ? r * 8 + c : -1; };
      const [near, far] = [at(1), at(2)];
      if (near < 0) continue;
      if (!state.board[near]) slides.push({ from, to: near, taken: null });
      else if (state.board[near]!.side !== piece.side && far >= 0 && !state.board[far]) jumps.push({ from, to: far, taken: near });
    }
  });
  return jumps.length || state.chain !== null ? jumps : slides;
}
export function playCheckers(state: CheckersState, step: CheckersStep): CheckersState {
  const board = [...state.board];
  const piece = board[step.from]!;
  const crowned = !piece.king && (piece.side === "user" ? step.to < 8 : step.to >= 56);
  board[step.from] = null;
  board[step.to] = crowned ? { ...piece, king: true } : piece;
  if (step.taken !== null) {
    board[step.taken] = null;
    const next: CheckersState = { board, turn: state.turn, chain: step.to, quiet: 0 };
    if (!crowned && checkersSteps(next).length) return next;
  }
  return { board, turn: other(state.turn), chain: null, quiet: step.taken !== null || !piece.king ? 0 : state.quiet + 1 };
}
export function checkersOutcome(state: CheckersState): Outcome {
  if (!checkersSteps(state).length) return other(state.turn);
  return state.quiet >= 40 ? "draw" : null;
}
const checkersRules: Rules<CheckersState, CheckersStep> = {
  moves: checkersSteps, play: playCheckers, outcome: checkersOutcome,
  score: ({ board }) => board.reduce((sum, piece, index) => {
    if (!piece) return sum;
    const row = Math.floor(index / 8);
    const value = piece.king ? 170 + (row > 1 && row < 6 ? 8 : 0) : 100 + (piece.side === "maya" ? row : 7 - row) * 4;
    return sum + (piece.side === "maya" ? value : -value);
  }, 0),
};
export function mayaCheckersStep(state: CheckersState, level: GameLevel, random: RandomSource = Math.random) {
  if (level === "relaxed") return random() < .6 ? pick(checkersSteps(state), random) : chooseMove(checkersRules, state, 1, 10, random);
  return chooseMove(checkersRules, state, level === "sharp" ? 6 : 3, level === "sharp" ? 3 : 12, random);
}

/* Reversi */
export type ReversiState = { board: Array<Side | null>; turn: Side; passed: Side | null };
const AROUND = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
export function reversiFlips(board: ReversiState["board"], index: number, side: Side): number[] {
  if (board[index]) return [];
  const flips: number[] = [];
  for (const [dr, dc] of AROUND) {
    const line: number[] = [];
    let [r, c] = [Math.floor(index / 8) + dr, index % 8 + dc];
    while (r >= 0 && r < 8 && c >= 0 && c < 8 && board[r * 8 + c] === other(side)) { line.push(r * 8 + c); r += dr; c += dc; }
    if (line.length && r >= 0 && r < 8 && c >= 0 && c < 8 && board[r * 8 + c] === side) flips.push(...line);
  }
  return flips;
}
/** Called for every square of every position the search looks at, so it creates nothing. */
function canPlace(board: ReversiState["board"], index: number, side: Side) {
  if (board[index]) return false;
  const [row, col] = [index >> 3, index & 7];
  for (let way = 0; way < 8; way += 1) {
    const [dr, dc] = AROUND[way];
    let r = row + dr;
    let c = col + dc;
    let between = 0;
    while (r >= 0 && r < 8 && c >= 0 && c < 8 && board[r * 8 + c] && board[r * 8 + c] !== side) { between += 1; r += dr; c += dc; }
    if (between && r >= 0 && r < 8 && c >= 0 && c < 8 && board[r * 8 + c] === side) return true;
  }
  return false;
}
/** The most promising squares come first, which lets the search skip more. */
const SQUARES = Array.from({ length: 64 }, (_, index) => index);
const placesFor = (board: ReversiState["board"], side: Side) => SQUARES.filter((index) => canPlace(board, index, side));
const canPlay = (board: ReversiState["board"], side: Side) => SQUARES.some((index) => canPlace(board, index, side));
export const reversiMoves = (state: ReversiState) => placesFor(state.board, state.turn);
export function createReversi(): ReversiState {
  const board: ReversiState["board"] = Array(64).fill(null);
  board[27] = board[36] = "maya"; board[28] = board[35] = "user";
  return { board, turn: "user", passed: null };
}
export function playReversi(state: ReversiState, index: number): ReversiState {
  const flips = reversiFlips(state.board, index, state.turn);
  if (!flips.length) return state;
  const board = [...state.board];
  for (const cell of [index, ...flips]) board[cell] = state.turn;
  const next = other(state.turn);
  // A side with nowhere to play is skipped, unless nobody can play and the game is over.
  return canPlay(board, next) || !canPlay(board, state.turn) ? { board, turn: next, passed: null } : { board, turn: state.turn, passed: next };
}
export const reversiCount = (board: ReversiState["board"], side: Side) => board.filter((cell) => cell === side).length;
export function reversiOutcome(state: ReversiState): Outcome {
  if (canPlay(state.board, state.turn)) return null;
  const lead = reversiCount(state.board, "maya") - reversiCount(state.board, "user");
  return lead > 0 ? "maya" : lead < 0 ? "user" : "draw";
}
/** Corners can never be flipped back; the squares beside them usually give one away. */
const PLACE_VALUE = [90, -25, 10, 6, -25, -45, 1, 1, 10, 1, 4, 2, 6, 1, 2, 1];
const placeValue = (index: number) => { const [r, c] = [Math.floor(index / 8), index % 8].map((part) => Math.min(part, 7 - part)); return PLACE_VALUE[r * 4 + c]; };
SQUARES.sort((a, b) => placeValue(b) - placeValue(a));
const reversiRules: Rules<ReversiState, number> = {
  moves: reversiMoves, play: playReversi, outcome: reversiOutcome,
  score: ({ board }) => board.reduce((sum, cell, index) => cell ? sum + (cell === "maya" ? placeValue(index) : -placeValue(index)) : sum, 0) + 6 * (placesFor(board, "maya").length - placesFor(board, "user").length),
};
export function mayaReversiMove(state: ReversiState, level: GameLevel, random: RandomSource = Math.random) {
  if (level === "relaxed") return pick(reversiMoves(state), random) as number | undefined;
  return chooseMove(reversiRules, state, level === "sharp" ? 4 : 2, level === "sharp" ? 2 : 14, random);
}

/* Dots and boxes on a 4 by 4 field: 20 lines across first, then 20 lines down. */
export const BOX_SIDE = 4;
export type DotsState = { lines: Array<Side | null>; boxes: Array<Side | null>; turn: Side };
export const createDots = (): DotsState => ({ lines: Array(40).fill(null), boxes: Array(16).fill(null), turn: "user" });
export const boxLines = (box: number) => { const [row, col] = [Math.floor(box / 4), box % 4]; return [box, box + 4, 20 + row * 5 + col, 21 + row * 5 + col]; };
const sidesDrawn = (lines: DotsState["lines"], box: number) => boxLines(box).filter((line) => lines[line]).length;
export function playDots(state: DotsState, line: number): DotsState {
  if (state.lines[line]) return state;
  const lines = [...state.lines]; lines[line] = state.turn;
  const boxes = state.boxes.map((owner, box) => owner ?? (sidesDrawn(lines, box) === 4 ? state.turn : null));
  const scored = boxes.some((owner, box) => owner !== state.boxes[box]);
  return { lines, boxes, turn: scored ? state.turn : other(state.turn) };
}
export const dotsCount = (state: DotsState, side: Side) => state.boxes.filter((owner) => owner === side).length;
export function dotsOutcome(state: DotsState): Outcome {
  if (state.boxes.some((owner) => !owner)) return null;
  const lead = dotsCount(state, "maya") - dotsCount(state, "user");
  return lead > 0 ? "maya" : lead < 0 ? "user" : "draw";
}
export function mayaDotsLine(state: DotsState, level: GameLevel, random: RandomSource = Math.random): number | undefined {
  const free = state.lines.flatMap((line, index) => line ? [] : [index]);
  if (!free.length) return undefined;
  if (level === "relaxed" && random() < .5) return pick(free, random);
  const taking = free.filter((line) => state.boxes.some((_, box) => boxLines(box).includes(line) && sidesDrawn(state.lines, box) === 3));
  if (taking.length) return pick(taking, random);
  const gifts = free.filter((line) => !state.boxes.some((_, box) => boxLines(box).includes(line) && sidesDrawn(state.lines, box) === 2));
  if (gifts.length) return pick(gifts, random);
  if (level !== "sharp") return pick(free, random);
  // Every line now gives something away, so open the shortest run of boxes.
  const cost = (line: number) => {
    let next = playDots(state, line);
    let given = 0;
    for (;;) {
      const box = next.boxes.findIndex((owner, index) => !owner && sidesDrawn(next.lines, index) === 3);
      if (box < 0) return given;
      next = playDots(next, boxLines(box).find((side) => !next.lines[side])!);
      given += 1;
    }
  };
  const costs = free.map((line) => ({ line, cost: cost(line) }));
  const least = Math.min(...costs.map((entry) => entry.cost));
  return pick(costs.filter((entry) => entry.cost === least), random).line;
}

/* Memory: 20 cards, ten pairs. */
export type PairsState = { cards: number[]; owner: Array<Side | null>; up: number[]; seen: number[]; turn: Side };
export const createPairs = (random: RandomSource = Math.random): PairsState => ({ cards: shuffle(Array.from({ length: 20 }, (_, index) => index % 10), random), owner: Array(20).fill(null), up: [], seen: [], turn: "user" });
const RECALL = { relaxed: .35, even: .7, sharp: .95 };
/** Maya notices each turned card, whoever turned it, and forgets some of them right away. */
export function turnCard(state: PairsState, card: number, level: GameLevel, random: RandomSource = Math.random): PairsState {
  if (state.up.length > 1 || state.up.includes(card) || state.owner[card]) return state;
  const up = [...state.up, card];
  const seen = state.seen.includes(card) || random() > RECALL[level] ? state.seen : [...state.seen, card];
  if (up.length < 2 || state.cards[up[0]] !== state.cards[up[1]]) return { ...state, up, seen };
  return { ...state, up: [], seen: seen.filter((entry) => !up.includes(entry)), owner: state.owner.map((owner, index) => up.includes(index) ? state.turn : owner) };
}
export const hidePair = (state: PairsState): PairsState => state.up.length < 2 ? state : { ...state, up: [], turn: other(state.turn) };
export const pairsCount = (state: PairsState, side: Side) => state.owner.filter((owner) => owner === side).length / 2;
export function pairsOutcome(state: PairsState): Outcome {
  if (state.owner.some((owner) => !owner)) return null;
  const lead = pairsCount(state, "maya") - pairsCount(state, "user");
  return lead > 0 ? "maya" : lead < 0 ? "user" : "draw";
}
/** Uses only cards she has seen and kept in mind, never the hidden ones. */
export function mayaCard(state: PairsState, random: RandomSource = Math.random): number | undefined {
  const down = state.cards.flatMap((_, index) => state.owner[index] || state.up.includes(index) ? [] : [index]);
  const known = down.filter((index) => state.seen.includes(index));
  const fresh = down.filter((index) => !state.seen.includes(index));
  const match = state.up.length
    ? known.find((index) => state.cards[index] === state.cards[state.up[0]])
    : known.find((index) => known.some((mate) => mate !== index && state.cards[mate] === state.cards[index]));
  return match ?? pick(fresh.length ? fresh : down, random);
}

/* Battleship on 8 by 8 */
export const FLEET = [4, 3, 3, 2];
export type Fleet = number[][];
export type SeaState = { fleets: Record<Side, Fleet>; shots: Record<Side, number[]>; turn: Side };
export function placeFleet(random: RandomSource = Math.random): Fleet {
  const taken = new Set<number>();
  return FLEET.map((length) => {
    for (;;) {
      const across = random() < .5;
      const [a, b] = [Math.floor(random() * 8), Math.floor(random() * (9 - length))];
      const cells = Array.from({ length }, (_, step) => across ? a * 8 + b + step : (b + step) * 8 + a);
      if (cells.some((cell) => taken.has(cell))) continue;
      cells.forEach((cell) => taken.add(cell));
      return cells;
    }
  });
}
export const createSea = (random: RandomSource = Math.random): SeaState => ({ fleets: { user: placeFleet(random), maya: placeFleet(random) }, shots: { user: [], maya: [] }, turn: "user" });
export const sunkShips = (state: SeaState, shooter: Side) => state.fleets[other(shooter)].filter((ship) => ship.every((cell) => state.shots[shooter].includes(cell)));
export const isHit = (state: SeaState, shooter: Side, cell: number) => state.shots[shooter].includes(cell) && state.fleets[other(shooter)].flat().includes(cell);
export function fire(state: SeaState, cell: number): SeaState {
  if (state.shots[state.turn].includes(cell)) return state;
  return { ...state, shots: { ...state.shots, [state.turn]: [...state.shots[state.turn], cell] }, turn: other(state.turn) };
}
export const seaOutcome = (state: SeaState): Outcome => (["user", "maya"] as const).find((side) => sunkShips(state, side).length === FLEET.length) ?? null;
/** Knows only her own shots, what they hit and which ships have sunk. */
export function mayaShot(state: SeaState, level: GameLevel, random: RandomSource = Math.random): number {
  const shots = new Set(state.shots.maya);
  const open = Array.from({ length: 64 }, (_, index) => index).filter((cell) => !shots.has(cell));
  const sunk = sunkShips(state, "maya");
  const wounded = state.shots.maya.filter((cell) => isHit(state, "maya", cell) && !sunk.flat().includes(cell));
  if (level === "relaxed" && random() < .6) return pick(open, random);
  const afloat = [...FLEET];
  sunk.forEach((ship) => afloat.splice(afloat.indexOf(ship.length), 1));
  const weight = new Map(open.map((cell) => [cell, 0]));
  for (const length of afloat) for (const step of [1, 8]) for (let start = 0; start < 64; start += 1) {
    if (step === 1 ? start % 8 + length > 8 : Math.floor(start / 8) + length > 8) continue;
    const cells = Array.from({ length }, (_, index) => start + index * step);
    if (cells.some((cell) => shots.has(cell) && !wounded.includes(cell))) continue;
    const hits = cells.filter((cell) => wounded.includes(cell)).length;
    if (wounded.length && !hits) continue;
    for (const cell of cells) if (weight.has(cell)) weight.set(cell, weight.get(cell)! + (hits ? 50 ** hits : 1));
  }
  const best = Math.max(...Array.from(weight.values()));
  // An even opponent finishes a ship she has hit but searches the open water at random.
  return level === "sharp" || wounded.length ? pick(open.filter((cell) => weight.get(cell) === best), random) : pick(open, random);
}

/* Rock paper scissors, first to five */
export const HANDS = ["rock", "paper", "scissors"] as const;
export type Hand = (typeof HANDS)[number];
export const handWinner = (user: Hand, maya: Hand): Side | "draw" => user === maya ? "draw" : (HANDS.indexOf(user) + 2) % 3 === HANDS.indexOf(maya) ? "user" : "maya";
/** Chosen from earlier rounds only. The hand the user is about to play is never passed in. */
export function mayaHand(earlier: Hand[], level: GameLevel, random: RandomSource = Math.random): Hand {
  const last = earlier[earlier.length - 1];
  if (!last || level === "relaxed" || random() < (level === "sharp" ? .25 : .6)) return pick(HANDS, random);
  const followed = earlier.filter((_, index) => index > 0 && earlier[index - 1] === last);
  const counts = HANDS.map((hand) => (followed.length ? followed : earlier).filter((entry) => entry === hand).length);
  return HANDS[(counts.indexOf(Math.max(...counts)) + 1) % 3];
}

/* Minesweeper */
export const MINE_LEVELS = { Easy: { side: 8, mines: 9 }, Medium: { side: 9, mines: 14 }, Hard: { side: 10, mines: 21 } } as const;
export type MineLevel = keyof typeof MINE_LEVELS;
export type MinesState = { level: MineLevel; mines: number[]; open: number[]; flags: number[]; hit: number | null };
export const createMines = (level: MineLevel): MinesState => ({ level, mines: [], open: [], flags: [], hit: null });
export function neighbours(index: number, side: number) {
  const [row, col] = [Math.floor(index / side), index % side];
  return AROUND.map(([dr, dc]) => [row + dr, col + dc]).filter(([r, c]) => r >= 0 && r < side && c >= 0 && c < side).map(([r, c]) => r * side + c);
}
export const minesNear = (state: MinesState, index: number) => neighbours(index, MINE_LEVELS[state.level].side).filter((cell) => state.mines.includes(cell)).length;
export const minesCleared = (state: MinesState) => state.hit === null && state.open.length === MINE_LEVELS[state.level].side ** 2 - MINE_LEVELS[state.level].mines;
export function openCell(state: MinesState, index: number, random: RandomSource = Math.random): MinesState {
  if (state.hit !== null || state.open.includes(index) || state.flags.includes(index)) return state;
  const { side, mines: count } = MINE_LEVELS[state.level];
  // Mines are laid after the first tap, away from it, so nobody loses on the first square.
  const mines = state.mines.length ? state.mines : shuffle(Array.from({ length: side * side }, (_, cell) => cell).filter((cell) => cell !== index && !neighbours(index, side).includes(cell)), random).slice(0, count);
  if (mines.includes(index)) return { ...state, mines, hit: index };
  const next = { ...state, mines };
  const open = new Set(state.open);
  const queue = [index];
  while (queue.length) {
    const cell = queue.pop()!;
    if (open.has(cell) || state.flags.includes(cell)) continue;
    open.add(cell);
    if (!minesNear(next, cell)) queue.push(...neighbours(cell, side));
  }
  return { ...next, open: Array.from(open) };
}
export const toggleFlag = (state: MinesState, index: number): MinesState => state.hit !== null || state.open.includes(index) ? state : { ...state, flags: state.flags.includes(index) ? state.flags.filter((cell) => cell !== index) : [...state.flags, index] };

/* Guess the word */
export const WORDS: Array<[clue: string, words: string[]]> = [
  ["Food", ["biryani", "pancake", "samosa", "noodles", "chocolate", "omelette", "sandwich", "pickle", "popcorn", "jalebi"]],
  ["Animal", ["elephant", "peacock", "squirrel", "dolphin", "leopard", "hedgehog", "buffalo", "octopus", "sparrow", "mongoose"]],
  ["Around the house", ["cupboard", "mirror", "blanket", "kettle", "curtain", "doorbell", "pillow", "ladder", "umbrella", "scissors"]],
  ["Place", ["airport", "library", "museum", "station", "stadium", "bakery", "island", "village", "hospital", "cinema"]],
  ["Something you do", ["whistle", "juggle", "whisper", "gallop", "sneeze", "stumble", "borrow", "celebrate", "wander", "scribble"]],
  ["Outdoors", ["thunder", "volcano", "waterfall", "desert", "rainbow", "glacier", "monsoon", "meadow", "horizon", "lightning"]],
];
export const MISSES_ALLOWED = 7;
export type WordState = { clue: string; word: string; guessed: string[] };
export function createWord(previous = "", random: RandomSource = Math.random): WordState {
  const [clue, words] = pick(WORDS, random);
  return { clue, word: pick(words.filter((word) => word !== previous), random), guessed: [] };
}
export const wordMisses = (state: WordState) => state.guessed.filter((letter) => !state.word.includes(letter)).length;
export const wordSolved = (state: WordState) => Array.from(state.word).every((letter) => state.guessed.includes(letter));
export const guessLetter = (state: WordState, letter: string): WordState => /^[a-z]$/.test(letter) && !state.guessed.includes(letter) && !wordSolved(state) && wordMisses(state) < MISSES_ALLOWED ? { ...state, guessed: [...state.guessed, letter] } : state;

/* Weekdays and tongue twisters */
export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
export const weekdayOf = (date: string) => WEEKDAYS[(new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7];
export const DATES: Array<[date: string, event: string]> = [
  ["1947-08-15", "India became independent"], ["1969-07-20", "People first landed on the Moon"], ["1983-06-25", "India won its first cricket World Cup"], ["1989-11-09", "The Berlin Wall opened"],
  ["2000-01-01", "The year 2000 began"], ["2011-04-02", "India won the World Cup in Mumbai"], ["2023-08-23", "Chandrayaan-3 landed on the Moon"], ["1950-01-26", "India became a republic"], ["2007-06-29", "The first iPhone went on sale"], ["1912-04-15", "The Titanic sank"],
];
export const TWISTERS = [
  "She sells seashells by the seashore", "Red lorry yellow lorry red lorry yellow lorry", "How much wood would a woodchuck chuck if a woodchuck could chuck wood", "Peter Piper picked a peck of pickled peppers",
  "Fuzzy Wuzzy was a bear Fuzzy Wuzzy had no hair", "I scream you scream we all scream for ice cream", "Six slippery snails slid slowly seaward", "Fresh fried fish fish fresh fried",
];
/** Share of the words that were heard in the right order, from 0 to 1. */
export function twisterScore(phrase: string, heard: string) {
  const words = (text: string) => text.toLowerCase().match(/[a-z']+/g) ?? [];
  const [want, got] = [words(phrase), words(heard)];
  let row = Array<number>(got.length + 1).fill(0);
  for (const word of want) { const next = [0]; got.forEach((entry, index) => next.push(entry === word ? row[index] + 1 : Math.max(row[index + 1], next[index]))); row = next; }
  return row[got.length] / Math.max(want.length, got.length);
}
