import { describe, expect, it } from "vitest";
import * as games from "../client/src/lib/mayaTableGames";

const LEVELS = ["relaxed", "even", "sharp"] as const;
/** A repeatable stand-in for Math.random. */
const dice = (seed: number) => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const empty = () => Array<null>(64).fill(null);

describe("checkers", () => {
  it("makes captures compulsory and lets them continue", () => {
    const board: games.Checker[] = empty();
    board[42] = { side: "user", king: false }; board[33] = board[19] = { side: "maya", king: false }; board[1] = { side: "maya", king: false };
    const start: games.CheckersState = { board, turn: "user", chain: null, quiet: 0 };
    const [first, ...rest] = games.checkersSteps(start);
    expect([first, rest]).toEqual([{ from: 42, to: 24, taken: 33 }, []]);
    expect(games.playCheckers(start, first)).toMatchObject({ turn: "maya", chain: null });
    board[33] = null; board[35] = { side: "maya", king: false };
    const jumped = games.playCheckers(start, { from: 42, to: 28, taken: 35 });
    expect(jumped).toMatchObject({ turn: "user", chain: 28 });
    expect(games.checkersSteps(jumped)).toEqual([{ from: 28, to: 10, taken: 19 }]);
  });
  it("crowns at the far row, and a side that cannot move loses", () => {
    const board: games.Checker[] = empty(); board[10] = { side: "user", king: false };
    const next = games.playCheckers({ board, turn: "user", chain: null, quiet: 0 }, { from: 10, to: 1, taken: null });
    expect(next.board[1]).toEqual({ side: "user", king: true });
    expect(games.checkersOutcome(next)).toBe("user");
  });
});

describe("reversi", () => {
  it("flips lines, refuses empty moves and skips a side that cannot play", () => {
    const start = games.createReversi();
    expect(games.reversiMoves(start).sort((a, b) => a - b)).toEqual([19, 26, 37, 44]);
    expect(games.playReversi(start, 0)).toBe(start);
    expect(games.reversiCount(games.playReversi(start, 19).board, "user")).toBe(4);
    const board: games.ReversiState["board"] = empty(); board[0] = "user"; board[1] = "maya"; board[8] = "maya";
    expect(games.playReversi({ board, turn: "user", passed: null }, 2)).toMatchObject({ turn: "user", passed: "maya" });
  });
  it("takes a corner when she plays sharp", () => {
    const board: games.ReversiState["board"] = empty(); for (const cell of [1, 28, 35, 36, 44]) board[cell] = "user"; for (const cell of [2, 27, 34, 43]) board[cell] = "maya";
    expect(games.mayaReversiMove({ board, turn: "maya", passed: null }, "sharp", dice(1))).toBe(0);
  });
});

describe("dots and boxes", () => {
  it("gives the box and another turn to whoever closes it, and Maya takes a free box", () => {
    let state = games.createDots();
    for (const line of [0, 4, 20]) state = games.playDots(state, line);
    expect(state.turn).toBe("maya");
    expect(games.mayaDotsLine(state, "sharp", dice(2))).toBe(21);
    expect(games.playDots(state, 21)).toMatchObject({ turn: "maya", boxes: expect.arrayContaining(["maya"]) });
  });
  it("shares every line between at most two boxes", () => {
    const uses = Array(40).fill(0);
    for (let box = 0; box < 16; box += 1) games.boxLines(box).forEach((line) => { uses[line] += 1; });
    expect([Math.min(...uses), Math.max(...uses), uses.reduce((a, b) => a + b)]).toEqual([1, 2, 64]);
  });
});

describe("memory", () => {
  it("keeps the turn after a pair and passes it after a miss", () => {
    const state: games.PairsState = { ...games.createPairs(dice(3)), cards: Array.from({ length: 20 }, (_, index) => Math.floor(index / 2)) };
    expect(games.turnCard(games.turnCard(state, 0, "even"), 1, "even")).toMatchObject({ turn: "user", up: [] });
    const missed = games.turnCard(games.turnCard(state, 0, "even"), 2, "even");
    expect(games.turnCard(missed, 5, "even")).toBe(missed);
    expect(games.hidePair(missed)).toMatchObject({ turn: "maya", up: [] });
  });
  it("Maya uses a pair she remembers, not one she never saw", () => {
    const state: games.PairsState = { cards: Array.from({ length: 20 }, (_, index) => Math.floor(index / 2)), owner: Array(20).fill(null), up: [], seen: [6, 7, 12], turn: "maya" };
    expect(games.mayaCard(state, dice(4))).toBe(6);
    expect(games.mayaCard({ ...state, seen: [12], up: [12] }, () => 0)).toBe(0);
  });
});

describe("battleship", () => {
  it("places every ship on the board without overlap", () => {
    for (let seed = 1; seed < 60; seed += 1) {
      const fleet = games.placeFleet(dice(seed));
      expect(fleet.map((ship) => ship.length)).toEqual(games.FLEET);
      expect(new Set(fleet.flat()).size).toBe(12);
      for (const ship of fleet) { expect(ship.every((cell) => cell >= 0 && cell < 64)).toBe(true); expect(new Set(ship.map((cell) => Math.floor(cell / 8))).size === 1 || new Set(ship.map((cell) => cell % 8)).size === 1).toBe(true); }
    }
  });
  it("follows up a hit next to it", () => {
    const state: games.SeaState = { fleets: { user: [[27, 28, 29, 30], [0, 1, 2], [8, 9, 10], [62, 63]], maya: games.placeFleet(dice(5)) }, shots: { user: [], maya: [28] }, turn: "maya" };
    for (const level of ["even", "sharp"] as const) expect([20, 27, 29, 36]).toContain(games.mayaShot(state, level, dice(6)));
  });
});

