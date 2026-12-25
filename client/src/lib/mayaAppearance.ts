import { useSyncExternalStore } from "react";

export type Appearance = "system" | "light" | "dark" | "time";
const KEY = "maya-appearance";
const listeners = new Set<() => void>();

export function parseAppearance(value: string | null | undefined): Appearance {
  return value === "light" || value === "dark" || value === "time" ? value : "system";
}

/** "By time" is dark from 7 in the evening until 7 in the morning. */
const isNight = (hour: number) => hour >= 19 || hour < 7;

export function resolveAppearance(appearance: Appearance, systemIsDark: boolean, hour = new Date().getHours()): "light" | "dark" {
  if (appearance === "time") return isNight(hour) ? "dark" : "light";
  return appearance === "system" ? (systemIsDark ? "dark" : "light") : appearance;
}

// Storage can be blocked by the browser; the choice then lasts until the page is closed.
let current: Appearance = "system";
try { current = parseAppearance(window.localStorage.getItem(KEY)); } catch { /* keep system */ }

const systemDark = () => window.matchMedia("(prefers-color-scheme: dark)");
const resolved = () => resolveAppearance(current, systemDark().matches);

/** client/index.html makes the same choice before first paint; this keeps it current afterwards. */
function apply() {
  const mode = resolved();
  document.documentElement.dataset.mode = mode;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", mode === "dark" ? "#181617" : "#ffffff");
  listeners.forEach((listener) => listener());
}

export function setAppearance(next: Appearance) {
  current = next;
  try { window.localStorage.setItem(KEY, next); } catch { /* not saved */ }
  apply();
}

export function startAppearance() {
  systemDark().addEventListener("change", apply);
  setInterval(() => { if (current === "time" && document.documentElement.dataset.mode !== resolved()) apply(); }, 30_000);
  apply();
}

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export function useAppearance() {
  return { appearance: useSyncExternalStore(subscribe, () => current), mode: useSyncExternalStore(subscribe, resolved) };
}
