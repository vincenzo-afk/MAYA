import { Play } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { BoardGrid } from "@/components/BoardGrid";
import { swipeDirection } from "@/lib/mayaBoardNavigation";
import * as rules from "@/lib/mayaMoreGames";
import { useMayaName } from "@/lib/mayaName";
import type { Side } from "@/lib/mayaTableGames";
import { userWin } from "./Celebration";
import { Dice } from "./Dice";
import { Heading, Note, Score, settle, useKept, useMayaTurn, type TableGameProps } from "./TableGames";

function useBest(key: string) {
  const [best, setBest] = useState(() => { try { return Number(localStorage.getItem(key)) || 0; } catch { return 0; } });
  const report = (score: number) => { if (score <= best) return; setBest(score); try { localStorage.setItem(key, String(score)); } catch { /* not saved */ } };
  return [best, report] as const;
}
function Picker<T extends string>({ label, options, value, onPick }: { label: string; options: readonly T[]; value: T; onPick: (value: T) => void }) {
  return <div className="maya-difficulty-picker" role="group" aria-label={label}>{options.map((option) => <button key={option} className={value === option ? "active" : ""} aria-pressed={value === option} onClick={() => onPick(option)}>{option}</button>)}</div>;
}
const keysOf = <T extends object>(value: T) => Object.keys(value) as Array<keyof T & string>;

export function FiveInARow(props: TableGameProps) {
  const name = useMayaName();
  const fresh = (): rules.RowState => ({ ...rules.createRow(), turn: props.starts() });
  const [state, setState] = useKept(props.kept, "row", fresh);
  const [last, setLast] = useKept<number | null>(props.kept, "rowLast", () => null);
  const outcome = rules.rowOutcome(state);
  const line = rules.rowLine(state);
  const waiting = !outcome && state.turn === "maya";
  const go = (cell: number) => { const next = rules.playRow(state, cell); if (next === state) return; setState(next); setLast(cell); settle(rules.rowOutcome(next), props, "You have five in a row.", "I have five in a row."); };
  useMayaTurn(waiting, state, props.pause(800), () => { const cell = rules.mayaRowMove(state, props.level); if (cell !== undefined) go(cell); });
  const reset = () => { props.onFresh(); setState(fresh()); setLast(null); };
  props.again.current = reset;
  return <><Heading title="Five in a row" onReset={reset}>You’re {props.mine}. Get five next to each other, in any direction.</Heading>{props.levelPicker}
    <BoardGrid columns={rules.ROW_SIDE} start={44} label="Five in a row board. Use the arrow keys to move between squares." className={`maya-board maya-row-board ${waiting ? "is-thinking" : ""}`}>{state.board.map((cell, index) => <button key={index} className={`${line.includes(index) ? "winning" : ""} ${last === index ? "last" : ""}`} aria-disabled={waiting || Boolean(outcome) || Boolean(cell)} aria-label={`Row ${Math.floor(index / rules.ROW_SIDE) + 1}, column ${index % rules.ROW_SIDE + 1}, ${cell ? cell === "user" ? "your disc" : `${name}’s disc` : "empty"}`} onClick={() => { if (!waiting) go(index); }}>{cell && <i className={`${cell}-disc`}/>}</button>)}</BoardGrid>
    <Note thinking={waiting}>{outcome ? outcome === "draw" ? "The board is full. A draw." : outcome === "user" ? "You won." : "I won." : waiting ? "My move…" : "Your move."}</Note></>;
}

