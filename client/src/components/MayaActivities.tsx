import { Chess, type PieceSymbol, type Square } from "chess.js";
import { Check, ChevronLeft, Delete, Lightbulb, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ComponentType, type PointerEvent } from "react";
import { toast } from "sonner";
import { BoardGrid } from "@/components/BoardGrid";
import { ChessPiece } from "@/components/games/ChessPiece";
import { Celebration, Confetti, mayaWin, userWin, type Win } from "@/components/games/Celebration";
import CoWatch from "@/components/games/CoWatch";
import { Dice } from "@/components/games/Dice";
import { GameIcon } from "@/components/games/GameIcon";
import { Battleship, Checkers, DotsAndBoxes, GuessTheWord, Memory, Minesweeper, Reversi, RockPaperScissors, TongueTwisters, Weekdays, type TableGameProps } from "@/components/games/TableGames";
import { CrazyEights, FiveInARow, LightsOut, Mancala, Pig, RepeatPattern, SlidingTiles, Snake } from "@/components/games/MoreGames";
import { LudoBoard } from "@/components/games/LudoBoard";
import { SnakesBoard } from "@/components/games/SnakesBoard";
import { MayaDialog } from "@/components/MayaDialog";
import { swipeDirection } from "@/lib/mayaBoardNavigation";
import { trpc } from "@/lib/trpc";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { applyUserTicTacToeMove, createMathProblem, createSudoku, mathClue, SUDOKU_DIFFICULTIES, sudokuConflicts, ticTacToeLine, ticTacToeResult, type SudokuDifficulty, type TicTacToeCell } from "@/lib/mayaActivityUtils";
import { mayaChessMove, mayaConnectFourMove, mayaDice, mayaLudoToken, mayaTicTacToeMove, type GameLevel } from "@/lib/mayaGameEngine";
import { PIECE_NAMES as DISC_NAMES, visibleGames } from "@/lib/mayaGameList";
import { mayaThinkingDelay, type MayaGameKind } from "@/lib/mayaGamePolicy";
import { useMayaName } from "@/lib/mayaName";
import { playWinSound } from "@/lib/mayaSound";
import { RIDDLES } from "@/lib/mayaRiddles";
import type { MayaSettings } from "@shared/mayaSettings";
import { applyLudoMove, applySnakesLaddersRoll, connectFourLine, connectFourResult, connectFourDrop, create2048Board, createConnectFourBoard, createLudoState, createSnakesLaddersState, is2048GameOver, ludoLegalTokens, move2048, nextWouldYouRatherIndex, LUDO_FINISH, passLudoTurn, SNAKES_AND_LADDERS, WOULD_YOU_RATHER, type ConnectFourBoard, type LudoState, type SnakesLaddersState, type TileDirection } from "@/lib/mayaExpandedGameUtils";
import { reportMayaGameSaveFailure } from "@/lib/mayaGameSessionUtils";
import { createMayaTurnController } from "@/lib/mayaTurnController";
import "../maya-activities.css";

type SavedActivity = "chess" | "sudoku" | "ticTacToe" | "brainteaser" | "math" | "calendar" | "voice" | "youtube" | "ludo" | "snakesLadders" | "connectFour" | "game2048" | "wouldYouRather";
type TableGame = "checkers" | "reversi" | "battleship" | "dots" | "memory" | "hands" | "mines" | "word" | "fiveInARow" | "mancala" | "eights" | "pig" | "snake" | "slide" | "lights" | "pattern";
type Activity = SavedActivity | TableGame;

const TABLE_GAMES: Record<TableGame, ComponentType<TableGameProps>> = { checkers: Checkers, reversi: Reversi, battleship: Battleship, dots: DotsAndBoxes, memory: Memory, hands: RockPaperScissors, mines: Minesweeper, word: GuessTheWord, fiveInARow: FiveInARow, mancala: Mancala, eights: CrazyEights, pig: Pig, snake: Snake, slide: SlidingTiles, lights: LightsOut, pattern: RepeatPattern };
const isTableGame = (activity: Activity): activity is TableGame => activity in TABLE_GAMES;

const LEVELS: Array<[GameLevel, string]> = [["relaxed", "Relaxed"], ["even", "Even"], ["sharp", "Sharp"]];
/** Long enough to see the winning move before the celebration covers it. */
const CELEBRATE_AFTER_MS = 900;
const PACE = { quick: .35, normal: 1, slow: 2 };

const PIECE_NAMES: Record<PieceSymbol, string> = { p: "pawn", r: "rook", n: "knight", b: "bishop", q: "queen", k: "king" };
const STARTING_PIECES: Array<[PieceSymbol, number]> = [["q", 1], ["r", 2], ["b", 2], ["n", 2], ["p", 8]];
const BEST_2048_KEY = "maya-2048-best";
const readBest2048 = () => { try { return Number(localStorage.getItem(BEST_2048_KEY)) || 0; } catch { return 0; } };
type Roll = { value: number; owner: "user" | "maya"; count: number };
const rollDice = () => 1 + Math.floor(Math.random() * 6);