describe("full games", () => {
  const random = (seed: number) => dice(seed);
  it.each(LEVELS)("always end, with legal moves only, when Maya is %s", (level) => {
    const roll = random(7);
    const any = <T,>(items: T[]) => items[Math.floor(roll() * items.length)];
    let checkers = games.createCheckers();
    for (let turn = 0; !games.checkersOutcome(checkers); turn += 1) {
      const legal = games.checkersSteps(checkers);
      const started = performance.now();
      const step = checkers.turn === "user" ? any(legal) : games.mayaCheckersStep(checkers, level, roll)!;
      expect(performance.now() - started).toBeLessThan(2500);
      expect(legal).toContainEqual(step);
      checkers = games.playCheckers(checkers, step);
      expect(turn).toBeLessThan(500);
    }
    let reversi = games.createReversi();
    while (!games.reversiOutcome(reversi)) { const move = reversi.turn === "user" ? any(games.reversiMoves(reversi)) : games.mayaReversiMove(reversi, level, roll)!; expect(games.reversiMoves(reversi)).toContain(move); reversi = games.playReversi(reversi, move); }
    let dots = games.createDots();
    while (!games.dotsOutcome(dots)) { const line = dots.turn === "user" ? any(dots.lines.flatMap((entry, index) => entry ? [] : [index])) : games.mayaDotsLine(dots, level, roll)!; expect(dots.lines[line]).toBeNull(); dots = games.playDots(dots, line); }
    let pairs = games.createPairs(roll);
    for (let turn = 0; !games.pairsOutcome(pairs); turn += 1) { pairs = pairs.up.length === 2 ? games.hidePair(pairs) : games.turnCard(pairs, pairs.turn === "maya" ? games.mayaCard(pairs, roll)! : any(pairs.cards.flatMap((_, index) => pairs.owner[index] || pairs.up.includes(index) ? [] : [index])), level, roll); expect(turn).toBeLessThan(5000); }
    let sea = games.createSea(roll);
    while (!games.seaOutcome(sea)) { const cell = sea.turn === "maya" ? games.mayaShot(sea, level, roll) : any(Array.from({ length: 64 }, (_, index) => index).filter((index) => !sea.shots.user.includes(index))); expect(sea.shots[sea.turn]).not.toContain(cell); sea = games.fire(sea, cell); }
  });
  it("sharp Maya beats random play nearly every time", () => {
    const roll = random(8);
    let won = 0;
    for (let round = 0; round < 6; round += 1) {
      let state = games.createReversi();
      while (!games.reversiOutcome(state)) { const moves = games.reversiMoves(state); state = games.playReversi(state, state.turn === "user" ? moves[Math.floor(roll() * moves.length)] : games.mayaReversiMove(state, "sharp", roll)!); }
      if (games.reversiOutcome(state) === "maya") won += 1;
    }
    expect(won).toBeGreaterThanOrEqual(5);
  });
});

describe("quick games", () => {
  it("scores rock, paper, scissors, and reads habits only when sharp", () => {
    expect([games.handWinner("rock", "scissors"), games.handWinner("rock", "paper"), games.handWinner("paper", "rock"), games.handWinner("rock", "rock")]).toEqual(["user", "maya", "user", "draw"]);
    expect(games.mayaHand(["rock", "rock", "rock"], "sharp", () => .9)).toBe("paper");
  });
  it("never puts a mine under the first tap, and opens whole empty areas", () => {
    for (let seed = 1; seed < 40; seed += 1) for (const level of ["Easy", "Medium", "Hard"] as const) {
      const state = games.openCell(games.createMines(level), 0, dice(seed));
      expect(state.hit).toBeNull(); expect(state.open.length).toBeGreaterThan(3);
      expect(state.mines).toHaveLength(games.MINE_LEVELS[level].mines);
      const all = Array.from({ length: games.MINE_LEVELS[level].side ** 2 }, (_, cell) => cell).filter((cell) => !state.mines.includes(cell)).reduce((next, cell) => games.openCell(next, cell), state);
      expect(games.minesCleared(all)).toBe(true);
      expect(games.openCell(games.toggleFlag(state, state.mines[0]), state.mines[0]).hit).toBeNull();
      expect(games.openCell(state, state.mines[0]).hit).toBe(state.mines[0]);
    }
  });
  it("uses words that the letter buttons can spell, and stops after seven misses", () => {
    for (const [, words] of games.WORDS) for (const word of words) expect(word).toMatch(/^[a-z]{5,10}$/);
    let state: games.WordState = { clue: "Animal", word: "octopus", guessed: [] };
    for (const letter of "octpus") state = games.guessLetter(state, letter);
    expect(games.wordSolved(state)).toBe(true);
    state = { clue: "", word: "xyz", guessed: [] };
    for (const letter of "abcdefghij") state = games.guessLetter(state, letter);
    expect(games.wordMisses(state)).toBe(7);
  });
  it("knows weekdays and hears tongue twisters fairly", () => {
    expect([games.weekdayOf("1947-08-15"), games.weekdayOf("1969-07-20"), games.weekdayOf("2026-12-25")]).toEqual(["Friday", "Sunday", "Friday"]);
    expect(games.twisterScore("She sells seashells", "she sells sea shells")).toBeCloseTo(.5);
    expect(games.twisterScore("Red lorry yellow lorry", "red lorry yellow lorry")).toBe(1);
    expect(games.twisterScore("Red lorry", "")).toBe(0);
  });
});