export function Mancala(props: TableGameProps) {
  const name = useMayaName();
  const fresh = (): rules.MancalaState => ({ ...rules.createMancala(), turn: props.starts() });
  const [state, setState] = useKept(props.kept, "mancala", fresh);
  const [last, setLast] = useKept<{ pit: number; side: Side } | null>(props.kept, "mancalaLast", () => null);
  const outcome = rules.mancalaOutcome(state);
  const waiting = !outcome && state.turn === "maya";
  const moves = rules.mancalaMoves(state);
  const go = (pit: number) => { const next = rules.playMancala(state, pit); if (next === state) return; setLast({ pit, side: state.turn }); setState(next); settle(rules.mancalaOutcome(next), props, `You have ${next.pits[6]} stones to ${next.pits[13]}.`, `I have ${next.pits[13]} stones to ${next.pits[6]}.`); };
  useMayaTurn(waiting, state, props.pause(1100), () => { const pit = rules.mayaMancalaPit(state, props.level); if (pit !== undefined) go(pit); });
  const reset = () => { props.onFresh(); setState(fresh()); setLast(null); };
  props.again.current = reset;
  const stones = (pit: number) => <span aria-hidden="true">{Array.from({ length: Math.min(state.pits[pit], 12) }, (_, index) => <i key={index}/>)}</span>;
  const store = (side: Side) => { const pit = rules.storeOf(side); return <div className={`store ${side}`} role="img" aria-label={`${side === "user" ? "Your" : `${name}’s`} store: ${state.pits[pit]}`}><b>{state.pits[pit]}</b>{stones(pit)}</div>; };
  const pitButton = (pit: number) => { const mine = pit < 6; const open = mine && !waiting && !outcome && moves.includes(pit); return <button key={pit} className={`${mine ? "mine" : ""} ${open ? "target" : ""} ${last?.pit === pit ? "last" : ""}`} style={{ gridColumn: mine ? pit + 2 : 14 - pit, gridRow: mine ? 2 : 1 }} disabled={!mine} aria-disabled={!open} aria-label={`${mine ? "Your" : `${name}’s`} pit ${mine ? pit + 1 : pit - 6}, ${state.pits[pit]} stones`} onClick={() => { if (open) go(pit); }}>{stones(pit)}<b>{state.pits[pit]}</b></button>; };
  const again = last && last.side === state.turn;
  return <><Heading title="Mancala" onReset={reset}>Yours is the bottom row. Tap a pit to drop its stones one by one to the right. End in your store and you go again.</Heading>{props.levelPicker}
    <div className={`maya-board maya-mancala ${waiting ? "is-thinking" : ""}`} role="group" aria-label="Mancala board">{store("maya")}{[12, 11, 10, 9, 8, 7, 0, 1, 2, 3, 4, 5].map(pitButton)}{store("user")}</div>
    <Score you={state.pits[6]} maya={state.pits[13]} name={name}/>
    <Note thinking={waiting}>{outcome ? outcome === "draw" ? "24 stones each. A draw." : outcome === "user" ? "You won." : "I won." : waiting ? again ? "That ended in my store, so I go again." : "My move…" : again ? "That ended in your store. Go again." : "Your move."}</Note></>;
}

const SUIT_SIGNS = ["♠", "♥", "♣", "♦"].map((sign) => `${sign}\uFE0E`);
const cardName = (card: number) => `${({ A: "ace", J: "jack", Q: "queen", K: "king" } as Record<string, string>)[rules.RANKS[rules.rankOf(card)]] ?? rules.RANKS[rules.rankOf(card)]} of ${rules.SUITS[rules.suitOf(card)]}`;
const CardFace = ({ card }: { card: number }) => <span className={`maya-card ${rules.suitOf(card) % 2 ? "red" : ""}`} aria-hidden="true"><b>{rules.RANKS[rules.rankOf(card)]}</b><i>{SUIT_SIGNS[rules.suitOf(card)]}</i></span>;

