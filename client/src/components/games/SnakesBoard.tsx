import { snakesPoint, snakesWalk } from "@/lib/mayaBoardGeometry";
import { SNAKES_AND_LADDERS, type SnakesLaddersState } from "@/lib/mayaExpandedGameUtils";
import { memo } from "react";
import { useWalk } from "./useWalk";

const SNAKE_COLOURS = ["#7d2f56", "#dd5a35", "#a3527c", "#b4722a"];
const centre = (square: number) => { const [x, y] = snakesPoint(square); return [x * 10 + 5, y * 10 + 5]; };
const round = (value: number) => Math.round(value * 100) / 100;

function Ladder({ from, to }: { from: number; to: number }) {
  const [x1, y1] = centre(from);
  const [x2, y2] = centre(to);
  const length = Math.hypot(x2 - x1, y2 - y1);
  const [ux, uy] = [(x2 - x1) / length, (y2 - y1) / length];
  const [px, py] = [-uy * 1.7, ux * 1.7];
  const rungs = Math.max(2, Math.round(length / 3.6));
  const lines = [-1, 1].map((side) => `M${round(x1 + px * side)} ${round(y1 + py * side)}L${round(x2 + px * side)} ${round(y2 + py * side)}`);
  for (let rung = 1; rung < rungs; rung += 1) {
    const [x, y] = [x1 + (ux * length * rung) / rungs, y1 + (uy * length * rung) / rungs];
    lines.push(`M${round(x - px)} ${round(y - py)}L${round(x + px)} ${round(y + py)}`);
  }
  return <g fill="none" strokeLinecap="round"><path d={lines.join("")} stroke="#fdf9f5" strokeWidth="1.9"/><path d={lines.join("")} stroke="#b07a35" strokeWidth=".95"/></g>;
}

function Snake({ head, tail, colour }: { head: number; tail: number; colour: string }) {
  const [x1, y1] = centre(head);
  const [x2, y2] = centre(tail);
  const length = Math.hypot(x2 - x1, y2 - y1);
  const [ux, uy] = [(x2 - x1) / length, (y2 - y1) / length];
  const bends = Math.max(2, Math.round(length / 13));
  const sway = Math.min(3.4, length / 7);
  const at = (distance: number, side: number) => `${round(x1 + ux * distance - uy * side)} ${round(y1 + uy * distance + ux * side)}`;
  let body = `M${at(0, 0)}`;
  for (let bend = 0; bend < bends; bend += 1) body += `Q${at((length * (bend + .5)) / bends, (bend % 2 ? -1 : 1) * sway * 2)} ${at((length * (bend + 1)) / bends, 0)}`;
  const angle = (Math.atan2(uy, ux) * 180) / Math.PI - 90;
  return <g fill="none" strokeLinecap="round" strokeLinejoin="round">
    <path d={body} stroke="#fdf9f5" strokeWidth="3.2"/>
    <path d={body} stroke={colour} strokeWidth="2.2"/>
    <path d={body} stroke="#fdf9f5" strokeWidth=".55" strokeDasharray=".1 2.2" opacity=".75"/>
    <g transform={`translate(${x1} ${y1}) rotate(${round(angle)})`}>
      <path d="M0-2.2v-1.3m0 0-.6-.7m.6.7.6-.7" stroke="#b3261e" strokeWidth=".4"/>
      <ellipse rx="1.9" ry="2.3" fill={colour} stroke="#fdf9f5" strokeWidth=".5"/>
      <circle cx="-.75" cy="-.8" r=".5" fill="#fff"/><circle cx=".75" cy="-.8" r=".5" fill="#fff"/><circle cx="-.75" cy="-.9" r=".25" fill="#2b2324"/><circle cx=".75" cy="-.9" r=".25" fill="#2b2324"/>
    </g>
  </g>;
}

const BoardArt = memo(function BoardArt() {
  const jumps = Object.entries(SNAKES_AND_LADDERS).map(([from, to]) => [Number(from), to] as const);
  return <svg viewBox="0 0 100 100" aria-hidden="true">
    {Array.from({ length: 100 }, (_, index) => index + 1).map((square) => {
      const [x, y] = snakesPoint(square);
      return <g key={square}><rect x={x * 10} y={y * 10} width="10" height="10" fill={square === 100 ? "#f0c469" : (x + y) % 2 ? "#f3e3da" : "#fdf9f5"}/><text x={x * 10 + .9} y={y * 10 + 2.9} fontSize="2.3" fontWeight="600" fill="#6b5751">{square}</text></g>;
    })}
    {jumps.filter(([from, to]) => to > from).map(([from, to]) => <Ladder key={from} from={from} to={to}/>)}
    {jumps.filter(([from, to]) => to < from).map(([from, to], index) => <Snake key={from} head={from} tail={to} colour={SNAKE_COLOURS[index % SNAKE_COLOURS.length]}/>)}
  </svg>;
});

function Counter({ player, square, shared }: { player: "user" | "maya"; square: number; shared: boolean }) {
  const shown = useWalk(square, snakesWalk);
  const [x, y] = snakesPoint(shown);
  const side = player === "user" ? -1 : 1;
  return <span className={`snakes-token ${player}`} style={{ left: `${x * 10}%`, top: `${y * 10}%`, "--shift": `${shared || shown === 0 ? side * 22 : 0}%`, opacity: shown === 0 ? .55 : 1 } as React.CSSProperties} role="img" aria-label={`${player === "user" ? "You" : "Maya"}: ${square ? `square ${square}` : "not on the board yet"}`}><i/></span>;
}

export function SnakesBoard({ state }: { state: SnakesLaddersState }) {
  const shared = state.user === state.maya;
  return <div className="maya-board maya-snakes-board" role="group" aria-label="Snakes and ladders board"><BoardArt/><Counter player="maya" square={state.maya} shared={shared}/><Counter player="user" square={state.user} shared={shared}/></div>;
}
