import { describe, expect, it } from "vitest";
import { nextBoardIndex, swipeDirection } from "../client/src/lib/mayaBoardNavigation";

describe("board keyboard navigation", () => {
  it("moves within the board and stops at every edge", () => {
    expect(nextBoardIndex("ArrowRight", 0, 8, 64)).toBe(1);
    expect(nextBoardIndex("ArrowRight", 7, 8, 64)).toBe(7);
    expect(nextBoardIndex("ArrowLeft", 8, 8, 64)).toBe(8);
    expect(nextBoardIndex("ArrowUp", 3, 8, 64)).toBe(3);
    expect(nextBoardIndex("ArrowDown", 3, 8, 64)).toBe(11);
    expect(nextBoardIndex("ArrowDown", 60, 8, 64)).toBe(60);
    expect(nextBoardIndex("Home", 13, 8, 64)).toBe(8);
    expect(nextBoardIndex("End", 13, 8, 64)).toBe(15);
  });
  it("leaves other keys alone", () => { expect(nextBoardIndex("Enter", 3, 8, 64)).toBeNull(); expect(nextBoardIndex("5", 3, 9, 81)).toBeNull(); });
});

describe("swipes", () => {
  it("uses the stronger axis and ignores taps", () => {
    expect(swipeDirection(60, 10)).toBe("right");
    expect(swipeDirection(-60, 40)).toBe("left");
    expect(swipeDirection(5, -50)).toBe("up");
    expect(swipeDirection(5, 50)).toBe("down");
    expect(swipeDirection(8, -9)).toBeNull();
  });
});
