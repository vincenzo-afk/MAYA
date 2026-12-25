import { z } from "zod";
import { AI_PROVIDERS, BUILT_IN_AI, DEFAULT_SETTINGS, FREQUENCIES, mergeSettings, type AiConnection, type MayaSettings } from "../shared/mayaSettings";

/** Names go into Maya's instructions and the page title, so they stay to one short line of ordinary characters. */
const personName = z.string().trim().max(24).regex(new RegExp("^[\\p{L}\\p{M}\\p{N} .'’-]*$", "u"), "Use letters, numbers and spaces only.");

const groups = {
  companion: z.object({
    name: personName.min(1),
    callMe: personName,
    aboutMe: z.string().trim().max(800),
    style: z.string().trim().max(800),
    length: z.enum(["short", "balanced", "detailed"]),
    language: z.enum(["auto", "english", "hinglish", "hindi"]),
    emoji: z.enum(["none", "some", "lots"]),
    pictures: z.enum(FREQUENCIES),
    reactions: z.enum(FREQUENCIES),
  }).partial(),
  look: z.object({
    accent: z.string().regex(/^#[0-9a-f]{6}$/i).nullable(),
    textSize: z.enum(["small", "normal", "large", "largest"]),
    density: z.enum(["cosy", "compact"]),
    bubbles: z.enum(["round", "soft", "square"]),
    background: z.enum(["plain", "tint", "dots"]),
    motion: z.enum(["auto", "less"]),
  }).partial(),
  chat: z.object({ enterSends: z.boolean(), showTimes: z.boolean() }).partial(),
  voice: z.object({
    uri: z.string().max(300).nullable(),
    speed: z.number().min(0.6).max(1.6),
    pitch: z.number().min(0.6).max(1.6),
    readAloud: z.boolean(),
    listenIn: z.enum(["en-IN", "hi-IN", "en-US", "en-GB"]),
  }).partial(),
  games: z.object({ level: z.enum(["relaxed", "even", "sharp"]), celebrate: z.boolean() }).partial(),
  learn: z.boolean(),
};
export const settingsPatch = z.object(groups).partial();

/** Saved settings may come from an older version, so anything unreadable falls back to its default. */
export function readSettings(saved: unknown): MayaSettings {
  let settings = DEFAULT_SETTINGS;
  for (const [group, value] of Object.entries(saved && typeof saved === "object" ? saved : {})) {
    const entries = value && typeof value === "object" ? Object.entries(value).map(([key, item]) => ({ [group]: { [key]: item } })) : [{ [group]: value }];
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
  baseUrl: z.string().trim().max(300),
  model: z.string().trim().max(160),
  seesImages: z.boolean(),
  temperature: z.number().min(0).max(2).nullable(),
  fallback: z.boolean(),
  /** Left out to keep the saved key, null to remove it. */
  key: z.string().trim().min(1).max(500).nullable().optional(),
});
export type ConnectionInput = z.infer<typeof connectionInput>;

export function readConnection(saved: unknown, hasKey: boolean): AiConnection {
  const parsed = connectionInput.omit({ key: true }).safeParse(saved);
  return parsed.success ? { ...parsed.data, hasKey } : BUILT_IN_AI;
}
