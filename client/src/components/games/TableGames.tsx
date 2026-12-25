import { Flag, Mic, RotateCcw, Shuffle } from "lucide-react";
import { useEffect, useRef, useState, type MutableRefObject, type ReactNode } from "react";
import { BoardGrid } from "@/components/BoardGrid";
import type { GameLevel } from "@/lib/mayaGameEngine";
import { useMayaName } from "@/lib/mayaName";
import * as rules from "@/lib/mayaTableGames";
import { mayaWin, userWin, type Win } from "./Celebration";

export type TableGameProps = {
  /** Keeps each game as it was while another one is open. */
  kept: Map<string, unknown>;
  level: GameLevel;
  levelPicker: ReactNode;
  /** Turns a pause in milliseconds into one that follows the user's pace setting. */
  pause: (ms: number) => number;
  callMe: string;
  /** Who begins the next game. Ask once for each new game, because the user may want to take turns. */
  starts: () => rules.Side;
  /** The colour of the user's discs, in words. */
  mine: string;
  onWin: (win: Win) => void;
  onFresh: () => void;
  again: MutableRefObject<(() => void) | null>;
};

export function useKept<T>(kept: Map<string, unknown>, key: string, create: () => T) {
  const [value, setValue] = useState<T>(() => kept.has(key) ? kept.get(key) as T : create());
  kept.set(key, value);
  return [value, setValue] as const;
}

/** Plays Maya's turn after a short pause. Leaving the game stops the pause; coming back starts it again. */
export function useMayaTurn(waiting: boolean, state: unknown, delay: number, play: () => void) {
  const latest = useRef(play);
  latest.current = play;
  useEffect(() => { if (!waiting) return; const timer = setTimeout(() => latest.current(), delay); return () => clearTimeout(timer); }, [waiting, state]);
}

export function Heading({ title, children, onReset, action = "Reset" }: { title: string; children: ReactNode; onReset?: () => void; action?: string }) {
  return <div className="maya-stage-heading"><div><h3>{title}</h3><p>{children}</p></div>{onReset && <button onClick={onReset}><RotateCcw size={14}/> {action}</button>}</div>;
}
export const Note = ({ children, thinking = false }: { children: ReactNode; thinking?: boolean }) => <div role="status" className={`maya-game-note ${thinking ? "maya-thinking-note" : ""}`}>{children}</div>;
export const Score = ({ you, maya, name }: { you: number; maya: number; name: string }) => <p className="maya-tally"><i className="user-disc"/>You: {you}<i className="maya-disc"/>{name}: {maya}</p>;
/** Announces the end of a round once, at the move that ended it. */
export const settle = (outcome: rules.Outcome, props: TableGameProps, mine: string, hers: string) => { if (outcome === "user") props.onWin(userWin(mine, props.callMe)); if (outcome === "maya") props.onWin(mayaWin(hers)); };
const place = (index: number) => `${"abcdefgh"[index % 8]}${8 - Math.floor(index / 8)}`;

