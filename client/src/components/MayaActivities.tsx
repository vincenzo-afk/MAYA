import { Chess, type PieceSymbol, type Square } from "chess.js";
import { BrainCircuit, Calculator, CalendarDays, Check, CircleDot, Delete, Dices, Gamepad2, Grid2X2, Grid3X3, Lightbulb, MessageCircleHeart, Mic, RotateCcw, Trophy, Waypoints, X, Youtube } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { toast } from "sonner";
import { BoardGrid } from "@/components/BoardGrid";
import { ChessPiece } from "@/components/games/ChessPiece";
import { Celebration, Confetti, mayaWin, userWin, type Win } from "@/components/games/Celebration";
import CoWatch from "@/components/games/CoWatch";
import { Dice } from "@/components/games/Dice";
import { LudoBoard } from "@/components/games/LudoBoard";
import { SnakesBoard } from "@/components/games/SnakesBoard";
import { MayaDialog } from "@/components/MayaDialog";
import { swipeDirection } from "@/lib/mayaBoardNavigation";
import { trpc } from "@/lib/trpc";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { applyUserTicTacToeMove, createMathProblem, createSudoku, mathClue, SUDOKU_DIFFICULTIES, sudokuConflicts, ticTacToeLine, ticTacToeResult, type SudokuDifficulty, type TicTacToeCell } from "@/lib/mayaActivityUtils";
import { mayaChessMove, mayaConnectFourMove, mayaDice, mayaLudoToken, mayaTicTacToeMove, type GameLevel } from "@/lib/mayaGameEngine";
import { mayaThinkingDelay, type MayaGameKind } from "@/lib/mayaGamePolicy";
import { useMayaName } from "@/lib/mayaName";
import { RIDDLES } from "@/lib/mayaRiddles";
import type { MayaSettings } from "@shared/mayaSettings";
import { applyLudoMove, applySnakesLaddersRoll, connectFourLine, connectFourResult, connectFourDrop, create2048Board, createConnectFourBoard, createLudoState, createSnakesLaddersState, is2048GameOver, ludoLegalTokens, move2048, nextWouldYouRatherIndex, LUDO_FINISH, passLudoTurn, SNAKES_AND_LADDERS, WOULD_YOU_RATHER_PROMPTS, type ConnectFourBoard, type LudoState, type SnakesLaddersState, type TileDirection } from "@/lib/mayaExpandedGameUtils";
import { reportMayaGameSaveFailure } from "@/lib/mayaGameSessionUtils";
import { createMayaTurnController } from "@/lib/mayaTurnController";
import "../maya-activities.css";

type Activity = "chess" | "sudoku" | "ticTacToe" | "brainteaser" | "math" | "calendar" | "voice" | "youtube" | "ludo" | "snakesLadders" | "connectFour" | "game2048" | "wouldYouRather";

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

