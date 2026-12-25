const PIPS: Record<number, number[]> = { 1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

/** `turn` changes with every roll, which replays the tumble even when the same number comes up twice. */
export function Dice({ value, turn, owner }: { value: number | null; turn: number; owner: "user" | "maya" }) {
  return <span key={turn} className={`maya-dice ${owner} ${value ? "rolled" : "waiting"}`} role="img" aria-label={value ? `${owner === "user" ? "You" : "Maya"} rolled ${value}` : "Dice not rolled yet"}>
    {Array.from({ length: 9 }, (_, index) => <i key={index} className={PIPS[value ?? 5].includes(index) ? "pip" : ""}/>)}
  </span>;
}