export function Checkers(props: TableGameProps) {
  const name = useMayaName();
  const [state, setState] = useKept(props.kept, "checkers", () => ({ ...rules.createCheckers(), turn: props.starts() }));
  const [picked, setPicked] = useState<number | null>(null);
  const outcome = rules.checkersOutcome(state);
  const steps = rules.checkersSteps(state);
  const from = state.turn === "user" ? state.chain ?? picked : null;
  const targets = new Set(steps.filter((step) => step.from === from).map((step) => step.to));
  const waiting = !outcome && state.turn === "maya";
  const go = (step: rules.CheckersStep) => { const next = rules.playCheckers(state, step); setState(next); setPicked(null); settle(rules.checkersOutcome(next), props, "I have no moves left.", "You have no moves left."); };
  useMayaTurn(waiting, state, props.pause(state.chain === null ? 900 : 500), () => { const step = rules.mayaCheckersStep(state, props.level); if (step) go(step); });
  const reset = () => { props.onFresh(); setState({ ...rules.createCheckers(), turn: props.starts() }); setPicked(null); };
  props.again.current = reset;
  const left = (side: rules.Side) => state.board.filter((piece) => piece?.side === side).length;
  const press = (index: number) => {
    if (outcome || state.turn !== "user") return;
    const step = steps.find((entry) => entry.from === from && entry.to === index);
    if (step) go(step); else if (state.chain === null) setPicked(state.board[index]?.side === "user" && index !== picked ? index : null);
  };
  return <><Heading title="Checkers" onReset={reset}>You’re {props.mine} and move up. If you can jump, you must.</Heading>{props.levelPicker}
    <BoardGrid columns={8} start={40} label="Checkers board. Use the arrow keys to move between squares." className={`maya-board maya-chess-board ${waiting ? "is-thinking" : ""}`}>{state.board.map((piece, index) => { const movable = state.turn === "user" && !outcome && steps.some((step) => step.from === index); return <button key={index} aria-label={`${place(index)}, ${piece ? `${piece.side === "user" ? "your" : `${name}’s`} ${piece.king ? "king" : "piece"}` : "empty"}${targets.has(index) ? ", can move here" : movable ? ", can move" : ""}`} aria-pressed={from === index} aria-disabled={waiting || Boolean(outcome)} onClick={() => press(index)} className={`${rules.isDarkSquare(index) ? "dark" : "light"} ${from === index ? "selected" : ""} ${targets.has(index) ? "target" : ""}`}>{piece && <i className={`maya-checker ${piece.side}-disc ${movable ? "movable" : ""}`}>{piece.king && <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 8 4 4 4-7 4 7 4-4-2 10H6Z"/></svg>}</i>}</button>; })}</BoardGrid>
    <Score you={left("user")} maya={left("maya")} name={name}/>
    <Note thinking={waiting}>{outcome ? outcome === "draw" ? "A draw. Nobody has taken anything for a long time." : outcome === "user" ? "You won." : "I won." : waiting ? "My move…" : state.chain !== null ? "You can jump again with the same piece." : steps[0]?.taken !== null ? "You have a jump to make." : "Your move."}</Note></>;
}

export function Reversi(props: TableGameProps) {
  const name = useMayaName();
  const [state, setState] = useKept(props.kept, "reversi", () => ({ ...rules.createReversi(), turn: props.starts() }));
  const [last, setLast] = useKept<number | null>(props.kept, "reversiLast", () => null);
  const outcome = rules.reversiOutcome(state);
  const moves = new Set(rules.reversiMoves(state));
  const waiting = !outcome && state.turn === "maya";
  const count = (side: rules.Side) => rules.reversiCount(state.board, side);
  const go = (index: number) => { const next = rules.playReversi(state, index); if (next === state) return; setState(next); setLast(index); settle(rules.reversiOutcome(next), props, `You hold ${rules.reversiCount(next.board, "user")} squares to ${rules.reversiCount(next.board, "maya")}.`, `I hold ${rules.reversiCount(next.board, "maya")} squares to ${rules.reversiCount(next.board, "user")}.`); };
  useMayaTurn(waiting, state, props.pause(900), () => { const move = rules.mayaReversiMove(state, props.level); if (move !== undefined) go(move); });
  const reset = () => { props.onFresh(); setState({ ...rules.createReversi(), turn: props.starts() }); setLast(null); };
  props.again.current = reset;
  return <><Heading title="Reversi" onReset={reset}>You’re {props.mine}. Trap {name}’s discs between yours to flip them.</Heading>{props.levelPicker}
    <BoardGrid columns={8} start={19} label="Reversi board. Use the arrow keys to move between squares." className={`maya-board maya-reversi-board ${waiting ? "is-thinking" : ""}`}>{state.board.map((cell, index) => { const open = state.turn === "user" && moves.has(index); return <button key={index} aria-label={`${place(index)}, ${cell ? cell === "user" ? "your disc" : `${name}’s disc` : open ? "can play here" : "empty"}`} aria-disabled={!open} className={`${open ? "open" : ""} ${last === index ? "last" : ""}`} onClick={() => { if (open) go(index); }}>{cell && <i key={cell} className={`${cell}-disc`}/>}</button>; })}</BoardGrid>
    <Score you={count("user")} maya={count("maya")} name={name}/>
    <Note thinking={waiting}>{outcome ? outcome === "draw" ? "A draw, square for square." : `${outcome === "user" ? "You" : "I"} won, ${Math.max(count("user"), count("maya"))} to ${Math.min(count("user"), count("maya"))}.` : waiting ? state.passed === "user" ? "You have nowhere to play, so I go again." : "My move…" : state.passed === "maya" ? "I have nowhere to play. Go again." : "Your move."}</Note></>;
}

export function DotsAndBoxes(props: TableGameProps) {
  const name = useMayaName();
  const [state, setState] = useKept(props.kept, "dots", () => ({ ...rules.createDots(), turn: props.starts() }));
  const [last, setLast] = useKept<number | null>(props.kept, "dotsLast", () => null);
  const outcome = rules.dotsOutcome(state);
  const waiting = !outcome && state.turn === "maya";
  const go = (line: number) => { const next = rules.playDots(state, line); if (next === state) return; setState(next); setLast(line); settle(rules.dotsOutcome(next), props, `You closed ${rules.dotsCount(next, "user")} of the 16 boxes.`, `I closed ${rules.dotsCount(next, "maya")} of the 16 boxes.`); };
  useMayaTurn(waiting, state, props.pause(650), () => { const line = rules.mayaDotsLine(state, props.level); if (line !== undefined) go(line); });
  const reset = () => { props.onFresh(); setState({ ...rules.createDots(), turn: props.starts() }); setLast(null); };
  props.again.current = reset;
  const lines = state.lines.map((owner, line) => { const across = line < 20; const [row, col] = across ? [Math.floor(line / 4), line % 4] : [Math.floor((line - 20) / 5), (line - 20) % 5]; return { line, owner, across, row, col }; });
  return <><Heading title="Dots and boxes" onReset={reset}>Draw a line. Close a box to keep it and go again.</Heading>{props.levelPicker}
    <div className={`maya-board maya-dots-board ${waiting ? "is-thinking" : ""}`} role="group" aria-label="Dots and boxes">
      {state.boxes.map((owner, box) => owner && <i key={box} className={`${owner}-box`} style={{ left: `${10 + (box % 4) * 20}%`, top: `${10 + Math.floor(box / 4) * 20}%` }}/>)}
      {lines.map(({ line, owner, across, row, col }) => <button key={line} className={`${across ? "across" : "down"} ${owner ? `${owner}-line` : ""} ${last === line ? "last" : ""}`} style={{ left: `${10 + col * 20}%`, top: `${10 + row * 20}%` }} disabled={Boolean(owner)} aria-disabled={waiting} aria-label={`${across ? "Line across" : "Line down"}, row ${row + 1}, column ${col + 1}${owner ? `, drawn by ${owner === "user" ? "you" : name}` : ""}`} onClick={() => { if (!waiting && !outcome) go(line); }}/>)}
      {Array.from({ length: 25 }, (_, dot) => <span key={dot} style={{ left: `${10 + (dot % 5) * 20}%`, top: `${10 + Math.floor(dot / 5) * 20}%` }}/>)}
    </div>
    <Score you={rules.dotsCount(state, "user")} maya={rules.dotsCount(state, "maya")} name={name}/>
    <Note thinking={waiting}>{outcome ? outcome === "draw" ? "Eight boxes each. A draw." : `${outcome === "user" ? "You" : "I"} won.` : waiting ? "My move…" : "Your move."}</Note></>;
}

const CARD_NAMES = ["mango", "teacup", "kite", "moon", "bell", "umbrella", "fish", "flower", "drum", "key"];
const CARD_ART: ReactNode[] = [
  <><path fill="#e8a92f" d="M25 9c9 4 10 17 3 23-7 6-19 4-20-5C7 17 15 5 25 9Z"/><path fill="none" stroke="#6b4a2f" strokeWidth="2.5" d="M25 10c0-3 2-5 4-6"/></>,
  <><path fill="#dd5a35" d="M7 14h22v9a8 8 0 0 1-8 8h-6a8 8 0 0 1-8-8Z"/><path fill="none" stroke="#dd5a35" strokeWidth="3" d="M29 17h2a4 4 0 0 1 0 8h-3M14 10V6M21 10V6"/></>,
  <><path fill="#7d2f56" d="M20 4 32 17 20 30 8 17Z"/><path fill="none" stroke="#e8a92f" strokeWidth="2" d="M20 4v26M8 17h24M20 30c-3 3 3 4 0 7"/></>,
  <path fill="#d99a2b" d="M26 6a15 15 0 1 0 8 21A13 13 0 0 1 26 6Z"/>,
  <><path fill="#c98a2b" d="M20 6c7 0 9 6 9 12 0 5 3 7 3 9H8c0-2 3-4 3-9 0-6 2-12 9-12Z"/><circle cx="20" cy="31" r="3.5" fill="#6b4a2f"/></>,
  <><path fill="#b4235a" d="M5 20a15 15 0 0 1 30 0c-3-2-5-2-7.5 0-3-2-5-2-7.5 0-3-2-5-2-7.5 0-3-2-5-2-7.5 0Z"/><path fill="none" stroke="#4b1b35" strokeWidth="2.5" d="M20 19v12a3.5 3.5 0 0 0 7 0"/></>,
  <><path fill="#e2603a" d="M5 20c6-10 18-10 24 0-6 10-18 10-24 0Zm22 0 8-7v14Z"/><circle cx="13" cy="18" r="2" fill="#fff"/></>,
  <><g fill="#c94a72"><circle cx="20" cy="11" r="6"/><circle cx="29" cy="18" r="6"/><circle cx="25.5" cy="28" r="6"/><circle cx="14.5" cy="28" r="6"/><circle cx="11" cy="18" r="6"/></g><circle cx="20" cy="20" r="5" fill="#e8a92f"/></>,
  <><path fill="#a34a2f" d="M8 13h24v14a12 6 0 0 1-24 0Z"/><ellipse cx="20" cy="13" rx="12" ry="5.5" fill="#f3d9b8"/><path stroke="#4b1b35" strokeWidth="2.5" d="m24 12 9-8M16 12 7 4"/></>,
  <><circle cx="13" cy="20" r="7" fill="none" stroke="#8a6a52" strokeWidth="4"/><path fill="none" stroke="#8a6a52" strokeWidth="4" d="M20 20h15v6M29 20v5"/></>,
];

export function Memory(props: TableGameProps) {
  const name = useMayaName();
  const [state, setState] = useKept(props.kept, "memory", () => ({ ...rules.createPairs(), turn: props.starts() }));
  const outcome = rules.pairsOutcome(state);
  const waiting = !outcome && state.turn === "maya";
  const flip = (card: number) => { const next = rules.turnCard(state, card, props.level); if (next === state) return; setState(next); settle(rules.pairsOutcome(next), props, `You found ${rules.pairsCount(next, "user")} of the ten pairs.`, `I found ${rules.pairsCount(next, "maya")} of the ten pairs.`); };
  const both = state.up.length === 2;
  useMayaTurn(both || waiting, state, both ? 1100 : props.pause(800), () => { if (both) setState(rules.hidePair(state)); else { const card = rules.mayaCard(state); if (card !== undefined) flip(card); } });
  const reset = () => { props.onFresh(); setState({ ...rules.createPairs(), turn: props.starts() }); };
  props.again.current = reset;
  return <><Heading title="Memory" onReset={reset}>Turn two cards. A pair is yours and you go again.</Heading>{props.levelPicker}
    <BoardGrid columns={5} label="Memory cards. Use the arrow keys to move between cards." className={`maya-board maya-memory-board ${waiting ? "is-thinking" : ""}`}>{state.cards.map((art, index) => { const owner = state.owner[index]; const shown = owner || state.up.includes(index); return <button key={index} className={`${shown ? "up" : ""} ${owner ? `${owner}-card` : ""}`} aria-disabled={waiting || both || Boolean(shown)} aria-label={`Card ${index + 1}, ${shown ? CARD_NAMES[art] : "face down"}${owner ? owner === "user" ? ", yours" : `, ${name}’s` : ""}`} onClick={() => { if (!waiting && !both) flip(index); }}>{shown && <svg viewBox="0 0 40 40" aria-hidden="true">{CARD_ART[art]}</svg>}</button>; })}</BoardGrid>
    <Score you={rules.pairsCount(state, "user")} maya={rules.pairsCount(state, "maya")} name={name}/>
    <Note thinking={waiting}>{outcome ? outcome === "draw" ? "Five pairs each. A draw." : `${outcome === "user" ? "You" : "I"} won.` : both ? "Not a pair." : waiting ? "My turn…" : state.up.length ? "Now find its pair." : "Your turn."}</Note></>;
}

export function Battleship(props: TableGameProps) {
  const name = useMayaName();
  const [state, setState] = useKept(props.kept, "sea", rules.createSea);
  const outcome = rules.seaOutcome(state);
  const waiting = !outcome && state.turn === "maya";
  const shoot = (cell: number) => { const next = rules.fire(state, cell); if (next === state) return; setState(next); settle(rules.seaOutcome(next), props, "You sank the whole fleet.", "I sank your whole fleet."); };
  useMayaTurn(waiting, state, props.pause(750), () => shoot(rules.mayaShot(state, props.level)));
  const reset = () => { props.onFresh(); setState(rules.createSea()); };
  props.again.current = reset;
  const sunk = { user: rules.sunkShips(state, "user"), maya: rules.sunkShips(state, "maya") };
  const mark = (shooter: rules.Side, cell: number) => !state.shots[shooter].includes(cell) ? "" : sunk[shooter].some((ship) => ship.includes(cell)) ? "sunk" : rules.isHit(state, shooter, cell) ? "hit" : "miss";
  const lastShot = (shooter: rules.Side) => state.shots[shooter][state.shots[shooter].length - 1];
  const told = (shooter: rules.Side) => { const cell = lastShot(shooter); return cell === undefined ? "" : `${shooter === "user" ? "You" : "I"} ${({ hit: "hit", sunk: "sank a ship", miss: "missed" } as Record<string, string>)[mark(shooter, cell)]} at ${place(cell)}. `; };
  const mine = state.fleets.user.flat();
  return <><Heading title="Battleship" onReset={reset}>Fire at {name}’s water. Ships are 4, 3, 3 and 2 long.</Heading>{props.levelPicker}
    <BoardGrid columns={8} start={27} label={`${name}’s water. Use the arrow keys to move between squares.`} className={`maya-board maya-sea ${waiting ? "is-thinking" : ""}`}>{Array.from({ length: 64 }, (_, cell) => { const result = mark("user", cell); const reveal = outcome === "maya" && state.fleets.maya.flat().includes(cell); return <button key={cell} className={`${result} ${reveal ? "ship" : ""}`} aria-disabled={waiting || Boolean(outcome) || Boolean(result)} aria-label={`${place(cell)}, ${result || "not tried"}`} onClick={() => { if (!waiting && !outcome) shoot(cell); }}/>; })}</BoardGrid>
    <div className="maya-own-sea"><span>Your ships</span><div className="maya-sea" role="img" aria-label={`Your ships. ${name} has sunk ${sunk.maya.length} of 4.`}>{Array.from({ length: 64 }, (_, cell) => <i key={cell} className={`${mine.includes(cell) ? "ship" : ""} ${mark("maya", cell)}`}/>)}</div>{!state.shots.user.length && <button className="maya-discuss-button" onClick={() => setState({ ...state, fleets: { ...state.fleets, user: rules.placeFleet() } })}><Shuffle size={14}/> Move my ships</button>}</div>
    <p className="maya-tally">Sunk: you {sunk.user.length} of 4, {name} {sunk.maya.length} of 4</p>
    <Note thinking={waiting}>{outcome ? outcome === "user" ? "You won." : "I won." : waiting ? `${told("user")}My turn…` : `${told("maya")}Your shot.`}</Note></>;
}

const HAND_ART: Record<rules.Hand, ReactNode> = {
  rock: <path d="M10 19c0-3 4-3 4-1v-3c0-3 5-3 5 0v-1c0-3 5-3 5 0v1c0-3 5-3 5 0v3c0-3 5-2 5 1v7c0 6-4 9-10 9h-4c-6 0-10-4-10-9Z"/>,
  paper: <path d="M12 24V11c0-3 4-3 4 0v8V7c0-3 5-3 5 0v11V8c0-3 5-3 5 0v11-7c0-3 4-3 4 0v14c0 6-4 10-9 10-4 0-7-2-9-5l-6-8c-2-3 2-5 4-3Z"/>,
  scissors: <path d="M13 22 9 9c-1-3 3-4 4-1l5 11 3-12c1-3 5-2 4 1l-2 12c1-2 5-2 5 1 1-2 4-1 4 1v5c0 5-4 8-9 8s-9-3-10-8c-1-3 0-5 4-5h4"/>,
};
const TITLES: Record<rules.Hand, string> = { rock: "Rock", paper: "Paper", scissors: "Scissors" };
const HandArt = ({ hand }: { hand: rules.Hand }) => <svg viewBox="0 0 40 40" aria-hidden="true">{HAND_ART[hand]}</svg>;

export function RockPaperScissors(props: TableGameProps) {
  const name = useMayaName();
  const [rounds, setRounds] = useKept<Array<{ you: rules.Hand; maya: rules.Hand }>>(props.kept, "hands", () => []);
  const won = (side: rules.Side, list = rounds) => list.filter((round) => rules.handWinner(round.you, round.maya) === side).length;
  const over = won("user") === 5 || won("maya") === 5;
  const last = rounds[rounds.length - 1];
  const play = (you: rules.Hand) => {
    if (over) return;
    const next = [...rounds, { you, maya: rules.mayaHand(rounds.map((round) => round.you), props.level) }];
    setRounds(next);
    settle(won("user", next) === 5 ? "user" : won("maya", next) === 5 ? "maya" : null, props, `Five rounds to ${won("maya", next)}.`, `Five rounds to ${won("user", next)}.`);
  };
  const reset = () => { props.onFresh(); setRounds([]); };
  props.again.current = reset;
  const result = last && rules.handWinner(last.you, last.maya);
  return <><Heading title="Rock paper scissors" onReset={reset}>First to five rounds.</Heading>{props.levelPicker}
    <div className="maya-hands">
      <div className="maya-hands-table" key={rounds.length}>{(["you", "maya"] as const).map((side) => <div key={side}><strong>{side === "you" ? "You" : name} {won(side === "you" ? "user" : "maya")}</strong><span className={result === (side === "you" ? "user" : "maya") ? "won" : ""}>{last ? <HandArt hand={last[side]}/> : "?"}</span><small>{last ? TITLES[last[side]] : ""}</small></div>)}</div>
      <div className="maya-hands-pick" role="group" aria-label="Choose your hand">{rules.HANDS.map((hand) => <button key={hand} disabled={over} onClick={() => play(hand)}><HandArt hand={hand}/>{TITLES[hand]}</button>)}</div>
    </div>
    <Note>{over ? won("user") === 5 ? "You won." : "I won." : !last ? "Pick a hand. I choose mine before I see yours." : result === "draw" ? "Same hand. Nobody scores." : result === "user" ? `${TITLES[last.you]} beats ${last.maya}. Your round.` : `${TITLES[last.maya]} beats ${last.you}. My round.`}</Note></>;
}

export function Minesweeper(props: TableGameProps) {
  const [state, setState] = useKept(props.kept, "mines", () => rules.createMines("Easy"));
  const [flagging, setFlagging] = useState(false);
  const { side, mines } = rules.MINE_LEVELS[state.level];
  const won = rules.minesCleared(state);
  const start = (level: rules.MineLevel) => { props.onFresh(); setState(rules.createMines(level)); };
  props.again.current = () => start(state.level);
  const over = won || state.hit !== null;
  const flag = (index: number) => { if (!over) setState(rules.toggleFlag(state, index)); };
  const press = (index: number) => {
    if (over) return;
    if (flagging) { flag(index); return; }
    const next = rules.openCell(state, index); setState(next);
    if (next !== state && rules.minesCleared(next)) props.onWin(userWin(`You cleared the ${state.level.toLowerCase()} field.`, props.callMe));
  };
  return <><Heading title="Minesweeper" onReset={() => start(state.level)}>A number counts the mines touching that square.</Heading>
    <div className="maya-difficulty-picker" role="group" aria-label="Difficulty">{(Object.keys(rules.MINE_LEVELS) as rules.MineLevel[]).map((level) => <button key={level} className={state.level === level ? "active" : ""} aria-pressed={state.level === level} onClick={() => start(level)}>{level}</button>)}</div>
    <BoardGrid key={side} columns={side} label="Minefield. Use the arrow keys to move, Enter to open and F to flag." className="maya-board maya-mines-board" style={{ gridTemplateColumns: `repeat(${side}, minmax(0, 1fr))` }}>{Array.from({ length: side * side }, (_, index) => { const open = state.open.includes(index); const flagged = state.flags.includes(index); const mine = over && state.mines.includes(index); const near = open ? rules.minesNear(state, index) : 0; return <button key={index} className={`${open ? "open" : ""} ${state.hit === index ? "hit" : ""}`} data-near={near || undefined} aria-disabled={over || open} aria-label={`Row ${Math.floor(index / side) + 1}, column ${index % side + 1}, ${mine ? "mine" : open ? near ? `${near} nearby` : "clear" : flagged ? "flagged" : "closed"}`} onClick={() => press(index)} onContextMenu={(event) => { event.preventDefault(); flag(index); }} onKeyDown={(event) => { if (event.key.toLowerCase() === "f") flag(index); }}>{mine ? <i/> : flagged ? <Flag size="55%"/> : near || ""}</button>; })}</BoardGrid>
    <div className="maya-stage-actions maya-flag-row"><button aria-pressed={flagging} disabled={over} onClick={() => setFlagging(!flagging)}><Flag size={15}/> {flagging ? "Placing flags" : "Place flags"}</button><span>{Math.max(0, mines - state.flags.length)} mines left to flag</span></div>
    <Note>{won ? "Field cleared." : state.hit !== null ? "That was a mine. Reset to try again." : state.open.length ? "Open every square that isn’t a mine." : "Your first square is always safe."}</Note></>;
}

export function GuessTheWord(props: TableGameProps) {
  const name = useMayaName();
  const [state, setState] = useKept(props.kept, "word", () => rules.createWord());
  const misses = rules.wordMisses(state);
  const solved = rules.wordSolved(state);
  const over = solved || misses >= rules.MISSES_ALLOWED;
  const guess = (letter: string) => { const next = rules.guessLetter(state, letter); if (next === state) return; setState(next); if (rules.wordSolved(next)) props.onWin(userWin(`The word was “${next.word}”.`, props.callMe)); };
  const latest = useRef(guess);
  latest.current = guess;
  useEffect(() => { const onKey = (event: KeyboardEvent) => { if (!event.ctrlKey && !event.metaKey && !event.altKey && !(event.target as HTMLElement)?.closest?.("input, textarea")) latest.current(event.key.toLowerCase()); }; window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey); }, []);
  const reset = () => { props.onFresh(); setState(rules.createWord(state.word)); };
  props.again.current = reset;
  const shown = Array.from(state.word, (letter) => over || state.guessed.includes(letter) ? letter : "");
  return <><Heading title="Guess the word" onReset={reset} action="New word">{name} is thinking of a word. Find it letter by letter.</Heading>
    <div className="maya-word"><p>{state.clue}</p><div role="img" aria-label={`Word: ${shown.map((letter) => letter || "blank").join(", ")}`}>{shown.map((letter, index) => <span key={index} className={over && !state.guessed.includes(state.word[index]) ? "missed" : ""}>{letter}</span>)}</div>
      <div className="maya-lives" role="img" aria-label={`${rules.MISSES_ALLOWED - misses} misses left`}>{Array.from({ length: rules.MISSES_ALLOWED }, (_, index) => <i key={index} className={index < rules.MISSES_ALLOWED - misses ? "" : "gone"}/>)}</div></div>
    <div className="maya-letters" role="group" aria-label="Letters">{Array.from("qwertyuiopasdfghjklzxcvbnm", (letter) => <button key={letter} disabled={over || state.guessed.includes(letter)} className={state.guessed.includes(letter) ? state.word.includes(letter) ? "right" : "wrong" : ""} onClick={() => guess(letter)}>{letter}</button>)}</div>
    <Note>{solved ? "You found it." : over ? `Out of guesses. It was “${state.word}”.` : `${rules.MISSES_ALLOWED - misses} wrong guesses left.`}</Note></>;
}

export function Weekdays({ kept, onCheer, onSave }: Pick<TableGameProps, "kept"> & { onCheer: () => void; onSave: (state: Record<string, unknown>, result?: string) => void }) {
  const [round, setRound] = useKept(kept, "weekday", () => ({ index: Math.floor(Math.random() * rules.DATES.length), picked: "", streak: 0 }));
  const [date, setDate] = useState("");
  const [day, event] = rules.DATES[round.index];
  const answer = rules.weekdayOf(day);
  const nice = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
  const choose = (picked: string) => { if (round.picked) return; const right = picked === answer; if (right) onCheer(); setRound({ ...round, picked, streak: right ? round.streak + 1 : 0 }); onSave({ dateValue: day, weekday: answer, picked }, right ? "won" : "try-again"); };
  return <><Heading title="Weekdays" onReset={() => setRound({ ...round, index: (round.index + 1) % rules.DATES.length, picked: "" })} action="Next">Guess which day of the week it was.</Heading>
    <div className="maya-question"><p>{event}</p><strong>{nice(day)}</strong>
      <div className="maya-answers" role="group" aria-label="Weekday">{rules.WEEKDAYS.map((weekday) => <button key={weekday} aria-disabled={Boolean(round.picked)} className={round.picked ? weekday === answer ? "right" : weekday === round.picked ? "wrong" : "" : ""} onClick={() => choose(weekday)}>{weekday}</button>)}</div></div>
    <Note>{!round.picked ? `Right in a row: ${round.streak}` : round.picked === answer ? `Yes, a ${answer}. Right in a row: ${round.streak}` : `It was a ${answer}.`}</Note>
    <div className="maya-lookup"><label htmlFor="maya-weekday">Look up any date</label><input id="maya-weekday" type="date" value={date} onChange={(change) => setDate(change.target.value)}/><span role="status">{/^\d{4}-\d\d-\d\d$/.test(date) ? rules.weekdayOf(date) : ""}</span></div></>;
}

export function TongueTwisters({ kept, listenIn, onCheer, onSave }: Pick<TableGameProps, "kept"> & { listenIn: string; onCheer: () => void; onSave: (state: Record<string, unknown>, result?: string) => void }) {
  const [index, setIndex] = useKept(kept, "twister", () => 0);
  const [note, setNote] = useState("Press the button, then say it as fast as you can.");
  const [listening, setListening] = useState(false);
  const recognition = useRef<any>(null);
  useEffect(() => () => { const current = recognition.current; if (current) { current.onresult = current.onerror = current.onend = null; current.abort?.(); } }, []);
  const phrase = rules.TWISTERS[index];
  const listen = () => {
    if (listening) { recognition.current?.stop?.(); return; }
    const Recognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!Recognition) { setNote("This browser can’t listen. Chrome and Edge can."); return; }
    const next = new Recognition();
    recognition.current = next;
    // The phrases are English, so a Hindi call setting would not recognise them.
    next.lang = listenIn.startsWith("en") ? listenIn : "en-IN";
    const started = Date.now();
    next.onresult = (event: any) => {
      const said = String(event.results[0][0].transcript);
      const score = Math.round(rules.twisterScore(phrase, said) * 100);
      if (score >= 80) onCheer();
      setNote(`${score}% right in ${((Date.now() - started) / 1000).toFixed(1)} seconds. I heard “${said}”.`);
      onSave({ said, score }, score >= 80 ? "won" : "try-again");
    };
    next.onerror = () => { setListening(false); setNote("I didn’t catch that. Try again."); };
    next.onend = () => setListening(false);
    next.start(); setListening(true); setNote("Listening…");
  };
  return <><Heading title="Tongue twisters" onReset={() => { recognition.current?.abort?.(); setIndex((index + 1) % rules.TWISTERS.length); setNote("Press the button, then say it as fast as you can."); }} action="Next">Say it out loud. 80% right counts as a win.</Heading>
    <div className="maya-question"><p className="maya-twister">{phrase}</p><button className="maya-primary-button" aria-pressed={listening} onClick={listen}><Mic size={17}/> {listening ? "Stop" : "Start talking"}</button></div>
    <Note>{note}</Note></>;
}
