import type { GameIconName } from "@/components/games/GameIcon";

/** Every activity, in the order and under the headings shown in the games window. */
export const GAME_GROUPS: Array<[title: string, games: Array<[GameIconName, string]>]> = [
  ["Against each other", [["chess", "Chess"], ["checkers", "Checkers"], ["ludo", "Ludo"], ["snakesLadders", "Snakes & ladders"], ["connectFour", "Connect four"], ["fiveInARow", "Five in a row"], ["reversi", "Reversi"], ["mancala", "Mancala"], ["eights", "Crazy eights"], ["battleship", "Battleship"], ["dots", "Dots and boxes"], ["memory", "Memory"], ["pig", "Pig"], ["ticTacToe", "XO"], ["hands", "Rock paper scissors"]]],
  ["On your own", [["sudoku", "Sudoku"], ["game2048", "2048"], ["mines", "Minesweeper"], ["snake", "Snake"], ["slide", "Sliding tiles"], ["lights", "Lights out"], ["pattern", "Repeat the pattern"], ["word", "Guess the word"], ["brainteaser", "Riddles"], ["math", "Math"], ["calendar", "Weekdays"], ["voice", "Tongue twisters"]]],
  ["Together", [["wouldYouRather", "Would you rather"], ["youtube", "Co-watch"]]],
];

/** Leaves out what the user hid. Hiding everything would leave an empty window, so then nothing is hidden. */
export function visibleGames(hidden: readonly string[]) {
  const groups = GAME_GROUPS.map(([title, games]) => [title, games.filter(([key]) => !hidden.includes(key))] as (typeof GAME_GROUPS)[number]).filter(([, games]) => games.length);
  return groups.length ? groups : GAME_GROUPS;
}

/** What the discs are called in each choice of colours. */
export const PIECE_NAMES = { gold: ["gold", "plum"], coral: ["coral", "charcoal"], ivory: ["ivory", "black"] } as const;
