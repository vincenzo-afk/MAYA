import { z } from "zod";
import { AI_PROVIDERS, BUILT_IN_AI, CHARACTER_FIELDS, DEFAULT_SETTINGS, FREQUENCIES, isReaction, MAX_CHARACTERS, MENU_ITEMS, mergeSettings, type AiConnection, type MayaSettings } from "../shared/mayaSettings";

/** Names go into Maya's instructions and the page title, so they stay to one short line of ordinary characters. */
const personName = z.string().trim().max(24).regex(new RegExp("^[\\p{L}\\p{M}\\p{N} .'’-]*$", "u"), "Use letters, numbers and spaces only.");

const colour = z.string().regex(/^#[0-9a-f]{6}$/i).nullable();

const shortLines = z.array(z.string().trim().min(1).max(80)).max(6);

const companion = z.object({
  name: personName.min(1),
  pronouns: z.enum(["she", "he", "they"]),
  role: z.enum(["friend", "coach", "listener", "study", "creative"]),
  humour: z.enum(["low", "normal", "high"]),
  honesty: z.enum(["gentle", "normal", "blunt"]),
  questions: z.enum(["few", "normal", "many"]),
  avoid: z.string().trim().max(300),
  callMe: personName,
  aboutMe: z.string().trim().max(800),
  style: z.string().trim().max(800),
  formality: z.enum(["casual", "normal", "polite"]),
  hindiYou: z.enum(["auto", "tu", "tum", "aap"]),
  interests: z.string().trim().max(300),
  length: z.enum(["short", "balanced", "detailed"]),
  language: z.enum(["auto", "english", "hinglish", "hindi"]),
  emoji: z.enum(["none", "some", "lots"]),
  pictures: z.enum(FREQUENCIES),
  reactions: z.enum(FREQUENCIES),
});
const character = companion.pick(Object.fromEntries(CHARACTER_FIELDS.map((field) => [field, true])) as Record<(typeof CHARACTER_FIELDS)[number], true>)
  // Personalities saved before this choice existed.
  .extend({ formality: companion.shape.formality.default("normal") });

const groups = {
  companion: companion.partial(),
  look: z.object({
    accent: colour,
    font: z.enum(["figtree", "system", "serif", "clear", "mono"]),
    userBubble: colour,
    mayaBubble: colour,
    // Only pictures stored through setWallpaper. The media route also checks who owns them.
    wallpaper: z.string().regex(/^\/manus-storage\/maya\/\d+\/wallpaper\/[\w.-]+\.jpg$/).nullable(),
    photo: z.enum(["faint", "normal", "clear"]),
    avatar: z.enum(["round", "soft", "square"]),
    board: z.enum(["rose", "wood", "stone"]),
    pieces: z.enum(["gold", "coral", "ivory"]),
    dark: z.enum(["soft", "black"]),
    lines: z.enum(["tight", "normal", "airy"]),
    arrive: z.enum(["rise", "pop", "still"]),
    menuSide: z.enum(["left", "right"]),
    width: z.enum(["normal", "wide"]),
    textSize: z.enum(["small", "normal", "large", "largest"]),
    density: z.enum(["cosy", "compact"]),
    bubbles: z.enum(["round", "soft", "square"]),
    background: z.enum(["plain", "tint", "dots"]),
    motion: z.enum(["auto", "less"]),
  }).partial(),
  chat: z.object({
    enterSends: z.boolean(),
    showTimes: z.boolean(),
    clock: z.enum(["auto", "12", "24"]),
    showListen: z.boolean(),
    sound: z.boolean(),
    tone: z.enum(["chime", "drop", "knock"]),
    volume: z.enum(["quiet", "normal", "loud"]),
    replies: z.enum(["live", "whole"]),
    starters: shortLines,
    greeting: z.string().trim().max(120),
    quickReplies: shortLines,
    reactions: z.array(z.string().refine(isReaction, "Use emojis only.")).max(10),
    hiddenMenu: z.array(z.enum(MENU_ITEMS)).max(MENU_ITEMS.length),
    showPreview: z.boolean(),
    hideAway: z.boolean(),
    recall: z.enum(["short", "normal", "long"]),
  }).partial(),
  voice: z.object({
    uri: z.string().max(300).nullable(),
    speed: z.number().min(0.6).max(1.6),
    pitch: z.number().min(0.6).max(1.6),
    readAloud: z.boolean(),
    handsFree: z.boolean(),
    listenIn: z.enum(["en-IN", "hi-IN", "en-US", "en-GB"]),
  }).partial(),
  games: z.object({ level: z.enum(["relaxed", "even", "sharp"]), pace: z.enum(["quick", "normal", "slow"]), celebrate: z.boolean(), sound: z.boolean(), first: z.enum(["you", "maya", "turns"]), showMoves: z.boolean(), hidden: z.array(z.string().regex(/^\w{1,24}$/)).max(60) }).partial(),
  learn: z.boolean(),
  characters: z.array(character).max(MAX_CHARACTERS).refine((list) => new Set(list.map((entry) => entry.name)).size === list.length, "Each saved personality needs its own name."),
};
export const settingsPatch = z.object(groups).partial();

/** Saved settings may come from an older version, so anything unreadable falls back to its default. */
export function readSettings(saved: unknown): MayaSettings {
  let settings = DEFAULT_SETTINGS;
  for (const [group, value] of Object.entries(saved && typeof saved === "object" ? saved : {})) {
    const entries = value && typeof value === "object" && !Array.isArray(value) ? Object.entries(value).map(([key, item]) => ({ [group]: { [key]: item } })) : [{ [group]: value }];
    for (const entry of entries) {
      const parsed = settingsPatch.safeParse(entry);
      if (parsed.success) settings = mergeSettings(settings, parsed.data);
    }
  }
  return settings;
}

export const connectionInput = z.object({
  mode: z.enum(["built-in", "server", "device"]),
  provider: z.enum(["maya", ...AI_PROVIDERS.map((provider) => provider.id)] as [string, ...string[]]),
  baseUrl: z.string().trim().max(600),
  model: z.string().trim().max(160),
  seesImages: z.boolean(),
  temperature: z.number().min(0).max(2).nullable(),
  fallback: z.boolean(),
  // Connections saved before these existed get the plain behaviour.
  exact: z.boolean().default(false),
  keyHeader: z.string().trim().max(80).default(""),
  extraBody: z.string().trim().max(4000).default(""),
  maxTokens: z.number().int().min(16).max(200_000).nullable().default(null),
  stream: z.boolean().default(true),
  /** Left out to keep the saved key, null to remove it. */
  key: z.string().trim().min(1).max(4000).nullable().optional(),
  /** "Name: value" lines, with the same rule. */
  headers: z.string().trim().max(6000).nullable().optional(),
});
export type ConnectionInput = z.infer<typeof connectionInput>;

export function readConnection(saved: unknown, secrets: { key?: string; headers: Record<string, string> }): AiConnection {
  const parsed = connectionInput.omit({ key: true, headers: true }).safeParse(saved);
  return parsed.success ? { ...parsed.data, hasKey: Boolean(secrets.key), headerNames: Object.keys(secrets.headers) } : BUILT_IN_AI;
}
