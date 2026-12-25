import { describe, expect, it } from "vitest";
import * as games from "../client/src/lib/mayaMoreGames";

const LEVELS = ["relaxed", "even", "sharp"] as const;
/** A repeatable stand-in for Math.random. */
const dice = (seed: number) => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };

describe("five in a row", () => {
  const board = (user: number[], maya: number[], turn: "user" | "maya" = "maya"): games.RowState => ({ board: Array.from({ length: 100 }, (_, cell) => user.includes(cell) ? "user" : maya.includes(cell) ? "maya" : null), turn });
  it("finds lines in every direction, but not around the edge", () => {
    for (const line of [[0, 1, 2, 3, 4], [5, 15, 25, 35, 45], [0, 11, 22, 33, 44], [9, 18, 27, 36, 45]]) { expect(games.rowOutcome(board(line, []))).toBe("user"); expect(games.rowLine(board(line, []))).toEqual(line); }
    expect(games.rowOutcome(board([7, 8, 9, 10, 11], []))).toBeNull();
  });
  it("Maya finishes her own five first, and otherwise blocks yours", () => {
    for (const level of ["even", "sharp"] as const) {
      expect(games.mayaRowMove(board([50, 51, 52, 53, 77], [20, 21, 22, 23]), level, dice(1))).toBe(24);
      expect(games.mayaRowMove(board([50, 51, 52, 53], [20, 21, 33]), level, dice(1))).toBe(54);
    }
  });
});

describe("mancala", () => {
  it("gives another turn for ending in the store and captures from the pit across", () => {
    const start = games.createMancala();
    expect(games.playMancala(start, 2)).toMatchObject({ turn: "user", pits: [4, 4, 0, 5, 5, 5, 1, 4, 4, 4, 4, 4, 4, 0] });
    expect(games.playMancala(start, 7)).toBe(start);
    const pits = [1, 0, 3, 0, 0, 0, 2, 0, 0, 0, 0, 6, 1, 4];
    expect(games.playMancala({ pits, turn: "user" }, 0)).toEqual({ pits: [0, 0, 3, 0, 0, 0, 9, 0, 0, 0, 0, 0, 1, 4], turn: "maya" });
  });
  it("skips the other store, and the last stones go to the side they are on", () => {
    const pits = [0, 0, 0, 0, 0, 9, 0, 1, 1, 1, 1, 1, 1, 0];
    const next = games.playMancala({ pits, turn: "user" }, 5);
    expect(next.pits[13]).toBe(0);
    expect(games.playMancala({ pits: [0, 0, 0, 0, 0, 1, 20, 1, 0, 0, 0, 0, 2, 24], turn: "user" }, 5).pits).toEqual([0, 0, 0, 0, 0, 0, 21, 0, 0, 0, 0, 0, 0, 27]);
  });
});

describe("crazy eights", () => {
  const card = (rank: string, suit: number) => suit * 13 + games.RANKS.indexOf(rank as "A");
  const state: games.EightsState = { hands: { user: [card("4", 0), card("8", 1), card("K", 2)], maya: [card("2", 3)] }, deck: [card("9", 3), card("5", 0)], pile: [card("4", 1)], suit: 1, turn: "user", drawn: false, passes: 0 };
  it("accepts the same rank, the same suit or an eight, which names the suit", () => {
    expect(games.layable(state)).toEqual([card("4", 0), card("8", 1)]);
    expect(games.layCard(state, card("K", 2))).toBe(state);
    expect(games.layCard(state, card("8", 1), 2)).toMatchObject({ suit: 2, turn: "maya" });
  });
  it("draws one card a turn and passes when it does not help", () => {
    const stuck = { ...state, hands: { ...state.hands, user: [card("K", 2)] } };
    const drew = games.drawCard(stuck);
    expect(drew).toMatchObject({ turn: "maya", drawn: false }); expect(drew.hands.user).toHaveLength(2);
    const helped = games.drawCard({ ...stuck, deck: [card("9", 1)] });
    expect(helped).toMatchObject({ turn: "user", drawn: true });
    expect(games.drawCard(helped)).toBe(helped);
    expect(games.keepCard(helped)).toMatchObject({ turn: "maya", drawn: false });
  });
  it("Maya keeps an eight while something else works, and names her best suit", () => {
    const hers = { ...state, turn: "maya" as const, hands: { user: [1, 2], maya: [card("8", 0), card("9", 1), card("3", 2), card("5", 2)] } };
    expect(games.mayaCardToLay(hers, "sharp")?.card).toBe(card("9", 1));
    expect(games.mayaCardToLay({ ...hers, suit: 3, pile: [card("J", 3)] }, "sharp")).toEqual({ card: card("8", 0), suit: 2 });
  });
});

