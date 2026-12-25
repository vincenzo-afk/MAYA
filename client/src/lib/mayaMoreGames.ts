import type { GameLevel } from "./mayaGameEngine";
import type { RandomSource } from "./mayaGamePolicy";
import { chooseMove, other, pick, shuffle, type Outcome, type Rules, type Side } from "./mayaTableGames";

/** Rules and Maya's moves for the second set of table games. Plain code again; no AI model is asked. */

/* Five in a row */
export const ROW_SIDE = 10;
export type RowState = { board: Array<Side | null>; turn: Side };
export const createRow = (): RowState => ({ board: Array(ROW_SIDE ** 2).fill(null), turn: "user" });
/** Every run of five squares, and the runs that each square belongs to. */
const RUNS: number[][] = [];
for (let row = 0; row < ROW_SIDE; row += 1) for (let col = 0; col < ROW_SIDE; col += 1) for (const [down, across] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
  const [endRow, endCol] = [row + down * 4, col + across * 4];
  if (endRow < ROW_SIDE && endCol >= 0 && endCol < ROW_SIDE) RUNS.push(Array.from({ length: 5 }, (_, step) => (row + down * step) * ROW_SIDE + col + across * step));
}
const RUNS_AT = Array.from({ length: ROW_SIDE ** 2 }, (_, cell) => RUNS.filter((run) => run.includes(cell)));
const winningRun = (board: RowState["board"]) => RUNS.find((run) => board[run[0]] && run.every((cell) => board[cell] === board[run[0]]));
export const rowLine = (state: RowState) => winningRun(state.board) ?? [];
export function rowOutcome(state: RowState): Outcome {
  const run = winningRun(state.board);
  return run ? state.board[run[0]] : state.board.every(Boolean) ? "draw" : null;
}
export const playRow = (state: RowState, cell: number): RowState => {
  if (state.board[cell] || rowOutcome(state)) return state;
  const board = [...state.board];
  board[cell] = state.turn;
  return { board, turn: other(state.turn) };
};
const RUN_VALUE = [1, 8, 60, 500, 20_000];
/** How much a square is worth to a side: what it builds, and what it blocks. */
function cellValue(board: RowState["board"], cell: number, side: Side) {
  let value = 0;
  for (const run of RUNS_AT[cell]) {
    let [own, theirs] = [0, 0];
    for (const at of run) { if (board[at] === side) own += 1; else if (board[at]) theirs += 1; }
    if (!theirs) value += RUN_VALUE[own] * 1.3; else if (!own) value += RUN_VALUE[theirs];
  }
  return value;
}
const rowChoices = (state: RowState) => state.board.flatMap((cell, index) => cell ? [] : [{ cell: index, value: cellValue(state.board, index, state.turn) }]).sort((a, b) => b.value - a.value);
const rowRules: Rules<RowState, number> = {
  moves: (state) => rowChoices(state).slice(0, 6).map((entry) => entry.cell), play: playRow, outcome: rowOutcome,
  score: ({ board }) => RUNS.reduce((total, run) => {
    const [hers, yours] = (["maya", "user"] as const).map((side) => run.filter((cell) => board[cell] === side).length);
    return hers && yours ? total : total + (hers ? RUN_VALUE[hers] : 0) - (yours ? RUN_VALUE[yours] : 0);
  }, 0),
};
export function mayaRowMove(state: RowState, level: GameLevel, random: RandomSource = Math.random): number | undefined {
  if (state.board.every((cell) => !cell)) return 44;
  if (level === "sharp") return chooseMove(rowRules, state, 4, 0, random);
  const choices = rowChoices(state);
  if (!choices.length) return undefined;
  if (level === "relaxed" && random() < .3) return pick(choices.slice(0, 12), random).cell;
  return pick(choices.filter((entry) => entry.value >= choices[0].value * .95), random).cell;
}