export function CrazyEights(props: TableGameProps) {
  const name = useMayaName();
  const fresh = (): rules.EightsState => ({ ...rules.createEights(), turn: props.starts() });
  const [state, setState] = useKept(props.kept, "eights", fresh);
  const [said, setSaid] = useKept(props.kept, "eightsSaid", () => "");
  const [eight, setEight] = useState<number | null>(null);
  const outcome = rules.eightsOutcome(state);
  const waiting = !outcome && state.turn === "maya";
  const open = waiting || outcome ? [] : rules.layable(state);
  const move = (next: rules.EightsState, text: string) => { if (next === state) return; setState(next); setSaid(text); setEight(null); settle(rules.eightsOutcome(next), props, `I still had ${next.hands.maya.length} card${next.hands.maya.length === 1 ? "" : "s"}.`, `You still had ${next.hands.user.length} card${next.hands.user.length === 1 ? "" : "s"}.`); };
  useMayaTurn(waiting, state, props.pause(1100), () => {
    const choice = rules.mayaCardToLay(state, props.level);
    if (choice) { move(rules.layCard(state, choice.card, choice.suit), rules.isEight(choice.card) ? `I played an eight. Now it’s ${rules.SUITS[choice.suit]}.` : `I played the ${cardName(choice.card)}.`); return; }
    const next = rules.drawCard(state);
    move(next, next.hands.maya.length > state.hands.maya.length ? next.turn === "maya" ? "I drew a card, and it fits." : "I drew a card and can’t play." : "I can’t play, and there’s nothing to draw.");
  });
  const reset = () => { props.onFresh(); setState(fresh()); setSaid(""); setEight(null); };
  props.again.current = reset;
  const lay = (card: number) => { if (!open.includes(card)) return; if (rules.isEight(card)) setEight(eight === card ? null : card); else move(rules.layCard(state, card), ""); };
  const top = rules.topCard(state);
  return <><Heading title="Crazy eights" onReset={reset}>Match the suit or the number. An eight goes on anything. First to run out of cards wins.</Heading>{props.levelPicker}
    <div className={`maya-cards ${waiting ? "is-thinking" : ""}`}>
      <div className="maya-her-cards" role="img" aria-label={`${name} has ${state.hands.maya.length} cards`}>{state.hands.maya.slice(0, 14).map((card) => <i key={card}/>)}<span>{name}: {state.hands.maya.length}</span></div>
      <div className="maya-card-middle">
        <button className="maya-card-deck" disabled={waiting || Boolean(outcome) || state.drawn} onClick={() => { const next = rules.drawCard(state); move(next, next.turn === "maya" ? "That one doesn’t fit, so it’s my turn." : ""); }}>Draw<small>{state.deck.length} left</small></button>
        <div role="img" aria-label={`On the pile: ${cardName(top)}`}><CardFace key={top} card={top}/></div>
        <p className={state.suit % 2 ? "red" : ""}><b aria-hidden="true">{SUIT_SIGNS[state.suit]}</b>{rules.SUITS[state.suit]}</p>
      </div>
      {eight !== null && <div className="maya-suit-pick" role="group" aria-label="Choose the next suit"><span>Next suit</span>{rules.SUITS.map((suit, index) => <button key={suit} className={index % 2 ? "red" : ""} aria-label={suit} onClick={() => move(rules.layCard(state, eight, index), "")}>{SUIT_SIGNS[index]}</button>)}</div>}
      <div className="maya-hand" role="group" aria-label="Your cards">{state.hands.user.map((card) => <button key={card} className={open.includes(card) ? "target" : ""} aria-disabled={!open.includes(card)} aria-pressed={rules.isEight(card) ? eight === card : undefined} aria-label={`${cardName(card)}${open.includes(card) ? ", can play" : ""}`} onClick={() => lay(card)}><CardFace card={card}/></button>)}</div>
      {state.drawn && !waiting && !outcome && <button className="maya-discuss-button" onClick={() => move(rules.keepCard(state), "You kept it. My turn.")}>Keep it and pass</button>}
    </div>
    <Note thinking={waiting}>{outcome ? outcome === "draw" ? "Nobody can play, and the hands are equal. A draw." : outcome === "user" ? "You won." : "I won." : waiting ? said || "My turn…" : `${said ? `${said} ` : ""}${eight !== null ? "Pick a suit." : open.length ? "Your turn." : "Nothing fits. Draw a card."}`}</Note></>;
}

export function Pig(props: TableGameProps) {
  const name = useMayaName();
  const fresh = (): rules.PigState => ({ ...rules.createPig(), turn: props.starts() });
  const [state, setState] = useKept(props.kept, "pig", fresh);
  const [said, setSaid] = useKept(props.kept, "pigSaid", () => "");
  const outcome = rules.pigOutcome(state);
  const waiting = !outcome && state.turn === "maya";
  const roll = () => { const value = 1 + Math.floor(Math.random() * 6); setState(rules.rollPig(state, value)); setSaid(value !== 1 ? "" : state.turn === "user" ? "A one. You lose this turn’s points." : "A one. I lose this turn’s points."); };
  const bank = () => { const next = rules.bankPig(state); setState(next); setSaid(state.turn === "user" ? "" : `I keep ${state.pot}.`); settle(rules.pigOutcome(next), props, `${next.points.user} points to ${next.points.maya}.`, `${next.points.maya} points to ${next.points.user}.`); };
  useMayaTurn(waiting, state, props.pause(1000), () => { if (rules.mayaPigBanks(state, props.level)) bank(); else roll(); });
  const reset = () => { props.onFresh(); setState(fresh()); setSaid(""); };
  props.again.current = reset;
  return <><Heading title="Pig" onReset={reset}>Roll as often as you dare, then keep the points. A one loses them. First to {rules.PIG_GOAL} wins.</Heading>{props.levelPicker}
    <div className="maya-pig">{(["user", "maya"] as const).map((side) => { const pot = state.turn === side && !outcome ? state.pot : 0; return <div key={side} className={state.turn === side && !outcome ? "active" : ""}><p><strong>{side === "user" ? "You" : name}</strong><span>{state.points[side]}{pot > 0 && ` + ${pot}`}</span></p><div className="maya-pig-bar" aria-hidden="true"><i className={side} style={{ width: `${Math.min(100, state.points[side] / rules.PIG_GOAL * 100)}%` }}/><i className={`${side} pot`} style={{ width: `${Math.min(100 - Math.min(100, state.points[side] / rules.PIG_GOAL * 100), pot / rules.PIG_GOAL * 100)}%` }}/></div></div>; })}</div>
    <div className="maya-stage-actions"><Dice value={state.last?.value ?? null} turn={state.rolls} owner={state.last?.side ?? "user"}/><button disabled={waiting || Boolean(outcome)} onClick={roll}>Roll</button><button className="quiet" disabled={waiting || Boolean(outcome) || !state.pot} onClick={bank}>Keep {state.turn === "user" && state.pot ? state.pot : "points"}</button></div>
    <Note thinking={waiting}>{outcome ? outcome === "user" ? "You won." : "I won." : waiting ? `${said ? `${said} ` : ""}My turn…` : `${said ? `${said} ` : ""}${state.pot ? `${state.pot} points so far. Roll or keep?` : "Your roll."}`}</Note></>;
}