describe("pig", () => {
  it("loses the pot on a one, and keeps it when banked", () => {
    const rolled = games.rollPig(games.rollPig(games.createPig(), 5), 4);
    expect(rolled).toMatchObject({ pot: 9, turn: "user" });
    expect(games.rollPig(rolled, 1)).toMatchObject({ pot: 0, turn: "maya", points: { user: 0 } });
    expect(games.bankPig(rolled)).toMatchObject({ pot: 0, turn: "maya", points: { user: 9 } });
  });
  it("Maya stops as soon as she has won", () => {
    for (const level of LEVELS) expect(games.mayaPigBanks({ ...games.createPig(), turn: "maya", points: { user: 48, maya: 46 }, pot: 4 }, level)).toBe(true);
  });
});

describe("games on your own", () => {
  it("slides a whole row, refuses a diagonal, and is always solvable", () => {
    const start: games.SlideState = { size: "Small", tiles: [1, 2, 3, 4, 5, 6, 7, 8, 0], moves: 0 };
    expect(games.slideTile(start, 6).tiles).toEqual([1, 2, 3, 4, 5, 6, 0, 7, 8]);
    expect(games.slideTile(start, 4)).toBe(start);
    for (const size of ["Small", "Normal", "Big"] as const) for (let seed = 1; seed < 20; seed += 1) {
      const { tiles } = games.createSlide(size, dice(seed));
      const side = games.TILE_SIZES[size];
      const swaps = tiles.filter(Boolean).flatMap((tile, index, all) => all.slice(index + 1).filter((later) => later < tile)).length;
      expect((side % 2 ? swaps : swaps + side - 1 - Math.floor(tiles.indexOf(0) / side)) % 2).toBe(0);
      expect(games.slideSolved({ size, tiles, moves: 0 })).toBe(false);
    }
  });
  it("switches a light and its neighbours, not across the edge", () => {
    const dark: games.LightsState = { lit: Array(25).fill(false), presses: 0, least: 1 };
    const on = (state: games.LightsState) => state.lit.flatMap((lit, cell) => lit ? [cell] : []);
    expect(on(games.pressLight(dark, 4))).toEqual([3, 4, 9]);
    expect(on(games.pressLight(dark, 12))).toEqual([7, 11, 12, 13, 17]);
    expect(games.lightsOut(games.pressLight(games.pressLight(dark, 12), 12))).toBe(true);
    for (const level of ["Easy", "Medium", "Hard"] as const) expect(games.lightsOut(games.createLights(level, dice(3)))).toBe(false);
  });
  it("follows the pattern step by step", () => {
    const grown = games.growPattern(games.growPattern(games.createPattern(), () => 0), () => .99);
    expect(grown).toMatchObject({ steps: [0, 3], showing: true });
    expect(games.pressPad(grown, 0)).toBe(grown);
    const ready = { ...grown, showing: false };
    expect(games.patternDone(games.pressPad(games.pressPad(ready, 0), 3))).toBe(true);
    expect(games.pressPad(ready, 2).over).toBe(true);
  });
  it("snake eats, cannot turn back on itself, and stops at walls and its own body", () => {
    const start = games.createSnake(dice(1));
    const ate = games.stepSnake({ ...start, food: start.body[0] + 1 }, "right", dice(2));
    expect(games.snakeScore(ate)).toBe(1); expect(ate.body).not.toContain(ate.food);
    expect(games.stepSnake(start, "left").body[0]).toBe(start.body[0] + 1);
    let state = { ...start, food: 0 };
    for (let step = 0; step < 7; step += 1) state = games.stepSnake(state);
    expect(state.over).toBe(false); expect(games.stepSnake(state).over).toBe(true);
    const square: games.SnakeState = { body: [32, 33, 48, 47], heading: "left", food: 0, over: false };
    expect(games.stepSnake(square, "down").over).toBe(false);
    expect(games.stepSnake({ ...square, body: [32, 33, 48, 47, 46] }, "down").over).toBe(true);
  });
});