export default function MayaActivities({ settings, callMe, onLevel, onClose, onDiscuss }: { settings: MayaSettings["games"]; callMe: string; onLevel: (level: GameLevel) => void; onClose: () => void; onDiscuss: (message: string) => void }) {
  const name = useMayaName();
  const { level } = settings;
  const [win, setWin] = useState<Win | null>(null);
  const [cheer, setCheer] = useState(0);
  const winTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const celebrate = (next: Win) => { if (!settings.celebrate) return; clearTimeout(winTimer.current); winTimer.current = setTimeout(() => setWin(next), CELEBRATE_AFTER_MS); };
  const cheerOn = () => { if (settings.celebrate) setCheer((count) => count + 1); };

  const [activity, setActivity] = useState<Activity>("chess");
  const [fen, setFen] = useState(() => new Chess().fen());
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
  const [lastMove, setLastMove] = useState<string[]>([]);
  const [chessNote, setChessNote] = useState("I’ll take black. You open — I’m watching the center.");
  const [sudokuDifficulty, setSudokuDifficulty] = useState<SudokuDifficulty>("Easy");
  const [sudokuPack, setSudokuPack] = useState(() => createSudoku("Easy"));
  const [sudoku, setSudoku] = useState(() => sudokuPack.board.map((row) => [...row]));
  const [sudokuMessage, setSudokuMessage] = useState("Easy board loaded. Tap Hint whenever you want one.");
  const [xo, setXo] = useState<Array<"X" | "O" | "">>(Array(9).fill(""));
  const [xoNote, setXoNote] = useState("You’re X. I’ll be O — and I’m mostly on your side.");
  const [riddleIndex, setRiddleIndex] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);
  const [guess, setGuess] = useState("");
  const [riddleNote, setRiddleNote] = useState("");
  const [mathProblem, setMathProblem] = useState({ left: 27, right: 6 });
  const [mathAnswer, setMathAnswer] = useState("");
  const [mathNote, setMathNote] = useState("A warm-up: what is 27 × 6?");
  const [dateValue, setDateValue] = useState("");
  const [calendarNote, setCalendarNote] = useState("Pick a date and I’ll tell you its weekday.");
  const [voiceNote, setVoiceNote] = useState(`Say “${name}, let’s play” when you’re ready.`);
  const [sudokuCell, setSudokuCell] = useState<number | null>(null);
  const [ludoDice, setLudoDice] = useState<Roll | null>(null);
  const [snakesDice, setSnakesDice] = useState<Roll | null>(null);
  const [bestScore, setBestScore] = useState(readBest2048);
  const isTouch = useMediaQuery("(hover: none) and (pointer: coarse)");
  const swipeStart = useRef<[number, number] | null>(null);
  const navRef = useRef<HTMLElement>(null);
  const [ludo, setLudo] = useState<LudoState>(createLudoState);
  const [ludoRoll, setLudoRoll] = useState<number | null>(null);
  const [ludoNote, setLudoNote] = useState("You’re coral. Roll a six to bring a token out of the yard.");
  const [snakes, setSnakes] = useState<SnakesLaddersState>(createSnakesLaddersState);
  const [snakesNote, setSnakesNote] = useState("You go first. Ladders feel like little luck notes from the universe.");
  const [connectFour, setConnectFour] = useState<ConnectFourBoard>(createConnectFourBoard);
  const [connectNote, setConnectNote] = useState("You’re gold. Drop a disc — I’ll try not to overthink it.");
  const [tiles, setTiles] = useState(() => create2048Board());
  const [tileScore, setTileScore] = useState(0);
  const [tileNote, setTileNote] = useState("Slide matching numbers together. I’ll quietly cheer every merge.");
  const [wyrIndex, setWyrIndex] = useState(0);
  const [wyrAnswer, setWyrAnswer] = useState<"first" | "second" | null>(null);
  const [wyrNote, setWyrNote] = useState("Pick one, then see what I’d choose.");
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
  const save = (gameType: Exclude<Activity, "youtube">, state: Record<string, unknown>, result?: string) => saveGame.mutate({ gameType, state, result }, { onError: () => reportMayaGameSaveFailure(toast.error) });

  const scheduleMayaChess = (position: string, userMove?: string) => {
    turnController.begin("chess", thinkingTime("chess"), () => {
      const reply = mayaChessMove(position, level);
      if (!reply) return;
      const replyGame = new Chess(position);
      const replyMove = replyGame.move({ from: reply.from, to: reply.to, promotion: reply.promotion as "q" | undefined });
      setFen(replyGame.fen()); setLastMove([replyMove.from, replyMove.to]);
      setChessNote(replyGame.isCheckmate() ? `${replyMove.san} — checkmate. I didn’t see that coming either. Rematch?` : replyGame.isGameOver() ? `${replyMove.san} — that’s a draw. Well held.` : `${userMove ? `Nice ${userMove}. ` : ""}I went with ${replyMove.san}${reply.captured ? " — I couldn’t resist taking that one" : " — I’m keeping this one friendly"}.`);
      if (replyGame.isCheckmate()) celebrate(mayaWin(`${replyMove.san}, checkmate.`));
      save("chess", { fen: replyGame.fen(), lastMove: [userMove, replyMove.san].filter(Boolean).join(" ") }, replyGame.isCheckmate() ? "maya-won" : replyGame.isGameOver() ? "draw" : undefined);
    });
    setChessNote("I’m thinking… give me one little second.");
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
      if (game.isCheckmate()) celebrate(userWin(`${move.san} is checkmate. That was beautifully played.`, callMe));
      if (game.isGameOver()) { setChessNote(game.isCheckmate() ? `${move.san} — checkmate. You won, beautifully.` : `${move.san} — that’s a draw. Well held.`); save("chess", { fen: game.fen(), lastMove: move.san }, game.isCheckmate() ? "user-won" : "draw"); return; }
      scheduleMayaChess(game.fen(), move.san);
    } catch { setSelectedSquare(squarePiece?.color === "w" ? square : null); }
  };

  const solveSudoku = (board: number[][]) => { setSudokuMessage("You solved it — elegant work."); celebrate(userWin(`You solved the whole ${sudokuDifficulty.toLowerCase()} board.`, callMe)); save("sudoku", { board, difficulty: sudokuDifficulty }, "won"); };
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
  const loadSudoku = (difficulty: SudokuDifficulty) => { clearTimeout(winTimer.current); const next = createSudoku(difficulty); setSudokuCell(null); setSudokuDifficulty(difficulty); setSudokuPack(next); setSudoku(next.board.map((row) => [...row])); setSudokuMessage(`${difficulty} board generated. I’m ready with gentle hints.`); save("sudoku", { board: next.board, difficulty }); };
  const validateSudoku = () => { if (isSolved(sudoku)) { solveSudoku(sudoku); return; } setSudokuMessage("Not quite yet. Try a hint and keep going."); save("sudoku", { board: sudoku, difficulty: sudokuDifficulty }, "in-progress"); };

  const scheduleMayaXo = (cells: TicTacToeCell[]) => {
    const mayaIndex = mayaTicTacToeMove(cells, level);
    if (mayaIndex === undefined) return;
    turnController.begin("ticTacToe", thinkingTime("ticTacToe"), () => {
      const withMayaMove = [...cells]; withMayaMove[mayaIndex] = "O";
      const result = ticTacToeResult(withMayaMove);
      setXo(withMayaMove);
      setXoNote(result === "O" ? "I found that one — but I’m cheering for your comeback. Rematch?" : result === "draw" ? "It’s a draw. We read each other too well." : `I took ${["top left", "top middle", "top right", "middle left", "center", "middle right", "bottom left", "bottom middle", "bottom right"][mayaIndex]}. Your move.`);
      if (result === "O") celebrate(mayaWin("Three in a row."));
      save("ticTacToe", { cells: withMayaMove }, result === "O" ? "maya-won" : result === "draw" ? "draw" : undefined);
    });
    setXoNote("I’m thinking… I want this to stay fun.");
  };
  const xoMove = (index: number) => {
    if (thinkingGame) return;
    const next = applyUserTicTacToeMove(xo, index);
    if (next === xo) return;
    const playerResult = ticTacToeResult(next);
    if (playerResult === "X") celebrate(userWin("Three in a row, and I never saw it coming.", callMe));
    if (playerResult) { setXo(next); setXoNote(playerResult === "X" ? "You won this round. Nicely played — rematch?" : "It’s a draw. That was a close one."); save("ticTacToe", { cells: next }, playerResult === "X" ? "user-won" : "draw"); return; }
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
      setLudoNote(next.winner ? (next.winner === "user" ? "You finished every token — that was lovely." : "I reached home first, but I’m ready to make the rematch softer.") : token === undefined ? `I rolled ${roll} but couldn’t move. Your turn.` : captured ? `I rolled ${roll} and caught one of yours. Sorry! It’s back in your yard.` : `I rolled ${roll} and moved token ${token + 1}. Your turn.`);
      if (next.winner === "maya") celebrate(mayaWin("All four of my tokens are home."));
      save("ludo", { ...next, lastRoll: roll, lastToken: token ?? null }, outcome);
      if (!next.winner && next.turn === "maya") scheduleMayaLudo(next);
    });
    setLudoNote((note) => /yard\.$/.test(note) && state.turn === "maya" && note.startsWith("I rolled") ? `${note} I roll again.` : "I’m thinking about my Ludo move…");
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
    setLudoNote(next.winner ? "All four tokens made it home. You win this cozy round." : next.turn === "user" ? next.maya.filter((position) => position < 0).length > ludo.maya.filter((position) => position < 0).length ? "You caught me! That token goes back, and you roll again." : next.user[token] === LUDO_FINISH ? "That one’s home. Roll again." : "A six gives you another roll — lucky you." : "Lovely move. I’m thinking now…");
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
      setSnakes(next); setSnakesNote(next.winner ? "I reached 100 first — but I’m saving you the next lucky ladder." : `I rolled ${roll}. ${describeSnakes(state.maya, roll, next.maya, "I")} Your turn.`);
      if (next.winner === "maya") celebrate(mayaWin("I reached 100 first."));
      save("snakesLadders", { ...next, lastRoll: roll }, next.winner === "maya" ? "maya-won" : undefined);
      if (!next.winner && next.turn === "maya") scheduleMayaSnakes(next);
    });
    setSnakesNote("I’m rolling with a little dramatic pause…");
  };
  const snakesRollForUser = () => {
    if (thinkingGame || snakes.turn !== "user" || snakes.winner) return;
    const roll = rollDice(); const next = applySnakesLaddersRoll(snakes, "user", roll);
    setSnakesDice(nextRoll(roll, "user"));
    setSnakes(next); setSnakesNote(next.winner ? "You reached 100! I knew you had the better luck." : `You rolled ${roll}. ${describeSnakes(snakes.user, roll, next.user, "You")}${roll === 6 ? " Roll again." : ""}`);
    if (next.winner === "user") celebrate(userWin("You reached 100 first. The ladders love you.", callMe));
    save("snakesLadders", { ...next, lastRoll: roll }, next.winner === "user" ? "user-won" : undefined);
    if (!next.winner && next.turn === "maya") scheduleMayaSnakes(next);
  };

  const scheduleMayaConnect = (board: ConnectFourBoard) => {
    turnController.begin("connectFour", thinkingTime("connectFour"), () => {
      const column = mayaConnectFourMove(board, level);
      const next = column === undefined ? board : connectFourDrop(board, column, "M");
      const result = connectFourResult(next); setConnectFour(next);
      setConnectNote(result === "M" ? "Four in a row for me. Ready for a rematch?" : result === "draw" ? "A draw. We were beautifully matched." : `I chose column ${(column ?? 0) + 1}. Your golden turn.`);
      if (result === "M") celebrate(mayaWin("Four in a row."));
      save("connectFour", { board: next, lastColumn: column ?? null }, result === "M" ? "maya-won" : result === "draw" ? "draw" : undefined);
    });
    setConnectNote("I’m thinking…");
  };
  const connectMove = (column: number) => {
    if (thinkingGame || connectFourResult(connectFour)) return;
    const next = connectFourDrop(connectFour, column, "U");
    if (next === connectFour) return;
    const result = connectFourResult(next); setConnectFour(next);
    if (result === "U") celebrate(userWin("Four in a row, cleanly done.", callMe));
    if (result) { setConnectNote(result === "U" ? "Four in a row — you did that so cleanly." : "A draw. Shall we play a brighter rematch?"); save("connectFour", { board: next, lastColumn: column }, result === "U" ? "user-won" : "draw"); return; }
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
    if (!moved.moved) { setTileNote("That way is full. Try a different gentle nudge."); return; }
    const score = tileScore + moved.score; const over = is2048GameOver(moved.board);
    const top = Math.max(...moved.board.flat());
    if (top >= 2048 && Math.max(...tiles.flat()) < 2048) celebrate(userWin("You made the 2048 tile! You can keep going for an even bigger one.", callMe));
    setTiles(moved.board); setTileScore(score);
    if (score > bestScore) { setBestScore(score); try { localStorage.setItem(BEST_2048_KEY, String(score)); } catch { /* not saved */ } }
    setTileNote(over ? `You reached ${score} points. A fresh board is waiting whenever you are.` : moved.score ? `A soft little merge: +${moved.score}.` : "Nice slide. Keep making room for the next pair.");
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
  // On phones the activity list scrolls sideways, so keep the current one in view.
  useEffect(() => {
    const nav = navRef.current;
    const active = nav?.querySelector<HTMLElement>('[aria-current="true"]');
    if (nav && active) nav.scrollTo({ left: active.offsetLeft - (nav.clientWidth - active.offsetWidth) / 2 });
  }, [activity]);

  const chooseWouldYouRather = (answer: "first" | "second") => {
    const mayaAnswer = wyrIndex % 2 === 0 ? "second" : "first";
    setWyrAnswer(answer); setWyrNote(`You chose the ${answer} option. I’d choose the ${mayaAnswer} one — tell me what made yours feel right.`);
    save("wouldYouRather", { promptIndex: wyrIndex, answer, mayaAnswer }, "answered");
  };

  const startVoiceGame = () => {
    const Recognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!Recognition) { setVoiceNote("This browser doesn’t support live voice recognition. Try Chrome, or play the word prompt aloud in a call."); return; }
    const recognition = new Recognition(); recognition.lang = "en-IN"; recognition.onresult = (event: any) => { const said = event.results[0][0].transcript; const won = /let['’]?s play/i.test(said); if (won) cheerOn(); setVoiceNote(won ? `I heard “${said}.” You nailed it — one point to you.` : `I heard “${said}.” So close. Try saying “${name}, let’s play.”`); save("voice", { said }, won ? "won" : "try-again"); }; recognition.onerror = () => setVoiceNote("I missed that. Let’s try once more in a quieter moment."); recognition.start(); setVoiceNote(`Listening… say: “${name}, let’s play.”`);
  };
  const dayForDate = () => { if (!dateValue) return; const weekday = new Intl.DateTimeFormat(undefined, { weekday: "long" }).format(new Date(`${dateValue}T12:00:00`)); setCalendarNote(`${dateValue} lands on a ${weekday}. Want to make it a gentle little plan?`); save("calendar", { dateValue, weekday }); };
  const mathCheck = () => { if (!mathAnswer.trim()) return; const { left, right } = mathProblem; const correct = Number(mathAnswer) === left * right; if (correct) cheerOn(); setMathNote(correct ? `Congratulations! ${left} × ${right} is ${left * right} — exactly. You’re quick.` : `Not quite. What is ${left} × ${right}? Tiny clue: ${mathClue(mathProblem)}`); save("math", { ...mathProblem, answer: mathAnswer }, correct ? "won" : "try-again"); };
  const nextMathProblem = () => { const next = createMathProblem(); setMathProblem(next); setMathAnswer(""); setMathNote(`Here’s a fresh one: what is ${next.left} × ${next.right}?`); };

  const checkRiddle = () => {
    if (!guess.trim()) return;
    const correct = RIDDLES[riddleIndex].accept.test(guess.toLowerCase());
    if (correct) { cheerOn(); setShowAnswer(true); }
    setRiddleNote(correct ? "Congratulations, you got it!" : "Not that one. Have another think.");
    save("brainteaser", { index: riddleIndex, guess }, correct ? "won" : "try-again");
  };
  const nextRiddle = () => { setRiddleIndex((riddleIndex + 1) % RIDDLES.length); setShowAnswer(false); setGuess(""); setRiddleNote(""); };

  const resetChess = () => { cancelThinking(); setFen(new Chess().fen()); setSelectedSquare(null); setLastMove([]); setChessNote("Fresh board. I’m ready when you are."); };
  const resetLudo = () => { cancelThinking(); setLudo(createLudoState()); setLudoRoll(null); setLudoDice(null); setLudoNote("Fresh round. Roll a six to bring a token out of the yard."); };
  const resetSnakes = () => { cancelThinking(); setSnakes(createSnakesLaddersState()); setSnakesDice(null); setSnakesNote("Fresh board. You have the first roll."); };
  const resetConnect = () => { cancelThinking(); setConnectFour(createConnectFourBoard()); setConnectNote("Fresh board. Your golden disc goes first."); };
  const reset2048 = () => { clearTimeout(winTimer.current); setTiles(create2048Board()); setTileScore(0); setTileNote("Fresh board. You’ve got this."); };
  const resetXo = () => { cancelThinking(); setXo(Array(9).fill("")); setXoNote("Fresh board. You begin."); };
  const playAgain = () => { setWin(null); ({ chess: resetChess, ludo: resetLudo, snakesLadders: resetSnakes, connectFour: resetConnect, game2048: reset2048, ticTacToe: resetXo, sudoku: () => loadSudoku(sudokuDifficulty) } as Partial<Record<Activity, () => void>>)[activity]?.(); };
  const levelPicker = <div className="maya-difficulty-picker" role="group" aria-label={`How well ${name} plays`}>{LEVELS.map(([value, label]) => <button key={value} className={level === value ? "active" : ""} aria-pressed={level === value} onClick={() => onLevel(value)}>{label}</button>)}</div>;

  const menu: Array<{ key: Activity; label: string; icon: typeof Gamepad2 }> = [
    { key: "chess", label: "Chess", icon: Trophy }, { key: "ludo", label: "Ludo", icon: Dices }, { key: "snakesLadders", label: "Snakes & ladders", icon: Waypoints }, { key: "connectFour", label: "Connect four", icon: CircleDot }, { key: "game2048", label: "2048", icon: Grid2X2 }, { key: "wouldYouRather", label: "Would you rather", icon: MessageCircleHeart }, { key: "sudoku", label: "Sudoku", icon: Grid3X3 }, { key: "ticTacToe", label: "XO", icon: X }, { key: "brainteaser", label: "Brain teasers", icon: BrainCircuit }, { key: "math", label: "Math", icon: Calculator }, { key: "calendar", label: "Calendar", icon: CalendarDays }, { key: "voice", label: "Voice game", icon: Mic }, { key: "youtube", label: "Co-watch", icon: Youtube },
  ];
  const ludoLegal = ludoRoll ? ludoLegalTokens(ludo, "user", ludoRoll) : [];

  return <MayaDialog title="Games and co-watch" closeLabel="Close activities" className="maya-activity-modal" backdropClassName="maya-activity-backdrop" dismissOutside={false} onClose={onClose}><div className="maya-activity-layout"><nav ref={navRef} aria-label="Activities">{menu.map((item) => { const Icon = item.icon; return <button key={item.key} className={activity === item.key ? "active" : ""} aria-current={activity === item.key} title={item.label} onClick={() => { if (item.key === activity) return; cancelThinking(); clearTimeout(winTimer.current); setActivity(item.key); }}><Icon size={16}/>{item.label}</button>; })}</nav><div className="maya-game-stage" key={activity}>{cheer > 0 && <Confetti key={cheer} pieces={24}/>}<div className="maya-game">
    {activity === "chess" && <><div className="maya-stage-heading"><div><h3>Chess</h3><p>You’re white. Tap a piece, then a square.</p></div><button onClick={resetChess}><RotateCcw size={14}/> Reset</button></div>{levelPicker}<BoardGrid columns={8} start={52} label="Chess board. Use the arrow keys to move between squares." className={`maya-board maya-chess-board ${thinkingGame === "chess" ? "is-thinking" : ""}`}>{squares.map((entry, index) => { const row = Math.floor(index / 8); const column = index % 8; const square = `${"abcdefgh"[column]}${8 - row}`; const isTarget = chessTargets.has(square); const inCheck = entry?.type === "k" && entry.color === chess.turn() && chess.isCheck(); return <button key={square} aria-label={`${square}${entry ? `, ${entry.color === "w" ? "white" : "black"} ${PIECE_NAMES[entry.type]}` : ", empty"}${isTarget ? ", can move here" : ""}`} aria-pressed={selectedSquare === square} onClick={() => chessMove(square)} aria-disabled={thinkingGame === "chess"} className={`${(row + column) % 2 ? "dark" : "light"} ${selectedSquare === square ? "selected" : ""} ${lastMove.includes(square) ? "last" : ""} ${isTarget ? entry ? "capture" : "target" : ""} ${inCheck ? "check" : ""}`}>{column === 0 && <small className="rank">{8 - row}</small>}{row === 7 && <small className="file">{"abcdefgh"[column]}</small>}{entry && <ChessPiece type={entry.type} color={entry.color}/>}</button>; })}</BoardGrid><div className="maya-captured">{([["b", "You took"], ["w", `${name} took`]] as const).map(([color, label]) => { const taken = capturedPieces(color); return <p key={color}><span>{label}</span>{taken.length ? <span role="img" aria-label={taken.map((type) => PIECE_NAMES[type]).join(", ")}>{taken.map((type, index) => <ChessPiece key={index} type={type} color={color}/>)}</span> : <span>nothing yet</span>}</p>; })}</div><div role="status" className={`maya-game-note ${thinkingGame === "chess" ? "maya-thinking-note" : ""}`}>{chessNote}</div></>}
    {activity === "ludo" && <><div className="maya-stage-heading"><div><h3>Ludo</h3><p>You’re coral, bottom left. Get all four tokens to the middle. Stars are safe.</p></div><button onClick={resetLudo}><RotateCcw size={14}/> Reset</button></div>{levelPicker}<LudoBoard state={ludo} legal={ludoLegal} onMove={moveLudoToken}/><div className="maya-stage-actions"><Dice value={ludoDice?.value ?? null} turn={ludoDice?.count ?? 0} owner={ludoDice?.owner ?? "user"}/><button onClick={ludoRollForUser} disabled={thinkingGame === "ludo" || ludo.turn !== "user" || Boolean(ludo.winner) || Boolean(ludoRoll)}>{ludoRoll ? `Rolled ${ludoRoll}` : "Roll dice"}</button></div><p className="maya-tally">{ludo.winner ? `${ludo.winner === "user" ? "You" : name} won the round.` : `Home: you ${ludo.user.filter((position) => position === LUDO_FINISH).length} of 4, ${name} ${ludo.maya.filter((position) => position === LUDO_FINISH).length} of 4`}</p><div role="status" className={`maya-game-note ${thinkingGame === "ludo" ? "maya-thinking-note" : ""}`}>{ludoNote}</div></>}
    {activity === "snakesLadders" && <><div className="maya-stage-heading"><div><h3>Snakes &amp; ladders</h3><p>First to land exactly on 100 wins.</p></div><button onClick={resetSnakes}><RotateCcw size={14}/> Reset</button></div><SnakesBoard state={snakes}/><div className="maya-stage-actions"><Dice value={snakesDice?.value ?? null} turn={snakesDice?.count ?? 0} owner={snakesDice?.owner ?? "user"}/><button onClick={snakesRollForUser} disabled={thinkingGame === "snakesLadders" || snakes.turn !== "user" || Boolean(snakes.winner)}>Roll for you</button></div><p className="maya-tally"><i className="user-token"/>You: {snakes.user || "start"}<i className="maya-token"/>{name}: {snakes.maya || "start"}</p><div role="status" className={`maya-game-note ${thinkingGame === "snakesLadders" ? "maya-thinking-note" : ""}`}>{snakesNote}</div><button className="maya-discuss-button maya-game-discuss" onClick={() => onDiscuss(`${name}, we’re playing Snakes & Ladders. I’m on ${snakes.user} and you’re on ${snakes.maya}. ${snakes.winner ? `The round ended with ${snakes.winner === "user" ? "me" : "you"} winning.` : "Give me a playful little pep talk for my next roll."}`)}>Talk about this round</button></>}
    {activity === "connectFour" && <><div className="maya-stage-heading"><div><h3>Connect four</h3><p>You’re gold. Get four in a row.</p></div><button onClick={resetConnect}><RotateCcw size={14}/> Reset</button></div>{levelPicker}<BoardGrid columns={7} start={38} label="Connect four board. Use the arrow keys to choose a column." className={`maya-board maya-connect-four ${thinkingGame === "connectFour" ? "is-thinking" : ""}`}>{connectFour.flatMap((row, rowIndex) => row.map((cell, colIndex) => <button key={`${rowIndex}-${colIndex}`} data-column={colIndex + 1} className={connectFourLine(connectFour).some(([r, c]) => r === rowIndex && c === colIndex) ? "winning" : ""} onClick={() => connectMove(colIndex)} aria-disabled={thinkingGame === "connectFour" || Boolean(connectFourResult(connectFour))} aria-label={`Drop in column ${colIndex + 1}. Row ${rowIndex + 1}, ${cell === "U" ? "your disc" : cell === "M" ? `${name}’s disc` : "empty"}`}>{cell && <i className={cell === "U" ? "user-disc" : "maya-disc"} style={{ "--drop": rowIndex + 1 } as React.CSSProperties}/>}</button>))}</BoardGrid><div role="status" className={`maya-game-note ${thinkingGame === "connectFour" ? "maya-thinking-note" : ""}`}>{connectNote}</div><button className="maya-discuss-button maya-game-discuss" onClick={() => onDiscuss(`${name}, we’re in a Connect Four round. I’m gold and you’re plum. ${connectFourResult(connectFour) ? ({ U: "I won this one.", M: "You won this one.", draw: "It ended in a draw." })[connectFourResult(connectFour)!] : "Talk me through one playful thing you notice about our board."}`)}>Talk about the board</button></>}
    {activity === "game2048" && <><div className="maya-stage-heading"><div><h3>2048</h3><p>{isTouch ? "Swipe the board to slide the tiles." : "Slide with the arrow keys or the buttons."}</p></div><button onClick={reset2048}><RotateCcw size={14}/> Reset</button></div><div className="maya-2048-score"><span>Score <strong>{tileScore}</strong></span><span>Best <strong>{bestScore}</strong></span></div><div className="maya-board maya-2048-board" role="img" aria-label={`2048 board. ${tiles.map((row, index) => `Row ${index + 1}: ${row.map((tile) => tile || "empty").join(", ")}`).join(". ")}`} onPointerDown={(event) => { swipeStart.current = [event.clientX, event.clientY]; event.currentTarget.setPointerCapture(event.pointerId); }} onPointerUp={endSwipe} onPointerCancel={() => { swipeStart.current = null; }}>{tiles.flatMap((row, r) => row.map((tile, c) => <div key={`${r}-${c}-${tile}`} data-value={tile || undefined}>{tile || ""}</div>))}</div><div className="maya-2048-controls">{(["up", "left", "down", "right"] as TileDirection[]).map((direction) => <button key={direction} onClick={() => tileMove(direction)} aria-label={`Move ${direction}`}>{direction === "up" ? "↑" : direction === "down" ? "↓" : direction === "left" ? "←" : "→"}</button>)}</div><div role="status" className="maya-game-note">{tileNote}</div><button className="maya-discuss-button maya-game-discuss" onClick={() => onDiscuss(`${name}, I’m playing 2048 and my score is ${tileScore}. The tiles I can see are ${tiles.flat().filter(Boolean).join(", ") || "just starting"}. Give me a gentle focus prompt, not a strategy lecture.`)}>Tell {name} about this run</button></>}
    {activity === "wouldYouRather" && <><div className="maya-stage-heading"><div><h3>Would you rather</h3><p>No wrong answers.</p></div><button onClick={() => { const next = nextWouldYouRatherIndex(wyrIndex); setWyrIndex(next); setWyrAnswer(null); setWyrNote("A new little question. There’s no wrong answer here."); }}><RotateCcw size={14}/> Another</button></div><div className="maya-social-card"><MessageCircleHeart size={30}/><p>{WOULD_YOU_RATHER_PROMPTS[wyrIndex]}</p><div><button className={wyrAnswer === "first" ? "selected" : ""} onClick={() => chooseWouldYouRather("first")}>First option</button><button className={wyrAnswer === "second" ? "selected" : ""} onClick={() => chooseWouldYouRather("second")}>Second option</button></div><button className="maya-discuss-button" disabled={!wyrAnswer} onClick={() => onDiscuss(`${name}, I chose the ${wyrAnswer} option for: “${WOULD_YOU_RATHER_PROMPTS[wyrIndex]}” — tell me which you’d choose and ask me one thoughtful follow-up.`)}>Talk it through with {name}</button></div><div role="status" className="maya-game-note">{wyrNote}</div></>}
    {activity === "sudoku" && <><div className="maya-stage-heading"><div><h3>Sudoku</h3><p>Fill every row, column and box with 1 to 9.</p></div><button onClick={sudokuHint}><Lightbulb size={14}/> Hint</button></div><div className="maya-difficulty-picker">{(Object.keys(SUDOKU_DIFFICULTIES) as SudokuDifficulty[]).map((difficulty) => <button key={difficulty} className={sudokuDifficulty === difficulty ? "active" : ""} aria-pressed={sudokuDifficulty === difficulty} onClick={() => loadSudoku(difficulty)}>{difficulty}</button>)}</div><BoardGrid columns={9} label="Sudoku board. Use the arrow keys to move between squares." className="maya-board maya-sudoku-board">{sudoku.flatMap((row, r) => row.map((cell, c) => { const index = r * 9 + c; const active = sudokuCell === null ? null : [Math.floor(sudokuCell / 9), sudokuCell % 9]; const related = active && (active[0] === r || active[1] === c || (Math.floor(active[0] / 3) === Math.floor(r / 3) && Math.floor(active[1] / 3) === Math.floor(c / 3))); return <input key={index} aria-label={`Row ${r + 1} column ${c + 1}`} value={cell || ""} readOnly={sudokuPack.givens[r][c]} onFocus={(event) => { setSudokuCell(index); event.target.select(); }} onChange={(event) => editSudoku(r, c, event.target.value)} inputMode={isTouch ? "none" : "numeric"} autoComplete="off" aria-invalid={conflicts.has(index)} className={`${sudokuPack.givens[r][c] ? "given" : ""} ${related ? "related" : ""} ${active && cell && sudoku[active[0]][active[1]] === cell ? "same" : ""} ${conflicts.has(index) ? "clash" : ""} ${sudokuCell === index ? "current" : ""}`}/>; }))}</BoardGrid><div className="maya-number-pad" role="group" aria-label="Number pad">{["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((digit) => <button key={digit} onClick={() => typeSudoku(digit)}>{digit}</button>)}<button onClick={() => typeSudoku("")} aria-label="Erase"><Delete size={18}/></button></div><div className="maya-stage-actions"><button onClick={validateSudoku}><Check size={14}/> Check board</button><span role="status">{sudokuMessage}</span></div></>}
    {activity === "ticTacToe" && <><div className="maya-stage-heading"><div><h3>XO</h3><p>You’re X. Get three in a row.</p></div><button onClick={resetXo}><RotateCcw size={14}/> Reset</button></div>{levelPicker}<BoardGrid columns={3} start={4} label="XO board. Use the arrow keys to move between squares." className={`maya-board maya-xo-board ${thinkingGame === "ticTacToe" ? "is-thinking" : ""}`}>{xo.map((cell, index) => <button key={index} className={ticTacToeLine(xo).includes(index) ? "winning" : ""} aria-label={`Square ${index + 1}, ${cell || "empty"}`} onClick={() => xoMove(index)} aria-disabled={thinkingGame === "ticTacToe" || Boolean(ticTacToeResult(xo))}>{cell && <svg viewBox="0 0 40 40" className={cell === "X" ? "x" : "o"} aria-hidden="true">{cell === "X" ? <path d="M11 11l18 18M29 11 11 29"/> : <circle cx="20" cy="20" r="10"/>}</svg>}</button>)}</BoardGrid><div role="status" className={`maya-game-note ${thinkingGame === "ticTacToe" ? "maya-thinking-note" : ""}`}>{xoNote}</div></>}
    {activity === "brainteaser" && <><div className="maya-stage-heading"><div><h3>Brain teasers</h3><p>Take your time before you peek.</p></div><button onClick={nextRiddle}><RotateCcw size={14}/> Another</button></div><div className="maya-riddle"><BrainCircuit size={28}/><p>{RIDDLES[riddleIndex].q}</p><form className="maya-inline-form" onSubmit={(event) => { event.preventDefault(); checkRiddle(); }}><input value={guess} maxLength={60} onChange={(event) => setGuess(event.target.value)} placeholder="Your guess" aria-label="Your guess"/><button type="submit">Check</button></form><small role="status">{riddleNote}</small><button onClick={() => { setShowAnswer(!showAnswer); save("brainteaser", { index: riddleIndex }, showAnswer ? undefined : "viewed"); }}>{showAnswer ? RIDDLES[riddleIndex].a : "Reveal the answer"}</button></div></>}
    {activity === "math" && <><div className="maya-stage-heading"><div><h3>Math</h3><p>A quick one, in your head.</p></div><button onClick={nextMathProblem}><RotateCcw size={14}/> Another</button></div><div className="maya-riddle"><p role="status">{mathNote}</p><form className="maya-inline-form" onSubmit={(event) => { event.preventDefault(); mathCheck(); }}><input value={mathAnswer} onChange={(event) => setMathAnswer(event.target.value)} inputMode="numeric" placeholder="Your answer" aria-label="Your answer"/><button type="submit">Check</button></form></div></>}
    {activity === "calendar" && <><div className="maya-stage-heading"><div><h3>Calendar</h3><p>Find the weekday for any date.</p></div></div><div className="maya-riddle"><CalendarDays size={28}/><p role="status">{calendarNote}</p><form className="maya-inline-form" onSubmit={(event) => { event.preventDefault(); dayForDate(); }}><input type="date" aria-label="Date" value={dateValue} onChange={(event) => setDateValue(event.target.value)}/><button type="submit">Find the day</button></form></div></>}
    {activity === "voice" && <><div className="maya-stage-heading"><div><h3>Voice game</h3><p>Say the phrase out loud.</p></div></div><div className="maya-riddle"><Mic size={28}/><p>{voiceNote}</p><button onClick={startVoiceGame}><Mic size={14}/> Start listening</button></div></>}
    {activity === "youtube" && <CoWatch/>}
  </div></div></div>{win && <Celebration win={win} onAgain={playAgain} onClose={() => setWin(null)}/>}</MayaDialog>;
}