const ARROWS: Record<string, rules.Heading> = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };

export function SlidingTiles(props: TableGameProps) {
  const [state, setState] = useKept(props.kept, "slide", () => rules.createSlide("Normal"));
  const side = rules.TILE_SIZES[state.size];
  const solved = rules.slideSolved(state);
  const gap = state.tiles.indexOf(0);
  const start = (size: rules.TileSize) => { props.onFresh(); setState(rules.createSlide(size)); };
  props.again.current = () => start(state.size);
  const press = (index: number) => { if (solved) return; const next = rules.slideTile(state, index); if (next === state) return; setState(next); if (rules.slideSolved(next)) props.onWin(userWin(`Solved in ${next.moves} moves.`, props.callMe)); };
  const beside = (index: number) => Math.abs(Math.floor(index / side) - Math.floor(gap / side)) + Math.abs(index % side - gap % side) === 1;
  const onKey = (event: KeyboardEvent) => {
    const heading = ARROWS[event.key];
    if (!heading || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    // The tile moves the way the arrow points, so it comes from the other side of the gap.
    const from = gap + { up: side, down: -side, left: 1, right: -1 }[heading];
    if (from >= 0 && from < side * side && beside(from)) press(from);
  };
  return <><Heading title="Sliding tiles" onReset={() => start(state.size)} action="Shuffle">Put the numbers in order, with the gap at the end.</Heading>
    <Picker label="Size" options={keysOf(rules.TILE_SIZES)} value={state.size} onPick={start}/>
    <div className="maya-board maya-slide-board" role="group" aria-label="Sliding tiles. The arrow keys slide a tile into the gap." style={{ "--side": side } as CSSProperties} onKeyDown={onKey}>{state.tiles.map((tile, index) => ({ tile, index })).filter(({ tile }) => tile).sort((a, b) => a.tile - b.tile).map(({ tile, index }) => <button key={tile} className={index === tile - 1 ? "home" : ""} tabIndex={beside(index) ? 0 : -1} style={{ left: `${index % side * 100 / side}%`, top: `${Math.floor(index / side) * 100 / side}%` }} aria-label={`${tile}, row ${Math.floor(index / side) + 1}, column ${index % side + 1}`} onClick={() => press(index)}><span>{tile}</span></button>)}</div>
    <Note>{solved ? `Solved in ${state.moves} moves.` : state.moves ? `Moves: ${state.moves}` : "Tap a tile in line with the gap to slide it."}</Note></>;
}

export function LightsOut(props: TableGameProps) {
  const [level, setLevel] = useKept<rules.LightLevel>(props.kept, "lightsLevel", () => "Easy");
  const [state, setState] = useKept(props.kept, "lights", () => rules.createLights("Easy"));
  const solved = rules.lightsOut(state);
  const start = (next: rules.LightLevel) => { props.onFresh(); setLevel(next); setState(rules.createLights(next)); };
  props.again.current = () => start(level);
  const press = (cell: number) => { if (solved) return; const next = rules.pressLight(state, cell); setState(next); if (rules.lightsOut(next)) props.onWin(userWin(`All dark in ${next.presses} presses.`, props.callMe)); };
  return <><Heading title="Lights out" onReset={() => start(level)} action="New">Switch every light off. Each press also switches the lights beside it.</Heading>
    <Picker label="Difficulty" options={keysOf(rules.LIGHT_LEVELS)} value={level} onPick={start}/>
    <BoardGrid columns={rules.LIGHT_SIDE} start={12} label="Lights. Use the arrow keys to move between them." className="maya-board maya-lights">{state.lit.map((on, cell) => <button key={cell} className={on ? "on" : ""} aria-disabled={solved} aria-label={`Row ${Math.floor(cell / rules.LIGHT_SIDE) + 1}, column ${cell % rules.LIGHT_SIDE + 1}, ${on ? "on" : "off"}`} onClick={() => press(cell)}/>)}</BoardGrid>
    <Note>{solved ? `All dark in ${state.presses} presses.` : `Presses: ${state.presses}. It can be done in ${state.least}.`}</Note></>;
}

const PADS: Array<[name: string, shape: ReactNode]> = [
  ["circle", <circle cx="20" cy="20" r="11"/>], ["square", <rect x="10" y="10" width="20" height="20" rx="2"/>],
  ["triangle", <path d="M20 8 32 30H8Z"/>], ["star", <path d="m20 6 4.2 9.2 10 1.1-7.5 6.8 2.1 9.9L20 28l-8.800 5 2.100-9.900-7.500-6.800 10-1.100Z"/>],
];
const PATTERN_GOAL = 10;

export function RepeatPattern(props: TableGameProps) {
  const name = useMayaName();
  const [state, setState] = useKept(props.kept, "pattern", rules.createPattern);
  const [lit, setLit] = useState<number | null>(null);
  const [best, report] = useBest("maya-pattern-best");
  const done = rules.patternDone(state);
  const won = done && state.steps.length === PATTERN_GOAL;
  const start = () => { props.onFresh(); setLit(null); setState(rules.growPattern(rules.createPattern())); };
  props.again.current = start;
  useEffect(() => {
    if (!state.showing) return;
    const beat = Math.max(320, 700 - state.steps.length * 35);
    const timers = state.steps.flatMap((pad, step) => [setTimeout(() => setLit(pad), 500 + step * beat), setTimeout(() => setLit(null), 500 + step * beat + beat * .65)]);
    timers.push(setTimeout(() => setState({ ...state, showing: false }), 500 + state.steps.length * beat));
    return () => { timers.forEach(clearTimeout); setLit(null); };
  }, [state.showing, state.steps]);
  useMayaTurn(done && !won, state, 800, () => setState(rules.growPattern(state)));
  const flash = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(flash.current), []);
  const press = (pad: number) => {
    const next = rules.pressPad(state, pad);
    if (next === state) return;
    setState(next); setLit(pad); clearTimeout(flash.current); flash.current = setTimeout(() => setLit(null), 180);
    if (!rules.patternDone(next)) return;
    report(next.steps.length);
    if (next.steps.length === PATTERN_GOAL) props.onWin(userWin(`You repeated all ${PATTERN_GOAL} steps.`, props.callMe));
  };
  const ready = !state.showing && !state.over && state.steps.length > 0 && !done;
  return <><Heading title="Repeat the pattern" onReset={state.steps.length ? start : undefined} action="Start again">Watch {name}, then press the same shapes in the same order. Reach {PATTERN_GOAL} steps to win.</Heading>
    <div className="maya-2048-score"><span>Steps <strong>{state.steps.length}</strong></span><span>Best <strong>{best}</strong></span></div>
    <div className={`maya-board maya-pads ${state.showing ? "is-thinking" : ""}`} role="group" aria-label="Shapes">{PADS.map(([label, shape], pad) => <button key={label} className={lit === pad ? "lit" : ""} data-pad={pad} aria-disabled={!ready} aria-label={label} onClick={() => press(pad)}><svg viewBox="0 0 40 40" aria-hidden="true">{shape}</svg></button>)}</div>
    {(!state.steps.length || state.over) && <div className="maya-stage-actions"><button onClick={start}><Play size={15}/> {state.over ? "Try again" : "Start"}</button></div>}
    <p className="sr-only" role="status">{state.showing ? state.steps.map((pad) => PADS[pad][0]).join(", ") : ""}</p>
    <Note>{won ? `All ${PATTERN_GOAL} steps right.` : state.over ? `That was wrong. It was the ${PADS[state.steps[state.at]][0]}.` : state.showing ? "Watch…" : done ? "Right. One more step." : state.steps.length ? `Your turn. ${state.steps.length - state.at} to go.` : "Press Start when you’re ready."}</Note></>;
}