/* Mancala: pits 0 to 5 and store 6 are the user's, pits 7 to 12 and store 13 are Maya's. */
export type MancalaState = { pits: number[]; turn: Side };
export const createMancala = (): MancalaState => ({ pits: Array.from({ length: 14 }, (_, pit) => pit % 7 === 6 ? 0 : 4), turn: "user" });
export const storeOf = (side: Side) => side === "user" ? 6 : 13;
const pitsOf = (side: Side) => side === "user" ? [0, 1, 2, 3, 4, 5] : [7, 8, 9, 10, 11, 12];
export const mancalaMoves = (state: MancalaState) => pitsOf(state.turn).filter((pit) => state.pits[pit]);
export function playMancala(state: MancalaState, pit: number): MancalaState {
  if (!mancalaMoves(state).includes(pit)) return state;
  const pits = [...state.pits];
  const [store, skipped] = [storeOf(state.turn), storeOf(other(state.turn))];
  let hand = pits[pit];
  let at = pit;
  pits[pit] = 0;
  while (hand) { at = (at + 1) % 14; if (at !== skipped) { pits[at] += 1; hand -= 1; } }
  const facing = 12 - at;
  if (pitsOf(state.turn).includes(at) && pits[at] === 1 && pits[facing]) { pits[store] += pits[facing] + 1; pits[at] = pits[facing] = 0; }
  // When one side is empty, the other keeps the stones still in front of it.
  if ((["user", "maya"] as const).some((side) => pitsOf(side).every((own) => !pits[own]))) for (const side of ["user", "maya"] as const) for (const own of pitsOf(side)) { pits[storeOf(side)] += pits[own]; pits[own] = 0; }
  return { pits, turn: at === store ? state.turn : other(state.turn) };
}
export function mancalaOutcome({ pits }: MancalaState): Outcome {
  if (pits.some((stones, pit) => stones && pit % 7 !== 6)) return null;
  return pits[6] === pits[13] ? "draw" : pits[6] > pits[13] ? "user" : "maya";
}
const mancalaRules: Rules<MancalaState, number> = { moves: mancalaMoves, play: playMancala, outcome: mancalaOutcome, score: ({ pits }) => (pits[13] - pits[6]) * 10 };
export function mayaMancalaPit(state: MancalaState, level: GameLevel, random: RandomSource = Math.random) {
  if (level === "relaxed" && random() < .35) return pick(mancalaMoves(state), random);
  return chooseMove(mancalaRules, state, { relaxed: 1, even: 3, sharp: 8 }[level], 0, random);
}

/* Crazy eights: match the suit or the rank. An eight goes on anything and names the next suit. */
export const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"] as const;
export const SUITS = ["spades", "hearts", "clubs", "diamonds"] as const;
export const rankOf = (card: number) => card % 13;
export const suitOf = (card: number) => Math.floor(card / 13);
export const isEight = (card: number) => rankOf(card) === 7;
export type EightsState = { hands: Record<Side, number[]>; deck: number[]; pile: number[]; suit: number; turn: Side; drawn: boolean; passes: number };
export function createEights(random: RandomSource = Math.random): EightsState {
  const cards = shuffle(Array.from({ length: 52 }, (_, card) => card), random);
  const first = cards.findIndex((card) => !isEight(card));
  const [top] = cards.splice(first, 1);
  return { hands: { user: cards.slice(0, 6).sort((a, b) => a - b), maya: cards.slice(6, 12) }, deck: cards.slice(12), pile: [top], suit: suitOf(top), turn: "user", drawn: false, passes: 0 };
}
export const topCard = (state: EightsState) => state.pile[state.pile.length - 1];
export const canLay = (state: EightsState, card: number) => isEight(card) || suitOf(card) === state.suit || rankOf(card) === rankOf(topCard(state));
export const layable = (state: EightsState, side: Side = state.turn) => state.hands[side].filter((card) => canLay(state, card));
export function eightsOutcome({ hands, passes }: EightsState): Outcome {
  if (!hands.user.length) return "user";
  if (!hands.maya.length) return "maya";
  // Nobody can play and there is nothing left to draw: fewer cards wins.
  if (passes < 2) return null;
  return hands.user.length === hands.maya.length ? "draw" : hands.user.length < hands.maya.length ? "user" : "maya";
}
export function layCard(state: EightsState, card: number, suit = suitOf(card)): EightsState {
  if (eightsOutcome(state) || !layable(state).includes(card)) return state;
  return { ...state, hands: { ...state.hands, [state.turn]: state.hands[state.turn].filter((held) => held !== card) }, pile: [...state.pile, card], suit: isEight(card) ? suit : suitOf(card), turn: other(state.turn), drawn: false, passes: 0 };
}
/** One card a turn. The turn goes on only when the hand can play afterwards. */
export function drawCard(state: EightsState, random: RandomSource = Math.random): EightsState {
  if (eightsOutcome(state) || state.drawn) return state;
  const top = topCard(state);
  const deck = state.deck.length ? state.deck : shuffle(state.pile.slice(0, -1), random);
  const pile = state.deck.length ? state.pile : [top];
  if (!deck.length) return layable(state).length ? state : { ...state, turn: other(state.turn), passes: state.passes + 1 };
  const hand = [...state.hands[state.turn], deck[0]];
  const next = { ...state, hands: { ...state.hands, [state.turn]: state.turn === "user" ? hand.sort((a, b) => a - b) : hand }, deck: deck.slice(1), pile, drawn: true, passes: 0 };
  return layable(next).length ? next : { ...next, turn: other(state.turn), drawn: false };
}
export const keepCard = (state: EightsState): EightsState => state.drawn ? { ...state, turn: other(state.turn), drawn: false } : state;
const inSuit = (cards: number[], suit: number) => cards.filter((card) => suitOf(card) === suit && !isEight(card)).length;
/** The card Maya lays and the suit she names, or undefined when she has to draw. She never looks at the user's hand. */
export function mayaCardToLay(state: EightsState, level: GameLevel, random: RandomSource = Math.random): { card: number; suit: number } | undefined {
  const hand = state.hands.maya;
  const cards = layable(state, "maya");
  if (!cards.length) return undefined;
  const bestSuit = [0, 1, 2, 3].reduce((best, suit) => inSuit(hand, suit) > inSuit(hand, best) ? suit : best, 0);
  if (level === "relaxed") { const card = pick(cards, random); return { card, suit: isEight(card) ? pick([0, 1, 2, 3], random) : suitOf(card) }; }
  const plain = cards.filter((card) => !isEight(card));
  // Sharp keeps to the suit she holds most of, so the next turn is likely to work too.
  const card = !plain.length ? cards[0] : level === "even" ? pick(plain, random) : plain.reduce((best, entry) => inSuit(hand, suitOf(entry)) > inSuit(hand, suitOf(best)) ? entry : best);
  return { card, suit: isEight(card) ? bestSuit : suitOf(card) };
}