describe("full games", () => {
  it.each(LEVELS)("always end, with legal and quick moves, when Maya is %s", (level) => {
    const roll = dice(11);
    const any = <T,>(items: T[]) => items[Math.floor(roll() * items.length)];
    let slowest = 0;
    const timed = <T,>(think: () => T) => { const started = performance.now(); const move = think(); slowest = Math.max(slowest, performance.now() - started); return move; };
    let row = games.createRow();
    for (let turn = 0; !games.rowOutcome(row); turn += 1) {
      const free = row.board.flatMap((cell, index) => cell ? [] : [index]);
      const next = games.playRow(row, row.turn === "user" ? any(free) : timed(() => games.mayaRowMove(row, level, roll))!);
      expect(next).not.toBe(row); expect(turn).toBeLessThan(101); row = next;
    }
    let mancala = games.createMancala();
    for (let turn = 0; !games.mancalaOutcome(mancala); turn += 1) {
      const next = games.playMancala(mancala, mancala.turn === "user" ? any(games.mancalaMoves(mancala)) : timed(() => games.mayaMancalaPit(mancala, level, roll))!);
      expect(next).not.toBe(mancala); expect(next.pits.reduce((a, b) => a + b)).toBe(48); expect(turn).toBeLessThan(300); mancala = next;
    }
    for (let round = 0; round < 40; round += 1) {
      let eights = games.createEights(roll);
      for (let turn = 0; !games.eightsOutcome(eights); turn += 1) {
        const choice = eights.turn === "maya" ? games.mayaCardToLay(eights, level, roll) : games.layable(eights).map((card) => ({ card, suit: 2 }))[0];
        const next = choice ? games.layCard(eights, choice.card, choice.suit) : games.drawCard(eights, roll);
        expect(next).not.toBe(eights); expect(turn).toBeLessThan(1500);
        expect(new Set([...next.hands.user, ...next.hands.maya, ...next.deck, ...next.pile]).size).toBe(52);
        eights = next;
      }
    }
    let pig = games.createPig();
    for (let turn = 0; !games.pigOutcome(pig); turn += 1) { pig = pig.turn === "maya" && games.mayaPigBanks(pig, level) || pig.turn === "user" && pig.pot > 12 ? games.bankPig(pig) : games.rollPig(pig, 1 + Math.floor(roll() * 6)); expect(turn).toBeLessThan(2000); }
    expect(slowest).toBeLessThan(1500);
    console.info(level, "slowest move", Math.round(slowest), "ms");
  }, 30_000);
  it("plays five in a row and Mancala better when sharp than when relaxed", () => {
    const roll = dice(21);
    let [rowWins, mancalaWins] = [0, 0];
    // The user's side is played by the relaxed Maya, seen from the other chair.
    const swap = (side: "user" | "maya" | null) => side && (side === "user" ? "maya" : "user");
    for (let round = 0; round < 6; round += 1) {
      let row = games.createRow();
      while (!games.rowOutcome(row)) row = games.playRow(row, row.turn === "maya" ? games.mayaRowMove(row, "sharp", roll)! : games.mayaRowMove({ board: row.board.map(swap), turn: "maya" }, "relaxed", roll)!);
      if (games.rowOutcome(row) === "maya") rowWins += 1;
      let mancala = games.createMancala();
      while (!games.mancalaOutcome(mancala)) mancala = games.playMancala(mancala, mancala.turn === "maya" ? games.mayaMancalaPit(mancala, "sharp", roll)! : games.mayaMancalaPit({ pits: [...mancala.pits.slice(7), ...mancala.pits.slice(0, 7)], turn: "maya" }, "relaxed", roll)! - 7);
      if (games.mancalaOutcome(mancala) === "maya") mancalaWins += 1;
    }
    expect(rowWins).toBeGreaterThanOrEqual(5); expect(mancalaWins).toBeGreaterThanOrEqual(5);
  }, 60_000);
});