const SNAKE_SPEEDS = { Slow: 260, Normal: 170, Fast: 105 } as const;

export function Snake(props: TableGameProps) {
  const [state, setState] = useKept(props.kept, "snake", () => rules.createSnake());
  const [speed, setSpeed] = useKept<keyof typeof SNAKE_SPEEDS>(props.kept, "snakeSpeed", () => "Normal");
  const [running, setRunning] = useState(false);
  const [best, report] = useBest("maya-snake-best");
  // Two quick turns should both count, so they wait in line for the next steps.
  const turns = useRef<rules.Heading[]>([]);
  const swipe = useRef<[number, number] | null>(null);
  const score = rules.snakeScore(state);
  const reset = () => { props.onFresh(); turns.current = []; setState(rules.createSnake()); setRunning(false); };
  props.again.current = reset;
  useEffect(() => {
    if (!running) return;
    const timer = setTimeout(() => { const next = rules.stepSnake(state, turns.current.shift()); setState(next); if (next.over) { setRunning(false); report(rules.snakeScore(next)); } }, SNAKE_SPEEDS[speed]);
    return () => clearTimeout(timer);
  }, [running, state, speed]);
  const turn = (heading: rules.Heading) => { if (state.over) return; if (turns.current.length < 2) turns.current.push(heading); setRunning(true); };
  const latest = useRef({ turn, toggle: () => {} });
  latest.current = { turn, toggle: () => { if (!state.over) setRunning(!running); } };
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || (event.target as HTMLElement)?.closest?.("input, textarea")) return;
      if (ARROWS[event.key]) { event.preventDefault(); latest.current.turn(ARROWS[event.key]); }
      else if (event.key === " " && !(event.target as HTMLElement)?.closest?.("button")) { event.preventDefault(); latest.current.toggle(); }
    };
    const onAway = () => setRunning(false);
    window.addEventListener("keydown", onKey); window.addEventListener("blur", onAway);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("blur", onAway); };
  }, []);
  const endSwipe = (event: PointerEvent) => { if (!swipe.current) return; const heading = swipeDirection(event.clientX - swipe.current[0], event.clientY - swipe.current[1]); swipe.current = null; if (heading) turn(heading); };
  const at = (cell: number) => ({ left: `${cell % rules.SNAKE_SIDE * 100 / rules.SNAKE_SIDE}%`, top: `${Math.floor(cell / rules.SNAKE_SIDE) * 100 / rules.SNAKE_SIDE}%` });
  return <><Heading title="Snake" onReset={reset}>Eat the mangoes. Don’t hit the walls or yourself. Swipe, or use the arrows.</Heading>
    <Picker label="Speed" options={keysOf(SNAKE_SPEEDS)} value={speed} onPick={setSpeed}/>
    <div className="maya-2048-score"><span>Score <strong>{score}</strong></span><span>Best <strong>{Math.max(best, score)}</strong></span></div>
    <div className="maya-board maya-snake" role="img" aria-label={`Snake board. Score ${score}.`} onPointerDown={(event) => { swipe.current = [event.clientX, event.clientY]; event.currentTarget.setPointerCapture(event.pointerId); }} onPointerUp={endSwipe} onPointerCancel={() => { swipe.current = null; }}>{state.food >= 0 && <b style={at(state.food)}/>}{state.body.map((cell, index) => <i key={index} className={index ? "" : `head ${state.heading}`} style={at(cell)}/>)}</div>
    <div className="maya-2048-controls">{(["up", "left", "down", "right"] as const).map((heading) => <button key={heading} onClick={() => turn(heading)} aria-label={`Turn ${heading}`}>{{ up: "↑", left: "←", down: "↓", right: "→" }[heading]}</button>)}</div>
    <div className="maya-stage-actions"><button onClick={() => state.over ? reset() : setRunning(!running)}>{state.over ? "New game" : running ? "Pause" : score || state.heading !== "right" ? "Go on" : "Start"}</button></div>
    <Note>{state.over ? `${score} mango${score === 1 ? "" : "es"}. ${score && score >= best ? "That’s your best so far." : `Your best is ${best}.`}` : running ? "Go!" : "Press Start, or any arrow."}</Note></>;
}