/* Pig: roll as often as you dare. A one loses the points of this turn. */
export const PIG_GOAL = 50;
export type PigState = { points: Record<Side, number>; pot: number; turn: Side; last: { side: Side; value: number } | null; rolls: number };
export const createPig = (): PigState => ({ points: { user: 0, maya: 0 }, pot: 0, turn: "user", last: null, rolls: 0 });
export const pigOutcome = ({ points }: PigState): Outcome => points.user >= PIG_GOAL ? "user" : points.maya >= PIG_GOAL ? "maya" : null;
export function rollPig(state: PigState, value: number): PigState {
  if (pigOutcome(state)) return state;
  const next = { ...state, last: { side: state.turn, value }, rolls: state.rolls + 1 };
  return value === 1 ? { ...next, pot: 0, turn: other(state.turn) } : { ...next, pot: state.pot + value };
}
export function bankPig(state: PigState): PigState {
  if (!state.pot || pigOutcome(state)) return state;
  return { ...state, points: { ...state.points, [state.turn]: state.points[state.turn] + state.pot }, pot: 0, turn: other(state.turn) };
}
/** Twenty is the usual point to stop: past it, a one costs more than another roll brings. */
export function mayaPigBanks({ points, pot }: PigState, level: GameLevel) {
  if (points.maya + pot >= PIG_GOAL) return true;
  if (level === "relaxed") return pot >= 9;
  if (level === "sharp" && points.user >= PIG_GOAL - 8) return false;
  return pot >= (level === "even" ? 14 : 20);
}

/* Sliding tiles. Zero is the gap. */
export const TILE_SIZES = { Small: 3, Normal: 4, Big: 5 } as const;
export type TileSize = keyof typeof TILE_SIZES;
export type SlideState = { size: TileSize; tiles: number[]; moves: number };
const solvedTiles = (side: number) => Array.from({ length: side * side }, (_, index) => (index + 1) % (side * side));
export const slideSolved = ({ size, tiles }: SlideState) => solvedTiles(TILE_SIZES[size]).every((tile, index) => tiles[index] === tile);
/** Moves every tile between the pressed one and the gap, when they share a row or a column. */
export function slideTile(state: SlideState, index: number): SlideState {
  const side = TILE_SIZES[state.size];
  const gap = state.tiles.indexOf(0);
  const sameRow = Math.floor(index / side) === Math.floor(gap / side);
  if (index === gap || (!sameRow && index % side !== gap % side)) return state;
  const step = (sameRow ? 1 : side) * Math.sign(index - gap);
  const tiles = [...state.tiles];
  for (let at = gap; at !== index; at += step) tiles[at] = tiles[at + step];
  tiles[index] = 0;
  return { ...state, tiles, moves: state.moves + 1 };
}
/** Mixed by real moves, so every puzzle can be solved. */
export function createSlide(size: TileSize, random: RandomSource = Math.random): SlideState {
  const side = TILE_SIZES[size];
  let state: SlideState = { size, tiles: solvedTiles(side), moves: 0 };
  for (let turn = 0; turn < side ** 3 * 3 || slideSolved(state); turn += 1) state = slideTile(state, Math.floor(random() * side * side));
  return { ...state, moves: 0 };
}

