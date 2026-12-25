import { LUDO_LAP, LUDO_LAP_OFFSET, ludoSquare, ludoWalk, type Point } from "@/lib/mayaBoardGeometry";
import { isLudoSafeSquare, LUDO_FINISH, type LudoState, type Player } from "@/lib/mayaExpandedGameUtils";
import { memo } from "react";
import { useWalk } from "./useWalk";

const YARD_COLOURS = [["#d9a441", 0, 0], ["#7d2f56", 9, 0], ["#8a7a74", 9, 9], ["#dd5a35", 0, 9]] as const;
const STAR = "M0-3.1.9-1.1 3.1-.9 1.5.6 2 2.8 0 1.6-2 2.8-1.5.6-3.1-.9-.9-1.1Z";
const homeColumn = (player: Player): Point[] => Array.from({ length: 5 }, (_, index) => ludoSquare(player, 51 + index, 0));
const lapSquare = (square: number) => LUDO_LAP[(square + LUDO_LAP_OFFSET) % 52];

export function ludoPositionLabel(position: number) {
  if (position < 0) return "in the yard";
  if (position === LUDO_FINISH) return "home";
  return position > 50 ? `home stretch, ${LUDO_FINISH - position} to go` : `${LUDO_FINISH - position} steps from home`;
}

const BoardArt = memo(function BoardArt() {
  return <svg viewBox="0 0 150 150" aria-hidden="true">
    <rect width="150" height="150" fill="#fdf9f5"/>
    {YARD_COLOURS.map(([colour, x, y]) => <g key={colour} transform={`translate(${x * 10} ${y * 10})`}>
      <rect width="60" height="60" fill={colour}/>
      <rect x="9" y="9" width="42" height="42" rx="7" fill="#fdf9f5"/>
      {[[20, 20], [40, 20], [20, 40], [40, 40]].map(([cx, cy]) => <circle key={`${cx}${cy}`} cx={cx} cy={cy} r="7" fill={colour} opacity=".2"/>)}
    </g>)}
    <g stroke="#cfc0b8" strokeWidth=".5">
      {LUDO_LAP.map(([x, y]) => <rect key={`${x}-${y}`} x={x * 10} y={y * 10} width="10" height="10" fill="#fdf9f5"/>)}
      {([["user", "#dd5a35"], ["maya", "#7d2f56"]] as const).flatMap(([player, colour]) => [...homeColumn(player), ludoSquare(player, 0, 0)].map(([x, y]) => <rect key={`${player}${x}-${y}`} x={x * 10} y={y * 10} width="10" height="10" fill={colour}/>))}
      {Array.from({ length: 5 }, (_, index) => index + 1).flatMap((step) => [<rect key={`w${step}`} x={step * 10} y="70" width="10" height="10" fill="#d9a441"/>, <rect key={`e${step}`} x={(14 - step) * 10} y="70" width="10" height="10" fill="#8a7a74"/>])}
      <rect x={lapSquare(13)[0] * 10} y={lapSquare(13)[1] * 10} width="10" height="10" fill="#d9a441"/>
      <rect x={lapSquare(39)[0] * 10} y={lapSquare(39)[1] * 10} width="10" height="10" fill="#8a7a74"/>
    </g>
    {Array.from({ length: 52 }, (_, square) => square).filter(isLudoSafeSquare).map((square) => {
      const [x, y] = lapSquare(square);
      const start = square % 13 === 0;
      return <path key={square} d={STAR} transform={`translate(${x * 10 + 5} ${y * 10 + 5})`} fill={start ? "#fdf9f5" : "none"} stroke={start ? "none" : "#8a7a74"} strokeWidth=".7" strokeLinejoin="round"/>;
    })}
    <g stroke="#fdf9f5" strokeWidth=".8" strokeLinejoin="round">
      <path d="M60 60h30L75 75Z" fill="#7d2f56"/><path d="M90 60v30L75 75Z" fill="#8a7a74"/><path d="M90 90H60l15-15Z" fill="#dd5a35"/><path d="M60 90V60l15 15Z" fill="#d9a441"/>
    </g>
  </svg>;
});

function Token({ player, position, index, stack, legal, onMove }: { player: Player; position: number; index: number; stack: [place: number, size: number]; legal: boolean; onMove?: () => void }) {
  const shown = useWalk(position, ludoWalk);
  const [x, y] = ludoSquare(player, shown, index);
  const [place, size] = stack;
  const shift = size > 1 && shown === position && position >= 0 ? (place - (size - 1) / 2) * 34 : 0;
  const style = { left: `${(x / 15) * 100}%`, top: `${(y / 15) * 100}%`, "--shift": `${shift}%`, zIndex: legal ? 3 : 1 } as React.CSSProperties;
  const className = `ludo-token ${player} ${legal ? "legal" : ""} ${size > 1 && position >= 0 ? "stacked" : ""}`;
  if (player === "maya") return <span className={className} style={style} role="img" aria-label={`Maya token ${index + 1}, ${ludoPositionLabel(position)}`}><i/></span>;
  return <button className={className} style={style} disabled={!legal} onClick={onMove} aria-label={`Your token ${index + 1}, ${ludoPositionLabel(position)}`}><i>{index + 1}</i></button>;
}

export function LudoBoard({ state, legal, onMove }: { state: LudoState; legal: number[]; onMove: (token: number) => void }) {
  const stackOf = (player: Player, index: number): [number, number] => {
    const here = (["user", "maya"] as const).flatMap((owner) => state[owner].map((position, token) => ({ owner, token, square: String(ludoSquare(owner, position, token)) })));
    const own = here.find((entry) => entry.owner === player && entry.token === index)!;
    const group = here.filter((entry) => entry.square === own.square);
    return [group.indexOf(own), group.length];
  };
  return <div className="maya-board maya-ludo-board" role="group" aria-label="Ludo board">
    <BoardArt/>
    {(["maya", "user"] as const).flatMap((player) => state[player].map((position, index) => <Token key={`${player}${index}`} player={player} position={position} index={index} stack={stackOf(player, index)} legal={player === "user" && legal.includes(index)} onMove={() => onMove(index)}/>))}
  </div>;
}
