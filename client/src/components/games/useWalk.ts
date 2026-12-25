import { useEffect, useRef, useState } from "react";

const STEP_MS = 140;

/** Moves a displayed position towards its target one square at a time. */
export function useWalk(target: number, route: (from: number, to: number) => number[]) {
  const [shown, setShown] = useState(target);
  const shownRef = useRef(target);
  useEffect(() => {
    const show = (position: number) => { shownRef.current = position; setShown(position); };
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { show(target); return; }
    const steps = route(shownRef.current, target);
    if (!steps.length) return;
    show(steps.shift()!);
    const timer = setInterval(() => { if (steps.length) show(steps.shift()!); else clearInterval(timer); }, STEP_MS);
    return () => clearInterval(timer);
  }, [target]);
  return shown;
}
