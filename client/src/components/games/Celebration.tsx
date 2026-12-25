import type { CSSProperties } from "react";
import { MayaDialog } from "@/components/MayaDialog";
import { useMayaName } from "@/lib/mayaName";
import { gifPath, type MayaGif } from "@shared/mayaMedia";

export type Win = { winner: "user" | "maya"; title: string; text: string; gif: MayaGif["id"] };

const COLOURS = ["#b4235a", "#e2603a", "#e8a92f", "#7d2f56", "#f0b7a3"];

export function Confetti({ pieces = 36 }: { pieces?: number }) {
  return <div className="maya-confetti" aria-hidden="true">{Array.from({ length: pieces }, (_, index) => <i key={index} style={{ "--x": `${(index * 37) % 100}%`, "--drift": `${((index * 53) % 90) - 45}px`, "--spin": `${((index * 71) % 540) + 180}deg`, "--wait": `${(index * 29) % 600}ms`, background: COLOURS[index % COLOURS.length] } as CSSProperties}/>)}</div>;
}

/** Maya celebrates every finished game, whichever of you won it. */
export function Celebration({ win, onAgain, onClose }: { win: Win; onAgain: () => void; onClose: () => void }) {
  const name = useMayaName();
  return <MayaDialog title={win.title} closeLabel="Close celebration" className="maya-modal maya-win" onClose={onClose}>
    <Confetti/>
    <img src={gifPath(win.gif)} alt="" width="200" height="200"/>
    <p role="status">{win.text}</p>
    <small>{win.winner === "user" ? "Winner: you" : `Winner: ${name}`}</small>
    <div className="maya-win-actions"><button className="maya-primary-button" onClick={onAgain}>Play again</button><button className="maya-text-button" onClick={onClose}>Look at the board</button></div>
  </MayaDialog>;
}

const pick = <T,>(items: readonly T[]) => items[Math.floor(Math.random() * items.length)];

export function userWin(text: string, callMe = ""): Win {
  return { winner: "user", title: `Congratulations${callMe ? `, ${callMe}` : ""}! You won!`, text, gif: pick(["party", "confetti", "clap", "wow"]) };
}

export function mayaWin(text: string): Win {
  return { winner: "maya", title: "I won this one!", text: `${text} Congratulations to you too: ${pick(["that was a really good game.", "you made me work for it.", "you played it well."])}`, gif: pick(["dance", "cool", "laugh"]) };
}
