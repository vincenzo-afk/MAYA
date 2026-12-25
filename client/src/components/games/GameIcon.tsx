import type { ReactNode } from "react";

const dot = (x: number, y: number, r = 1.6) => <circle key={`${x}-${y}`} cx={x} cy={y} r={r} className="solid"/>;
/** Each game shows a piece of itself, drawn on a 24 by 24 grid. */
const ICONS = {
  chess: <><path d="M8 20h8M9 20c.5-3 1.8-4.5 1.8-8h2.4c0 3.5 1.3 5 1.8 8M9.5 12h5"/><circle cx="12" cy="7.5" r="3"/></>,
  checkers: <><ellipse cx="12" cy="15.5" rx="7.5" ry="3.5"/><path d="M4.5 15.5v-5M19.5 15.5v-5"/><ellipse cx="12" cy="10" rx="7.5" ry="3.5"/></>,
  ludo: <><path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6Z"/><path className="solid" d="m9.5 9.5 2.5 2 2.5-2v5l-2.5-2-2.5 2Z"/></>,
  snakesLadders: <><path d="M4 21 8 4M10 21l4-17M5.5 15.5h5.7M6.8 10h5.7"/><path d="M20 5c-3 0-3 4-1 5s2 4-.5 5-1.5 5 .5 5"/></>,
  connectFour: <><rect x="3" y="4" width="18" height="16" rx="2.5"/>{dot(8, 9)}{dot(12, 12)}{dot(16, 15)}<circle cx="16" cy="9" r="1.3"/><circle cx="8" cy="15" r="1.3"/></>,
  reversi: <><circle cx="9" cy="12" r="5.5"/><path className="solid" d="M14.5 6.5a5.5 5.5 0 1 1-2.2 10.5 7 7 0 0 0 0-10 5.5 5.5 0 0 1 2.2-.5Z"/></>,
  battleship: <><path d="M3 15h18l-2.5 5h-13ZM7 15v-4h8v4M11 11V6M11 7l5 1.5L11 10"/></>,
  dots: <><path d="M5 5h14M5 5v14M5 12h7V5"/>{[5, 12, 19].flatMap((y) => [5, 12, 19].map((x) => dot(x, y)))}</>,
  memory: <><rect x="3.5" y="6" width="9.5" height="13" rx="1.8" transform="rotate(-8 8 12)"/><path d="M14.5 5.5 19 6.2a1.6 1.6 0 0 1 1.3 1.9l-1.7 9.5a1.6 1.6 0 0 1-1.9 1.3l-2.2-.4"/>{dot(8.3, 12.5, 2)}</>,
  ticTacToe: <><path d="m4 4 6 6M10 4l-6 6M20 14l-6 6M14 14l6 6"/><circle cx="17" cy="7" r="3"/><circle cx="7" cy="17" r="3"/></>,
  fiveInARow: <><path d="M4 8h16M4 16h16M8 4v16M16 4v16"/>{dot(8, 16, 2.6)}{dot(12, 12, 2.6)}{dot(16, 8, 2.6)}</>,
  mancala: <><rect x="2.5" y="6.5" width="19" height="11" rx="5.5"/>{dot(9, 10)}{dot(15, 10)}{dot(9, 14)}{dot(15, 14)}{dot(12, 10)}{dot(12, 14)}<path d="M5.5 10.500v3M18.500 10.500v3"/></>,
  eights: <><rect x="4" y="3.5" width="12" height="17" rx="2" /><path d="M18.500 6.500a2 2 0 0 1 1.500 2v10a2 2 0 0 1-2 2"/><circle cx="10" cy="9.800" r="2"/><circle cx="10" cy="14.200" r="2.400"/></>,
  pig: <><rect x="4" y="4" width="16" height="16" rx="3.500"/>{dot(8.5, 8.5)}{dot(15.5, 15.5)}{dot(12, 12)}</>,
  snake: <><path d="M4 18h9a3 3 0 0 0 0-6h-3a3 3 0 0 1 0-6h7"/>{dot(18.500, 6, 2)}{dot(18.500, 17, 1.800)}</>,
  slide: <><rect x="3.500" y="3.500" width="17" height="17" rx="2.500"/><path d="M12 3.500v17M3.500 12h17M15 16.200h3M16.800 14.700l1.500 1.500-1.500 1.500"/></>,
  lights: <><path d="M9 17.500h6M10 20.500h4M9 17.500c0-2-3-3.500-3-7a6 6 0 0 1 12 0c0 3.500-3 5-3 7"/></>,
  pattern: <><circle cx="7.500" cy="7.500" r="3.500"/><rect x="13" y="4" width="7" height="7" rx="1"/><path d="m7.500 13 4 7h-8Z"/><path className="solid" d="m16.500 13 1.200 2.500 2.800.3-2.100 1.900.6 2.800-2.500-1.400-2.500 1.400.6-2.800-2.100-1.900 2.800-.3Z"/></>,
  hands: <><path d="M8.5 13 5.5 5.5c-.7-1.8 1.6-2.5 2.3-.8L11 11.5 12.5 4.5c.4-1.8 2.8-1.3 2.5.5L14 12c.8-1 2.6-.7 2.8.7 1-.6 2.2 0 2.2 1.2V16c0 3-2.5 5-5.5 5S8 19.5 7.3 16.5C6.8 14.5 7.5 13.5 9.5 13.5h2.5"/></>,
  sudoku: <><rect x="3.5" y="3.5" width="17" height="17" rx="2"/><path d="M9.2 3.5v17M14.8 3.5v17M3.5 9.2h17M3.5 14.8h17"/>{dot(6.3, 6.3, 1.2)}{dot(12, 12, 1.2)}{dot(17.7, 17.7, 1.2)}</>,
  game2048: <><rect x="3.5" y="3.5" width="7.5" height="7.5" rx="1.5"/><rect x="13" y="3.5" width="7.5" height="7.5" rx="1.5" className="solid"/><rect x="3.5" y="13" width="7.5" height="7.5" rx="1.5"/><path d="M14 17h5.5M17 14.5l2.5 2.5-2.5 2.5"/></>,
  mines: <><circle cx="11.5" cy="13.5" r="5.5" className="solid"/><path d="M11.5 8V5M11.5 22v-3M3 13.5h3M17 13.5h3M5.5 7.5l2 2M17.5 19.5l-2-2M5.5 19.5l2-2M15.5 9.5 19 6"/></>,
  word: <><path d="M3 19h4.5M9.8 19h4.4M16.5 19H21M3.3 15l2-7 2 7M4 12.8h2.7M17 8h2.3a1.7 1.7 0 0 1 0 3.4H17ZM17 11.4h2.6a1.8 1.8 0 0 1 0 3.6H17Z"/></>,
  brainteaser: <><path d="M8 8.5a4 4 0 1 1 5.8 3.5c-1.3.7-1.8 1.5-1.8 3"/>{dot(12, 19)}</>,
  math: <><path d="M4 7.5h6M7 4.5v6M14 7.5h6M4.8 14.8l4.4 4.4M9.2 14.8l-4.4 4.4M14 15.5h6M14 18.5h6"/></>,
  calendar: <><rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 9.5h17M8 3v4M16 3v4"/>{dot(8, 13)}{dot(12, 13)}{dot(16, 17)}</>,
  voice: <><path d="M4 9c2.5-3 5-3.5 8-1.5C15 5.5 17.5 6 20 9c-1.5 5-4.5 8-8 8s-6.5-3-8-8Z"/><path d="M4 9c5 2 11 2 16 0M12 12v5"/></>,
  wouldYouRather: <><path d="M12 21v-7M12 14 5 7M12 14l7-7M5 11V7h4M15 7h4v4"/></>,
  youtube: <><rect x="3" y="5" width="18" height="12" rx="2"/><path className="solid" d="m10 8.5 5 2.5-5 2.5Z"/><path d="M8 20.5h8"/></>,
} satisfies Record<string, ReactNode>;

export type GameIconName = keyof typeof ICONS;
export const GameIcon = ({ name }: { name: GameIconName }) => <svg className="maya-game-icon" viewBox="0 0 24 24" aria-hidden="true">{ICONS[name]}</svg>;