/* Lights out: a press switches a light and the ones beside it. */
export const LIGHT_SIDE = 5;
export type LightsState = { lit: boolean[]; presses: number; least: number };
export function pressLight(state: LightsState, index: number): LightsState {
  const [row, col] = [Math.floor(index / LIGHT_SIDE), index % LIGHT_SIDE];
  const lit = state.lit.map((on, cell) => Math.abs(Math.floor(cell / LIGHT_SIDE) - row) + Math.abs(cell % LIGHT_SIDE - col) <= 1 ? !on : on);
  return { ...state, lit, presses: state.presses + 1 };
}
export const lightsOut = (state: LightsState) => !state.lit.some(Boolean);
export const LIGHT_LEVELS = { Easy: 3, Medium: 6, Hard: 10 } as const;
export type LightLevel = keyof typeof LIGHT_LEVELS;
/** Made by pressing from dark, so it can always be undone in at most that many presses. */
export function createLights(level: LightLevel, random: RandomSource = Math.random): LightsState {
  const least = LIGHT_LEVELS[level];
  for (;;) {
    const presses = shuffle(Array.from({ length: LIGHT_SIDE ** 2 }, (_, cell) => cell), random).slice(0, least);
    const state = presses.reduce(pressLight, { lit: Array(LIGHT_SIDE ** 2).fill(false), presses: 0, least });
    if (!lightsOut(state)) return { ...state, presses: 0 };
  }
}

/* Repeat the pattern */
export type PatternState = { steps: number[]; at: number; showing: boolean; over: boolean };
export const createPattern = (): PatternState => ({ steps: [], at: 0, showing: false, over: false });
export const growPattern = (state: PatternState, random: RandomSource = Math.random): PatternState => ({ steps: [...state.steps, Math.min(3, Math.floor(random() * 4))], at: 0, showing: true, over: false });
/** After the last correct step, `at` equals the length and the pattern is ready to grow. */
export function pressPad(state: PatternState, pad: number): PatternState {
  if (state.showing || state.over || state.at >= state.steps.length) return state;
  return state.steps[state.at] === pad ? { ...state, at: state.at + 1 } : { ...state, over: true };
}
export const patternDone = (state: PatternState) => state.steps.length > 0 && state.at === state.steps.length && !state.over;

/* Snake */
export const SNAKE_SIDE = 15;
export type Heading = "up" | "down" | "left" | "right";
export type SnakeState = { body: number[]; heading: Heading; food: number; over: boolean };
const HEADINGS: Record<Heading, [number, number]> = { up: [-1, 0], down: [1, 0], left: [0, -1], right: [0, 1] };
function placeFood(body: number[], random: RandomSource) {
  const free = Array.from({ length: SNAKE_SIDE ** 2 }, (_, cell) => cell).filter((cell) => !body.includes(cell));
  return free.length ? pick(free, random) : -1;
}
export function createSnake(random: RandomSource = Math.random): SnakeState {
  const middle = Math.floor(SNAKE_SIDE ** 2 / 2);
  const body = [middle, middle - 1, middle - 2];
  return { body, heading: "right", food: placeFood(body, random), over: false };
}
export const isOpposite = (one: Heading, two: Heading) => HEADINGS[one][0] + HEADINGS[two][0] === 0 && HEADINGS[one][1] + HEADINGS[two][1] === 0;
export const snakeScore = (state: SnakeState) => state.body.length - 3;
export function stepSnake(state: SnakeState, wanted: Heading = state.heading, random: RandomSource = Math.random): SnakeState {
  if (state.over) return state;
  const heading = isOpposite(wanted, state.heading) ? state.heading : wanted;
  const [row, col] = [Math.floor(state.body[0] / SNAKE_SIDE) + HEADINGS[heading][0], state.body[0] % SNAKE_SIDE + HEADINGS[heading][1]];
  const head = row * SNAKE_SIDE + col;
  const ate = head === state.food;
  // The tail moves out of the way in the same step, unless the snake just grew.
  const rest = ate ? state.body : state.body.slice(0, -1);
  if (row < 0 || col < 0 || row >= SNAKE_SIDE || col >= SNAKE_SIDE || rest.includes(head)) return { ...state, heading, over: true };
  const body = [head, ...rest];
  const food = ate ? placeFood(body, random) : state.food;
  return { body, heading, food, over: food < 0 };
}
