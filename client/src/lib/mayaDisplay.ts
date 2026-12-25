import { DEFAULT_SETTINGS, type MayaSettings } from "@shared/mayaSettings";

type Look = MayaSettings["look"];
type Rgb = [number, number, number];
const KEY = "maya-look";

const toRgb = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as Rgb;
const toHex = (rgb: Rgb) => `#${rgb.map((part) => Math.round(part).toString(16).padStart(2, "0")).join("")}`;
const mix = (from: Rgb, to: Rgb, amount: number) => from.map((part, index) => part + (to[index] - part) * amount) as Rgb;

function luminance(rgb: Rgb) {
  const [r, g, b] = rgb.map((part) => { const value = part / 255; return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4; });
  return .2126 * r + .7152 * g + .0722 * b;
}
export function contrast(a: string, b: string) {
  const [light, dark] = [luminance(toRgb(a)), luminance(toRgb(b))].sort((x, y) => y - x);
  return (light + .05) / (dark + .05);
}
/** Moves a colour towards black or white in small steps until text in it, or on it, can be read. */
function readable(hex: string, against: string, towards: Rgb) {
  let shade = hex;
  for (let amount = 0; amount <= 1 && contrast(shade, against) < 4.5; amount += .04) shade = toHex(mix(toRgb(hex), towards, amount));
  return shade;
}

/** Black or white, whichever reads better. One of them always reaches 4.5 to 1. */
export const textOn = (hex: string) => contrast(hex, "#ffffff") >= 4.5 ? "#ffffff" : contrast(hex, "#1e1b1c") >= 4.5 ? "#1e1b1c" : "#000000";

/** Any colour someone picks stays readable in light and dark mode. */
export function accentShades(hex: string) {
  const [black, white]: [Rgb, Rgb] = [[0, 0, 0], [255, 255, 255]];
  return {
    light: { accent: readable(hex, "#ffffff", black), tint: toHex(mix(toRgb(hex), white, .9)) },
    dark: { accent: readable(hex, "#292627", white), fill: readable(hex, "#ffffff", black), tint: toHex(mix(toRgb(hex), [24, 22, 23], .74)) },
  };
}

export function applyLook(look: Look) {
  const root = document.documentElement;
  Object.assign(root.dataset, { textSize: look.textSize, density: look.density, bubbles: look.bubbles, background: look.background, motion: look.motion, font: look.font, width: look.width, photo: look.photo, avatar: look.avatar, board: look.board, pieces: look.pieces, dark: look.dark, lines: look.lines, arrive: look.arrive, menuSide: look.menuSide });
  for (const [mark, hex] of [["userBubble", look.userBubble], ["mayaBubble", look.mayaBubble]] as const) {
    if (!hex) { delete root.dataset[mark]; continue; }
    root.dataset[mark] = "";
    const name = mark === "userBubble" ? "--user-bubble" : "--maya-bubble";
    root.style.setProperty(name, hex); root.style.setProperty(`${name}-ink`, textOn(hex));
  }
  if (look.wallpaper) { root.dataset.wallpaper = ""; root.style.setProperty("--wallpaper", `url("${look.wallpaper}")`); } else delete root.dataset.wallpaper;
  if (look.accent) {
    const { light, dark } = accentShades(look.accent);
    root.dataset.ownAccent = "";
    for (const [name, value] of Object.entries({ "--own-accent": light.accent, "--own-tint": light.tint, "--own-accent-dark": dark.accent, "--own-fill-dark": dark.fill, "--own-tint-dark": dark.tint })) root.style.setProperty(name, value);
  } else delete root.dataset.ownAccent;
  // Remembered here as well, so the next visit starts in the right look before the server answers.
  try { localStorage.setItem(KEY, JSON.stringify(look)); } catch { /* not saved */ }
}

/** Ready-made looks. They leave the wallpaper, text size and appearance alone. */
export type LookPreset = { label: string; look: Partial<Look> };
const preset = (label: string, changes: Partial<Look>): LookPreset => ({ label, look: { accent: null, font: "figtree", userBubble: null, mayaBubble: null, avatar: "round", board: "rose", pieces: "gold", dark: "soft", density: "cosy", bubbles: "round", background: "plain", ...changes } });
export const LOOK_PRESETS = [
  preset("Original", {}),
  preset("Café", { accent: "#8a5a44", font: "serif", bubbles: "soft", background: "tint", board: "wood" }),
  preset("Velvet", { accent: "#6d2e5b", bubbles: "soft", background: "tint", avatar: "soft" }),
  preset("Paper", { accent: "#4a4043", font: "serif", bubbles: "square", avatar: "square", board: "stone" }),
  preset("Typewriter", { accent: "#8c2f39", font: "mono", bubbles: "square", background: "dots", avatar: "square", density: "compact", board: "wood" }),
  preset("Marble", { accent: "#5c5255", bubbles: "soft", background: "tint", avatar: "soft", board: "stone", pieces: "ivory" }),
  preset("Midnight", { accent: "#c98a2b", dark: "black", bubbles: "soft", board: "wood", pieces: "coral" }),
  preset("Peach", { accent: "#b4503c", userBubble: "#ffd2bd", bubbles: "round", background: "dots" }),
];
export const matchesLook = (look: Look, changes: Partial<Look>) => Object.entries(changes).every(([key, value]) => look[key as keyof Look] === value);

export function startLook() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Look> | null;
    if (saved) applyLook({ ...DEFAULT_SETTINGS.look, ...saved });
  } catch { /* first visit, or storage is blocked */ }
}

export function forgetLook() { try { localStorage.removeItem(KEY); } catch { /* nothing saved */ } }
