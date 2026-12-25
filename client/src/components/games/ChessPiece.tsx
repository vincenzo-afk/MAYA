import type { PieceSymbol } from "chess.js";

const BASE = <path d="M11.5 39.5v-3c0-1.7 1.3-3 3-3h16c1.7 0 3 1.3 3 3v3Z"/>;
const SHAPES: Record<PieceSymbol, React.ReactNode> = {
  p: <><path d="M18 21.5h9c0 5 2 8.5 4 12H14c2-3.5 4-7 4-12Z"/><circle cx="22.5" cy="15.5" r="6"/></>,
  r: <path d="M12.5 9h5v3.2h2.7V9h4.6v3.2h2.7V9h5v7.5L29.5 19v11l2 3.5h-18l2-3.5V19l-3-2.5Z"/>,
  n: <><path d="M13.5 33.5c-.2-7.5 6.5-9 7-14.5-2.5 2.3-4.8 2.3-6.5 4.2l-2.8.8-2.2-3 3.2-6.5c1.5-3 3.8-5 6.8-5.8L20 5.5l3.7 2.8c7.3 1.5 10.3 7.5 10.3 15.2 0 4-.8 7-1.8 10Z"/><circle className="line" cx="17.6" cy="14.3" r="1"/></>,
  b: <><path d="M22.5 10c5.5 4 8.5 8 8.5 12.7 0 3-1.4 5.2-3.5 6.8l1.5 4H16l1.5-4c-2.1-1.6-3.5-3.8-3.5-6.8C14 18 17 14 22.5 10Z"/><circle cx="22.5" cy="7.5" r="2.5"/><path className="line" d="M22.5 17v7M19 20.5h7"/></>,
  q: <><path d="m8.5 14.5 6 7.5 2-11.5 6 10 6-10 2 11.5 6-7.5-4 15.5 1 3.5h-22l1-3.5Z"/><circle cx="8.5" cy="13" r="2"/><circle cx="16.5" cy="9" r="2"/><circle cx="28.5" cy="9" r="2"/><circle cx="36.5" cy="13" r="2"/></>,
  k: <><path d="M22.5 21c2-5 5.5-6.5 9-5.5 5 1.5 5.5 7 2 11.5l-3 3.5v3h-16v-3l-3-3.5c-3.5-4.5-3-10 2-11.5 3.5-1 7 .5 9 5.5Z"/><path d="M21 4.5h3V7h2.5v3H24v7.5h-3V10h-2.5V7H21Z"/></>,
};

/** Drawn here so the pieces look the same on every phone and computer. */
export function ChessPiece({ type, color }: { type: PieceSymbol; color: "w" | "b" }) {
  return <svg className={`maya-piece ${color === "w" ? "white" : "black"}`} viewBox="0 0 45 45" aria-hidden="true">{SHAPES[type]}{BASE}</svg>;
}