export default function MayaActivities({ settings, pieces, volume, listenIn, callMe, onLevel, onClose, onDiscuss }: { settings: MayaSettings["games"]; pieces: MayaSettings["look"]["pieces"]; volume: MayaSettings["chat"]["volume"]; listenIn: string; callMe: string; onLevel: (level: GameLevel) => void; onClose: () => void; onDiscuss: (message: string) => void }) {
  const name = useMayaName();
  const { level } = settings;
  const [win, setWin] = useState<Win | null>(null);
  const [cheer, setCheer] = useState(0);
  const winTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const celebrate = (next: Win) => { clearTimeout(winTimer.current); winTimer.current = setTimeout(() => { if (settings.sound) playWinSound(next.winner === "user", volume); if (settings.celebrate) setWin(next); }, CELEBRATE_AFTER_MS); };
  const [mine, hers] = DISC_NAMES[pieces];
  const groups = visibleGames(settings.hidden);
  /** Taking turns is counted for each game on its own. */
  const starts = () => {
    if (settings.first !== "turns") return settings.first === "you" ? "user" as const : "maya" as const;
    const next = kept.get(`starts-${activity}`) === "user" ? "maya" as const : "user" as const;
    kept.set(`starts-${activity}`, next);
    return next;
  };
  const cheerOn = () => { if (settings.celebrate) setCheer((count) => count + 1); };

  const [activity, setActivity] = useState<Activity>(() => visibleGames(settings.hidden)[0][1][0][0]);
  // Narrow screens show either the list or a game; wider ones always show both.
  const [choosing, setChoosing] = useState(true);
  const kept = useRef(new Map<string, unknown>()).current;
  const again = useRef<(() => void) | null>(null);
  const [fen, setFen] = useState(() => new Chess().fen());
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
  const [lastMove, setLastMove] = useState<string[]>([]);
  const [chessNote, setChessNote] = useState("You start.");
  const [sudokuDifficulty, setSudokuDifficulty] = useState<SudokuDifficulty>("Easy");
  const [sudokuPack, setSudokuPack] = useState(() => createSudoku("Easy"));
  const [sudoku, setSudoku] = useState(() => sudokuPack.board.map((row) => [...row]));
  const [sudokuMessage, setSudokuMessage] = useState("");
  const [xo, setXo] = useState<Array<"X" | "O" | "">>(Array(9).fill(""));
  const [xoNote, setXoNote] = useState("You start.");
  const [riddleIndex, setRiddleIndex] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);
  const [guess, setGuess] = useState("");
  const [riddleNote, setRiddleNote] = useState("");
  const [mathProblem, setMathProblem] = useState({ left: 27, right: 6 });
  const [mathAnswer, setMathAnswer] = useState("");
  const [mathNote, setMathNote] = useState("What is 27 × 6?");
  const [sudokuCell, setSudokuCell] = useState<number | null>(null);
  const [ludoDice, setLudoDice] = useState<Roll | null>(null);
  const [snakesDice, setSnakesDice] = useState<Roll | null>(null);
  const [bestScore, setBestScore] = useState(readBest2048);
  const isTouch = useMediaQuery("(hover: none) and (pointer: coarse)");
  const swipeStart = useRef<[number, number] | null>(null);
  const navRef = useRef<HTMLElement>(null);
  const [ludo, setLudo] = useState<LudoState>(createLudoState);
  const [ludoRoll, setLudoRoll] = useState<number | null>(null);
  const [ludoNote, setLudoNote] = useState("Roll a six to bring a token out.");
  const [snakes, setSnakes] = useState<SnakesLaddersState>(createSnakesLaddersState);
  const [snakesNote, setSnakesNote] = useState("You start.");
  const [connectFour, setConnectFour] = useState<ConnectFourBoard>(createConnectFourBoard);
  const [connectNote, setConnectNote] = useState("You start.");
  const [tiles, setTiles] = useState(() => create2048Board());
  const [tileScore, setTileScore] = useState(0);
  const [tileNote, setTileNote] = useState("Join equal numbers to reach 2048.");
  const [wyrIndex, setWyrIndex] = useState(0);
  const [wyrAnswer, setWyrAnswer] = useState<"first" | "second" | null>(null);
  const [wyrNote, setWyrNote] = useState("Pick one and I’ll tell you mine.");
  const [thinkingGame, setThinkingGame] = useState<MayaGameKind | null>(null);
  const turnControllerRef = useRef<ReturnType<typeof createMayaTurnController> | null>(null);
  if (!turnControllerRef.current) turnControllerRef.current = createMayaTurnController(setThinkingGame);
  const turnController = turnControllerRef.current;
  const saveGame = trpc.maya.saveGameSession.useMutation();
  const chess = useMemo(() => new Chess(fen), [fen]);
  const squares = chess.board().flat();
  const chessTargets = useMemo(() => new Set(selectedSquare ? chess.moves({ square: selectedSquare as Square, verbose: true }).map((move) => move.to as string) : []), [chess, selectedSquare]);
  const capturedPieces = (color: "w" | "b") => STARTING_PIECES.flatMap(([type, count]) => Array<PieceSymbol>(Math.max(0, count - squares.filter((entry) => entry?.color === color && entry.type === type).length)).fill(type));
  const conflicts = useMemo(() => sudokuConflicts(sudoku), [sudoku]);
  const nextRoll = (value: number, owner: Roll["owner"]) => (previous: Roll | null): Roll => ({ value, owner, count: (previous?.count ?? 0) + 1 });

  const thinkingTime = (kind: Parameters<typeof mayaThinkingDelay>[0]) => mayaThinkingDelay(kind) * PACE[settings.pace];
  // A new round must not start under the last round's celebration.
  const cancelThinking = () => { turnController.cancel(); clearTimeout(winTimer.current); };
  useEffect(() => () => clearTimeout(winTimer.current), [activity]);
  useEffect(() => () => { turnController.cancel(); }, [turnController]);
  const save = (gameType: Exclude<SavedActivity, "youtube">, state: Record<string, unknown>, result?: string) => saveGame.mutate({ gameType, state, result }, { onError: () => reportMayaGameSaveFailure(toast.error) });

  const scheduleMayaChess = (position: string, userMove?: string) => {
    turnController.begin("chess", thinkingTime("chess"), () => {
      const reply = mayaChessMove(position, level);
      if (!reply) return;
      const replyGame = new Chess(position);
      const replyMove = replyGame.move({ from: reply.from, to: reply.to, promotion: reply.promotion as "q" | undefined });
      setFen(replyGame.fen()); setLastMove([replyMove.from, replyMove.to]);
      setChessNote(replyGame.isCheckmate() ? `${replyMove.san}, checkmate.` : replyGame.isGameOver() ? `${replyMove.san}. That’s a draw.` : `I went with ${replyMove.san}${reply.captured ? `, taking your ${PIECE_NAMES[reply.captured as PieceSymbol]}` : ""}.${replyGame.isCheck() ? " Check." : ""} Your move.`);
      if (replyGame.isCheckmate()) celebrate(mayaWin(`${replyMove.san}, checkmate.`));
      save("chess", { fen: replyGame.fen(), lastMove: [userMove, replyMove.san].filter(Boolean).join(" ") }, replyGame.isCheckmate() ? "maya-won" : replyGame.isGameOver() ? "draw" : undefined);
    });
    setChessNote("My move…");
  };
  const chessMove = (square: string) => {
    if (thinkingGame || chess.isGameOver() || chess.turn() !== "w") return;
    const squarePiece = chess.get(square as Square);
    if (selectedSquare === square) { setSelectedSquare(null); return; }
    if (!selectedSquare && squarePiece?.color === "w") { setSelectedSquare(square); return; }
    if (!selectedSquare) return;
    const game = new Chess(fen);
    try {
      const move = game.move({ from: selectedSquare, to: square, promotion: "q" });
      setFen(game.fen()); setSelectedSquare(null); setLastMove([move.from, move.to]);
      if (game.isCheckmate()) celebrate(userWin(`${move.san} is checkmate.`, callMe));
      if (game.isGameOver()) { setChessNote(game.isCheckmate() ? `${move.san}, checkmate. You won.` : `${move.san}. That’s a draw.`); save("chess", { fen: game.fen(), lastMove: move.san }, game.isCheckmate() ? "user-won" : "draw"); return; }
      scheduleMayaChess(game.fen(), move.san);
    } catch { setSelectedSquare(squarePiece?.color === "w" ? square : null); }
  };

  const solveSudoku = (board: number[][]) => { setSudokuMessage("You solved it."); celebrate(userWin(`You solved the whole ${sudokuDifficulty.toLowerCase()} board.`, callMe)); save("sudoku", { board, difficulty: sudokuDifficulty }, "won"); };
  const isSolved = (board: number[][]) => board.every((line, r) => line.every((cell, c) => cell === sudokuPack.solution[r][c]));
  const editSudoku = (row: number, col: number, value: string) => {
    if (sudokuPack.givens[row][col]) return;
    setSudokuCell(row * 9 + col);
    const digit = value.slice(-1);
    if (digit && !/[1-9]/.test(digit)) return;
    const next = sudoku.map((line) => [...line]); next[row][col] = Number(digit); setSudoku(next);
    // Filling the last square correctly finishes the puzzle, so there is no need to press Check.
    if (digit && isSolved(next)) solveSudoku(next);
  };
  const sudokuHint = () => {
    const { solution } = sudokuPack;
    // Fill empty cells first, then point out entries that need changing.
    for (const needsHint of [(r: number, c: number) => !sudoku[r][c], (r: number, c: number) => sudoku[r][c] !== solution[r][c]]) for (let r = 0; r < 9; r += 1) for (let c = 0; c < 9; c += 1) if (needsHint(r, c)) { const next = sudoku.map((line) => [...line]); next[r][c] = solution[r][c]; setSudoku(next); if (isSolved(next)) { solveSudoku(next); return; } setSudokuMessage(`Hint: row ${r + 1}, column ${c + 1} is ${solution[r][c]}.`); save("sudoku", { board: next, difficulty: sudokuDifficulty }, "hint"); return; }
  };
  const typeSudoku = (digit: string) => { if (sudokuCell === null) { setSudokuMessage("Tap a square first, then a number."); return; } editSudoku(Math.floor(sudokuCell / 9), sudokuCell % 9, digit); };
  const loadSudoku = (difficulty: SudokuDifficulty) => { clearTimeout(winTimer.current); const next = createSudoku(difficulty); setSudokuCell(null); setSudokuDifficulty(difficulty); setSudokuPack(next); setSudoku(next.board.map((row) => [...row])); setSudokuMessage(""); save("sudoku", { board: next.board, difficulty }); };
  const validateSudoku = () => { if (isSolved(sudoku)) { solveSudoku(sudoku); return; } setSudokuMessage("Something is missing or wrong. A hint will show you where."); save("sudoku", { board: sudoku, difficulty: sudokuDifficulty }, "in-progress"); };

  const scheduleMayaXo = (cells: TicTacToeCell[]) => {
    const mayaIndex = mayaTicTacToeMove(cells, level);
    if (mayaIndex === undefined) return;
    turnController.begin("ticTacToe", thinkingTime("ticTacToe"), () => {
      const withMayaMove = [...cells]; withMayaMove[mayaIndex] = "O";
      const result = ticTacToeResult(withMayaMove);
      setXo(withMayaMove);
      setXoNote(result === "O" ? "Three in a row for me." : result === "draw" ? "A draw." : `I took ${["top left", "top middle", "top right", "middle left", "center", "middle right", "bottom left", "bottom middle", "bottom right"][mayaIndex]}. Your move.`);
      if (result === "O") celebrate(mayaWin("Three in a row."));
      save("ticTacToe", { cells: withMayaMove }, result === "O" ? "maya-won" : result === "draw" ? "draw" : undefined);
    });
    setXoNote("My move…");
  };
  const xoMove = (index: number) => {
    if (thinkingGame) return;
    const next = applyUserTicTacToeMove(xo, index);
    if (next === xo) return;
    const playerResult = ticTacToeResult(next);
    if (playerResult === "X") celebrate(userWin("Three in a row.", callMe));
    if (playerResult) { setXo(next); setXoNote(playerResult === "X" ? "You won." : "A draw."); save("ticTacToe", { cells: next }, playerResult === "X" ? "user-won" : "draw"); return; }
    setXo(next); scheduleMayaXo(next);
  };

  const scheduleMayaLudo = (state: LudoState) => {
    if (state.winner || state.turn !== "maya") return;
    turnController.begin("ludo", thinkingTime("ludo"), () => {
      const roll = mayaDice(level);
      const token = mayaLudoToken(state, roll, level);
      const next = token === undefined ? passLudoTurn(state) : applyLudoMove(state, "maya", token, roll);
      setLudo(next); setLudoRoll(null); setLudoDice(nextRoll(roll, "maya"));
      const captured = next.user.filter((position) => position < 0).length > state.user.filter((position) => position < 0).length;
      const outcome = next.winner === "maya" ? "maya-won" : next.winner === "user" ? "user-won" : undefined;
      setLudoNote(next.winner ? (next.winner === "user" ? "All your tokens are home." : "All my tokens are home.") : token === undefined ? `I rolled ${roll} but couldn’t move. Your turn.` : captured ? `I rolled ${roll} and caught one of yours. It’s back in your yard.` : `I rolled ${roll} and moved token ${token + 1}. Your turn.`);
      if (next.winner === "maya") celebrate(mayaWin("All four of my tokens are home."));
      save("ludo", { ...next, lastRoll: roll, lastToken: token ?? null }, outcome);
      if (!next.winner && next.turn === "maya") scheduleMayaLudo(next);
    });
    setLudoNote((note) => /yard\.$/.test(note) && state.turn === "maya" && note.startsWith("I rolled") ? `${note} I roll again.` : "My roll…");
  };
  const ludoRollForUser = () => {
    if (thinkingGame || ludo.turn !== "user" || ludo.winner || ludoRoll) return;
    const roll = rollDice(); setLudoRoll(roll); setLudoDice(nextRoll(roll, "user"));
    const legal = ludoLegalTokens(ludo, "user", roll);
    if (!legal.length) { const next = passLudoTurn(ludo); setLudo(next); setLudoRoll(null); setLudoNote(`You rolled ${roll}, but no token can move. My turn.`); save("ludo", { ...next, lastRoll: roll }, "in-progress"); scheduleMayaLudo(next); return; }
    setLudoNote(`You rolled ${roll}. Tap a highlighted token to move it.`);
  };
  const moveLudoToken = (token: number) => {
    if (!ludoRoll || !ludoLegalTokens(ludo, "user", ludoRoll).includes(token)) return;
    const next = applyLudoMove(ludo, "user", token, ludoRoll); setLudo(next); setLudoRoll(null);
    const outcome = next.winner === "user" ? "user-won" : undefined;
    setLudoNote(next.winner ? "All your tokens are home." : next.turn === "user" ? next.maya.filter((position) => position < 0).length > ludo.maya.filter((position) => position < 0).length ? "You caught one of mine. Roll again." : next.user[token] === LUDO_FINISH ? "That one’s home. Roll again." : "A six, so roll again." : "My roll…");
    if (next.winner === "user") celebrate(userWin("All four of your tokens made it home.", callMe));
    save("ludo", { ...next, lastRoll: ludoRoll, lastToken: token }, outcome);
    if (!next.winner && next.turn === "maya") scheduleMayaLudo(next);
  };

  const describeSnakes = (from: number, roll: number, to: number, who: "I" | "You") => {
    if (to === from) return `${who} need an exact roll to reach 100.`;
    const jump = SNAKES_AND_LADDERS[from + roll];
    return jump === to ? jump > from + roll ? `${who} climbed a ladder to ${to}.` : `${who} slid down a snake to ${to}.` : `${who} moved to ${to}.`;
  };
  const scheduleMayaSnakes = (state: SnakesLaddersState) => {
    if (state.winner || state.turn !== "maya") return;
    turnController.begin("snakesLadders", thinkingTime("snakesLadders"), () => {
      const roll = mayaDice(level); const next = applySnakesLaddersRoll(state, "maya", roll);
      setSnakesDice(nextRoll(roll, "maya"));
      setSnakes(next); setSnakesNote(next.winner ? "I reached 100 first." : `I rolled ${roll}. ${describeSnakes(state.maya, roll, next.maya, "I")} Your turn.`);
      if (next.winner === "maya") celebrate(mayaWin("I reached 100 first."));
      save("snakesLadders", { ...next, lastRoll: roll }, next.winner === "maya" ? "maya-won" : undefined);
      if (!next.winner && next.turn === "maya") scheduleMayaSnakes(next);
    });
    setSnakesNote("My roll…");
  };
  const snakesRollForUser = () => {
    if (thinkingGame || snakes.turn !== "user" || snakes.winner) return;
    const roll = rollDice(); const next = applySnakesLaddersRoll(snakes, "user", roll);
    setSnakesDice(nextRoll(roll, "user"));
    setSnakes(next); setSnakesNote(next.winner ? "You reached 100." : `You rolled ${roll}. ${describeSnakes(snakes.user, roll, next.user, "You")}${roll === 6 ? " Roll again." : ""}`);
    if (next.winner === "user") celebrate(userWin("You reached 100 first.", callMe));
    save("snakesLadders", { ...next, lastRoll: roll }, next.winner === "user" ? "user-won" : undefined);
    if (!next.winner && next.turn === "maya") scheduleMayaSnakes(next);
  };

  const scheduleMayaConnect = (board: ConnectFourBoard) => {
    turnController.begin("connectFour", thinkingTime("connectFour"), () => {
      const column = mayaConnectFourMove(board, level);
      const next = column === undefined ? board : connectFourDrop(board, column, "M");
      const result = connectFourResult(next); setConnectFour(next);
      setConnectNote(result === "M" ? "Four in a row for me." : result === "draw" ? "A draw. The board is full." : `I chose column ${(column ?? 0) + 1}. Your move.`);
      if (result === "M") celebrate(mayaWin("Four in a row."));
      save("connectFour", { board: next, lastColumn: column ?? null }, result === "M" ? "maya-won" : result === "draw" ? "draw" : undefined);
    });
    setConnectNote("My move…");
  };
  const connectMove = (column: number) => {
    if (thinkingGame || connectFourResult(connectFour)) return;
    const next = connectFourDrop(connectFour, column, "U");
    if (next === connectFour) return;
    const result = connectFourResult(next); setConnectFour(next);
    if (result === "U") celebrate(userWin("Four in a row.", callMe));
    if (result) { setConnectNote(result === "U" ? "Four in a row. You won." : "A draw. The board is full."); save("connectFour", { board: next, lastColumn: column }, result === "U" ? "user-won" : "draw"); return; }
    save("connectFour", { board: next, lastColumn: column }, "in-progress"); scheduleMayaConnect(next);
  };

  // Leaving a game cancels Maya's pending move, so give her that turn back when the player returns.
  useEffect(() => {
    if (activity === "chess" && chess.turn() === "b" && !chess.isGameOver()) scheduleMayaChess(fen);
    if (activity === "ludo") scheduleMayaLudo(ludo);
    if (activity === "snakesLadders") scheduleMayaSnakes(snakes);
    if (activity === "ticTacToe" && !ticTacToeResult(xo) && xo.filter((cell) => cell === "X").length > xo.filter((cell) => cell === "O").length) scheduleMayaXo(xo);
    if (activity === "connectFour" && !connectFourResult(connectFour) && connectFour.flat().filter((cell) => cell === "U").length > connectFour.flat().filter((cell) => cell === "M").length) scheduleMayaConnect(connectFour);
  }, [activity]);

  const tileMove = (direction: TileDirection) => {
    if (is2048GameOver(tiles)) return;
    const moved = move2048(tiles, direction);
    if (!moved.moved) { setTileNote("Nothing can move that way."); return; }
    const score = tileScore + moved.score; const over = is2048GameOver(moved.board);
    const top = Math.max(...moved.board.flat());
    if (top >= 2048 && Math.max(...tiles.flat()) < 2048) celebrate(userWin("You made the 2048 tile. You can keep going for a bigger one.", callMe));
    setTiles(moved.board); setTileScore(score);
    if (score > bestScore) { setBestScore(score); try { localStorage.setItem(BEST_2048_KEY, String(score)); } catch { /* not saved */ } }
    setTileNote(over ? `No moves left. You scored ${score}.` : moved.score ? `+${moved.score}` : "Join equal numbers to reach 2048.");
    save("game2048", { board: moved.board, score }, over ? "complete" : "in-progress");
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (activity !== "game2048" || ["INPUT", "TEXTAREA"].includes((event.target as HTMLElement)?.tagName)) return;
      const direction = ({ ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" } as Record<string, TileDirection | undefined>)[event.key];
      if (direction) { event.preventDefault(); tileMove(direction); }
    };
    window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey);
  }, [activity, tiles, tileScore]);
  const endSwipe = (event: PointerEvent) => {
    const start = swipeStart.current;
    swipeStart.current = null;
    const direction = start && swipeDirection(event.clientX - start[0], event.clientY - start[1]);
    if (direction) tileMove(direction);
  };
  // The list can be longer than the window, so keep the current game in view.
  useEffect(() => {
    const nav = navRef.current;
    const active = nav?.querySelector<HTMLElement>('[aria-current="true"]');
    if (nav && active) nav.scrollTo({ top: active.offsetTop - (nav.clientHeight - active.offsetHeight) / 2 });
  }, [activity]);

  const chooseWouldYouRather = (answer: "first" | "second") => {
    const { maya: mayaAnswer, why } = WOULD_YOU_RATHER[wyrIndex];
    setWyrAnswer(answer); setWyrNote(`${answer === mayaAnswer ? "Same here." : "I’d pick the other one."} ${why}`);
    save("wouldYouRather", { promptIndex: wyrIndex, answer, mayaAnswer }, "answered");
  };

  const mathCheck = () => { if (!mathAnswer.trim()) return; const { left, right } = mathProblem; const correct = Number(mathAnswer) === left * right; if (correct) cheerOn(); setMathNote(correct ? `Yes, ${left} × ${right} is exactly ${left * right}.` : `Not quite. What is ${left} × ${right}? Clue: ${mathClue(mathProblem)}`); save("math", { ...mathProblem, answer: mathAnswer }, correct ? "won" : "try-again"); };
  const nextMathProblem = () => { const next = createMathProblem(); setMathProblem(next); setMathAnswer(""); setMathNote(`What is ${next.left} × ${next.right}?`); };

  const checkRiddle = () => {
    if (!guess.trim()) return;
    const correct = RIDDLES[riddleIndex].accept.test(guess.toLowerCase());
    if (correct) { cheerOn(); setShowAnswer(true); }
    setRiddleNote(correct ? "You got it." : "Not that one.");
    save("brainteaser", { index: riddleIndex, guess }, correct ? "won" : "try-again");
  };
  const nextRiddle = () => { setRiddleIndex((riddleIndex + 1) % RIDDLES.length); setShowAnswer(false); setGuess(""); setRiddleNote(""); };

  const resetChess = () => { cancelThinking(); setFen(new Chess().fen()); setSelectedSquare(null); setLastMove([]); setChessNote("You start."); };
  const resetLudo = () => { cancelThinking(); setLudo(createLudoState()); setLudoRoll(null); setLudoDice(null); setLudoNote("Roll a six to bring a token out."); };
  const resetSnakes = () => { cancelThinking(); setSnakes(createSnakesLaddersState()); setSnakesDice(null); setSnakesNote("You start."); };
  const resetConnect = () => { cancelThinking(); setConnectFour(createConnectFourBoard()); setConnectNote("You start."); };
  const reset2048 = () => { clearTimeout(winTimer.current); setTiles(create2048Board()); setTileScore(0); setTileNote("Join equal numbers to reach 2048."); };
  const resetXo = () => { cancelThinking(); setXo(Array(9).fill("")); setXoNote("You start."); };
  const playAgain = () => { setWin(null); if (isTableGame(activity)) { again.current?.(); return; } ({ chess: resetChess, ludo: resetLudo, snakesLadders: resetSnakes, connectFour: resetConnect, game2048: reset2048, ticTacToe: resetXo, sudoku: () => loadSudoku(sudokuDifficulty) } as Partial<Record<Activity, () => void>>)[activity]?.(); };
  const levelPicker = <div className="maya-difficulty-picker" role="group" aria-label={`How well ${name} plays`}>{LEVELS.map(([value, label]) => <button key={value} className={level === value ? "active" : ""} aria-pressed={level === value} onClick={() => onLevel(value)}>{label}</button>)}</div>;

  const TableGame = isTableGame(activity) ? TABLE_GAMES[activity] : null;
  const ludoLegal = ludoRoll ? ludoLegalTokens(ludo, "user", ludoRoll) : [];

  return <MayaDialog title="Games and co-watch" closeLabel="Close activities" className="maya-activity-modal" backdropClassName="maya-activity-backdrop" dismissOutside={false} onClose={onClose}><div className={`maya-activity-layout ${choosing ? "choosing" : ""}`}><button className="maya-all-games" onClick={() => setChoosing(true)}><ChevronLeft size={18}/> All games</button><nav ref={navRef} aria-label="Activities">{groups.map(([title, games]) => <div key={title} role="group" aria-label={title}><h3>{title}</h3>{games.map(([key, label]) => <button key={key} className={activity === key ? "active" : ""} aria-current={activity === key} title={label} onClick={() => { setChoosing(false); if (key === activity) return; cancelThinking(); setActivity(key); }}><GameIcon name={key}/><span>{label}</span></button>)}</div>)}</nav><div className="maya-game-stage" key={activity}>{cheer > 0 && <Confetti key={cheer} pieces={24}/>}<div className="maya-game" data-moves={settings.showMoves ? undefined : "hidden"}>
    {activity === "chess" && <><div className="maya-stage-heading"><div><h3>Chess</h3><p>You’re white. Tap a piece, then a square.</p></div><button onClick={resetChess}><RotateCcw size={14}/> Reset</button></div>{levelPicker}<BoardGrid columns={8} start={52} label="Chess board. Use the arrow keys to move between squares." className={`maya-board maya-chess-board ${thinkingGame === "chess" ? "is-thinking" : ""}`}>{squares.map((entry, index) => { const row = Math.floor(index / 8); const column = index % 8; const square = `${"abcdefgh"[column]}${8 - row}`; const isTarget = chessTargets.has(square); const inCheck = entry?.type === "k" && entry.color === chess.turn() && chess.isCheck(); return <button key={square} aria-label={`${square}${entry ? `, ${entry.color === "w" ? "white" : "black"} ${PIECE_NAMES[entry.type]}` : ", empty"}${isTarget ? ", can move here" : ""}`} aria-pressed={selectedSquare === square} onClick={() => chessMove(square)} aria-disabled={thinkingGame === "chess"} className={`${(row + column) % 2 ? "dark" : "light"} ${selectedSquare === square ? "selected" : ""} ${lastMove.includes(square) ? "last" : ""} ${isTarget ? entry ? "capture" : "target" : ""} ${inCheck ? "check" : ""}`}>{column === 0 && <small className="rank">{8 - row}</small>}{row === 7 && <small className="file">{"abcdefgh"[column]}</small>}{entry && <ChessPiece type={entry.type} color={entry.color}/>}</button>; })}</BoardGrid><div className="maya-captured">{([["b", "You took"], ["w", `${name} took`]] as const).map(([color, label]) => { const taken = capturedPieces(color); return <p key={color}><span>{label}</span>{taken.length ? <span role="img" aria-label={taken.map((type) => PIECE_NAMES[type]).join(", ")}>{taken.map((type, index) => <ChessPiece key={index} type={type} color={color}/>)}</span> : <span>nothing yet</span>}</p>; })}</div><div role="status" className={`maya-game-note ${thinkingGame === "chess" ? "maya-thinking-note" : ""}`}>{chessNote}</div></>}
    {activity === "ludo" && <><div className="maya-stage-heading"><div><h3>Ludo</h3><p>You’re coral, bottom left. Get all four tokens to the middle. Stars are safe.</p></div><button onClick={resetLudo}><RotateCcw size={14}/> Reset</button></div>{levelPicker}<LudoBoard state={ludo} legal={ludoLegal} onMove={moveLudoToken}/><div className="maya-stage-actions"><Dice value={ludoDice?.value ?? null} turn={ludoDice?.count ?? 0} owner={ludoDice?.owner ?? "user"}/><button onClick={ludoRollForUser} disabled={thinkingGame === "ludo" || ludo.turn !== "user" || Boolean(ludo.winner) || Boolean(ludoRoll)}>{ludoRoll ? `Rolled ${ludoRoll}` : "Roll dice"}</button></div><p className="maya-tally">{ludo.winner ? `${ludo.winner === "user" ? "You" : name} won the round.` : `Home: you ${ludo.user.filter((position) => position === LUDO_FINISH).length} of 4, ${name} ${ludo.maya.filter((position) => position === LUDO_FINISH).length} of 4`}</p><div role="status" className={`maya-game-note ${thinkingGame === "ludo" ? "maya-thinking-note" : ""}`}>{ludoNote}</div></>}
    {activity === "snakesLadders" && <><div className="maya-stage-heading"><div><h3>Snakes &amp; ladders</h3><p>First to land exactly on 100 wins.</p></div><button onClick={resetSnakes}><RotateCcw size={14}/> Reset</button></div><SnakesBoard state={snakes}/><div className="maya-stage-actions"><Dice value={snakesDice?.value ?? null} turn={snakesDice?.count ?? 0} owner={snakesDice?.owner ?? "user"}/><button onClick={snakesRollForUser} disabled={thinkingGame === "snakesLadders" || snakes.turn !== "user" || Boolean(snakes.winner)}>Roll for you</button></div><p className="maya-tally"><i className="user-token"/>You: {snakes.user || "start"}<i className="maya-token"/>{name}: {snakes.maya || "start"}</p><div role="status" className={`maya-game-note ${thinkingGame === "snakesLadders" ? "maya-thinking-note" : ""}`}>{snakesNote}</div><button className="maya-discuss-button maya-game-discuss" onClick={() => onDiscuss(`${name}, we’re playing Snakes & Ladders. I’m on ${snakes.user} and you’re on ${snakes.maya}. ${snakes.winner ? `The round ended with ${snakes.winner === "user" ? "me" : "you"} winning.` : "Who do you think will win?"}`)}>Talk about this round</button></>}
    {activity === "connectFour" && <><div className="maya-stage-heading"><div><h3>Connect four</h3><p>You’re {mine}. Get four in a row.</p></div><button onClick={resetConnect}><RotateCcw size={14}/> Reset</button></div>{levelPicker}<BoardGrid columns={7} start={38} label="Connect four board. Use the arrow keys to choose a column." className={`maya-board maya-connect-four ${thinkingGame === "connectFour" ? "is-thinking" : ""}`}>{connectFour.flatMap((row, rowIndex) => row.map((cell, colIndex) => <button key={`${rowIndex}-${colIndex}`} data-column={colIndex + 1} className={connectFourLine(connectFour).some(([r, c]) => r === rowIndex && c === colIndex) ? "winning" : ""} onClick={() => connectMove(colIndex)} aria-disabled={thinkingGame === "connectFour" || Boolean(connectFourResult(connectFour))} aria-label={`Drop in column ${colIndex + 1}. Row ${rowIndex + 1}, ${cell === "U" ? "your disc" : cell === "M" ? `${name}’s disc` : "empty"}`}>{cell && <i className={cell === "U" ? "user-disc" : "maya-disc"} style={{ "--drop": rowIndex + 1 } as React.CSSProperties}/>}</button>))}</BoardGrid><div role="status" className={`maya-game-note ${thinkingGame === "connectFour" ? "maya-thinking-note" : ""}`}>{connectNote}</div><button className="maya-discuss-button maya-game-discuss" onClick={() => onDiscuss(`${name}, we’re in a Connect Four round. I’m ${mine} and you’re ${hers}. ${connectFourResult(connectFour) ? ({ U: "I won this one.", M: "You won this one.", draw: "It ended in a draw." })[connectFourResult(connectFour)!] : "How do you think it’s going?"}`)}>Talk about the board</button></>}
    {activity === "game2048" && <><div className="maya-stage-heading"><div><h3>2048</h3><p>{isTouch ? "Swipe the board to slide the tiles." : "Slide with the arrow keys or the buttons."}</p></div><button onClick={reset2048}><RotateCcw size={14}/> Reset</button></div><div className="maya-2048-score"><span>Score <strong>{tileScore}</strong></span><span>Best <strong>{bestScore}</strong></span></div><div className="maya-board maya-2048-board" role="img" aria-label={`2048 board. ${tiles.map((row, index) => `Row ${index + 1}: ${row.map((tile) => tile || "empty").join(", ")}`).join(". ")}`} onPointerDown={(event) => { swipeStart.current = [event.clientX, event.clientY]; event.currentTarget.setPointerCapture(event.pointerId); }} onPointerUp={endSwipe} onPointerCancel={() => { swipeStart.current = null; }}>{tiles.flatMap((row, r) => row.map((tile, c) => <div key={`${r}-${c}-${tile}`} data-value={tile || undefined}>{tile || ""}</div>))}</div><div className="maya-2048-controls">{(["up", "left", "down", "right"] as TileDirection[]).map((direction) => <button key={direction} onClick={() => tileMove(direction)} aria-label={`Move ${direction}`}>{direction === "up" ? "↑" : direction === "down" ? "↓" : direction === "left" ? "←" : "→"}</button>)}</div><div role="status" className="maya-game-note">{tileNote}</div><button className="maya-discuss-button maya-game-discuss" onClick={() => onDiscuss(`${name}, I’m playing 2048 and my score is ${tileScore}. My biggest tile is ${Math.max(...tiles.flat())}. How am I doing?`)}>Tell {name} about this run</button></>}
    {activity === "wouldYouRather" && <><div className="maya-stage-heading"><div><h3>Would you rather</h3><p>Pick one of the two.</p></div><button onClick={() => { const next = nextWouldYouRatherIndex(wyrIndex); setWyrIndex(next); setWyrAnswer(null); setWyrNote("Pick one and I’ll tell you mine."); }}><RotateCcw size={14}/> Another</button></div><div className="maya-either" role="group" aria-label="Would you rather">{(["first", "second"] as const).map((side) => <button key={side} aria-pressed={wyrAnswer === side} onClick={() => chooseWouldYouRather(side)}>{WOULD_YOU_RATHER[wyrIndex][side]}</button>)}</div><div role="status" className="maya-game-note">{wyrNote}</div><button className="maya-discuss-button maya-game-discuss" disabled={!wyrAnswer} onClick={() => onDiscuss(`“${WOULD_YOU_RATHER[wyrIndex].first}” or “${WOULD_YOU_RATHER[wyrIndex].second}”? I picked “${WOULD_YOU_RATHER[wyrIndex][wyrAnswer!]}”.`)}>Talk about it with {name}</button></>}
    {activity === "sudoku" && <><div className="maya-stage-heading"><div><h3>Sudoku</h3><p>Fill every row, column and box with 1 to 9.</p></div><button onClick={sudokuHint}><Lightbulb size={14}/> Hint</button></div><div className="maya-difficulty-picker">{(Object.keys(SUDOKU_DIFFICULTIES) as SudokuDifficulty[]).map((difficulty) => <button key={difficulty} className={sudokuDifficulty === difficulty ? "active" : ""} aria-pressed={sudokuDifficulty === difficulty} onClick={() => loadSudoku(difficulty)}>{difficulty}</button>)}</div><BoardGrid columns={9} label="Sudoku board. Use the arrow keys to move between squares." className="maya-board maya-sudoku-board">{sudoku.flatMap((row, r) => row.map((cell, c) => { const index = r * 9 + c; const active = sudokuCell === null ? null : [Math.floor(sudokuCell / 9), sudokuCell % 9]; const related = active && (active[0] === r || active[1] === c || (Math.floor(active[0] / 3) === Math.floor(r / 3) && Math.floor(active[1] / 3) === Math.floor(c / 3))); return <input key={index} aria-label={`Row ${r + 1} column ${c + 1}`} value={cell || ""} readOnly={sudokuPack.givens[r][c]} onFocus={(event) => { setSudokuCell(index); event.target.select(); }} onChange={(event) => editSudoku(r, c, event.target.value)} inputMode={isTouch ? "none" : "numeric"} autoComplete="off" aria-invalid={conflicts.has(index)} className={`${sudokuPack.givens[r][c] ? "given" : ""} ${related ? "related" : ""} ${active && cell && sudoku[active[0]][active[1]] === cell ? "same" : ""} ${conflicts.has(index) ? "clash" : ""} ${sudokuCell === index ? "current" : ""}`}/>; }))}</BoardGrid><div className="maya-number-pad" role="group" aria-label="Number pad">{["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((digit) => <button key={digit} onClick={() => typeSudoku(digit)}>{digit}</button>)}<button onClick={() => typeSudoku("")} aria-label="Erase"><Delete size={18}/></button></div><div className="maya-stage-actions"><button onClick={validateSudoku}><Check size={14}/> Check board</button><span role="status">{sudokuMessage}</span></div></>}
    {activity === "ticTacToe" && <><div className="maya-stage-heading"><div><h3>XO</h3><p>You’re X. Get three in a row.</p></div><button onClick={resetXo}><RotateCcw size={14}/> Reset</button></div>{levelPicker}<BoardGrid columns={3} start={4} label="XO board. Use the arrow keys to move between squares." className={`maya-board maya-xo-board ${thinkingGame === "ticTacToe" ? "is-thinking" : ""}`}>{xo.map((cell, index) => <button key={index} className={ticTacToeLine(xo).includes(index) ? "winning" : ""} aria-label={`Square ${index + 1}, ${cell || "empty"}`} onClick={() => xoMove(index)} aria-disabled={thinkingGame === "ticTacToe" || Boolean(ticTacToeResult(xo))}>{cell && <svg viewBox="0 0 40 40" className={cell === "X" ? "x" : "o"} aria-hidden="true">{cell === "X" ? <path d="M11 11l18 18M29 11 11 29"/> : <circle cx="20" cy="20" r="10"/>}</svg>}</button>)}</BoardGrid><div role="status" className={`maya-game-note ${thinkingGame === "ticTacToe" ? "maya-thinking-note" : ""}`}>{xoNote}</div></>}
    {activity === "brainteaser" && <><div className="maya-stage-heading"><div><h3>Riddles</h3><p>Guess the answer, or give up and see it.</p></div><button onClick={nextRiddle}><RotateCcw size={14}/> Another</button></div><div className="maya-riddle"><p>{RIDDLES[riddleIndex].q}</p><form className="maya-inline-form" onSubmit={(event) => { event.preventDefault(); checkRiddle(); }}><input value={guess} maxLength={60} onChange={(event) => setGuess(event.target.value)} placeholder="Your guess" aria-label="Your guess"/><button type="submit">Check</button></form><small role="status">{riddleNote}</small><button onClick={() => { setShowAnswer(!showAnswer); save("brainteaser", { index: riddleIndex }, showAnswer ? undefined : "viewed"); }}>{showAnswer ? RIDDLES[riddleIndex].a : "Show the answer"}</button></div></>}
    {activity === "math" && <><div className="maya-stage-heading"><div><h3>Math</h3><p>Work it out in your head.</p></div><button onClick={nextMathProblem}><RotateCcw size={14}/> Another</button></div><div className="maya-riddle"><p role="status">{mathNote}</p><form className="maya-inline-form" onSubmit={(event) => { event.preventDefault(); mathCheck(); }}><input value={mathAnswer} onChange={(event) => setMathAnswer(event.target.value)} inputMode="numeric" placeholder="Your answer" aria-label="Your answer"/><button type="submit">Check</button></form></div></>}
    {activity === "calendar" && <Weekdays kept={kept} onCheer={cheerOn} onSave={(state, result) => save("calendar", state, result)}/>}
    {activity === "voice" && <TongueTwisters kept={kept} listenIn={listenIn} onCheer={cheerOn} onSave={(state, result) => save("voice", state, result)}/>}
    {TableGame && <TableGame kept={kept} level={level} levelPicker={levelPicker} pause={(ms) => ms * PACE[settings.pace]} callMe={callMe} starts={starts} mine={mine} onWin={celebrate} onFresh={() => clearTimeout(winTimer.current)} again={again}/>}
    {activity === "youtube" && <CoWatch/>}
  </div></div></div>{win && <Celebration win={win} onAgain={playAgain} onClose={() => setWin(null)}/>}</MayaDialog>;
}
