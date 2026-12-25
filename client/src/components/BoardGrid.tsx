import { useEffect, useRef, type HTMLAttributes } from "react";
import { nextBoardIndex } from "@/lib/mayaBoardNavigation";

/** A game board with one Tab stop: arrow keys move between the squares. */
export function BoardGrid({ columns, label, start = 0, children, ...rest }: { columns: number; label: string; start?: number } & HTMLAttributes<HTMLDivElement>) {
  const ref = useRef<HTMLDivElement>(null);
  const current = useRef(start);
  const cells = () => Array.from(ref.current?.querySelectorAll<HTMLElement>("button, input") ?? []);
  const sync = () => cells().forEach((cell, index) => { cell.tabIndex = index === current.current ? 0 : -1; });
  useEffect(sync);
  return <div {...rest} ref={ref} role="group" aria-label={label}
    onFocus={(event) => { const index = cells().indexOf(event.target as HTMLElement); if (index >= 0) { current.current = index; sync(); } }}
    onKeyDown={(event) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const all = cells();
      const index = all.indexOf(event.target as HTMLElement);
      const next = index < 0 ? null : nextBoardIndex(event.key, index, columns, all.length);
      if (next === null) return;
      event.preventDefault();
      all[next].focus();
    }}>{children}</div>;
}
