/** Everything a user can change about Maya, shared by the settings screen and the server. */
export const FREQUENCIES = ["never", "sometimes", "often"] as const;
export type Frequency = (typeof FREQUENCIES)[number];

export const MENU_ITEMS = ["memories", "knowledge", "mood", "checkIn", "connection", "games"] as const;
export type MenuItem = (typeof MENU_ITEMS)[number];

export type ReplyTone = "chime" | "drop" | "knock";
export type Volume = "quiet" | "normal" | "loud";

export type MayaSettings = {
  companion: {
    name: string;
    pronouns: "she" | "he" | "they";
    role: "friend" | "coach" | "listener" | "study" | "creative";
    humour: "low" | "normal" | "high";
    honesty: "gentle" | "normal" | "blunt";
    questions: "few" | "normal" | "many";
    avoid: string;
    callMe: string;
    aboutMe: string;
    style: string;
    /** How polite the wording is. */
    formality: "casual" | "normal" | "polite";
    /** Which Hindi word for "you" to use. */
    hindiYou: "auto" | "tu" | "tum" | "aap";
    interests: string;
    length: "short" | "balanced" | "detailed";
    language: "auto" | "english" | "hinglish" | "hindi";
    emoji: "none" | "some" | "lots";
    pictures: Frequency;
    reactions: Frequency;
  };
  look: {
    accent: string | null;
    font: "figtree" | "system" | "serif" | "clear" | "mono";
    userBubble: string | null;
    mayaBubble: string | null;
    wallpaper: string | null;
    /** How clearly the wallpaper shows. */
    photo: "faint" | "normal" | "clear";
    avatar: "round" | "soft" | "square";
    board: "rose" | "wood" | "stone";
    /** The discs in board games: the user's and Maya's. */
    pieces: "gold" | "coral" | "ivory";
    dark: "soft" | "black";
    lines: "tight" | "normal" | "airy";
    /** How a new message appears. */
    arrive: "rise" | "pop" | "still";
    menuSide: "left" | "right";
    width: "normal" | "wide";
    textSize: "small" | "normal" | "large" | "largest";
    density: "cosy" | "compact";
    bubbles: "round" | "soft" | "square";
    background: "plain" | "tint" | "dots";
    motion: "auto" | "less";
  };
  chat: { enterSends: boolean; showTimes: boolean; clock: "auto" | "12" | "24"; showListen: boolean; sound: boolean; tone: ReplyTone; volume: Volume; replies: "live" | "whole"; starters: string[]; greeting: string; quickReplies: string[]; reactions: string[]; hiddenMenu: MenuItem[]; showPreview: boolean; hideAway: boolean; recall: "short" | "normal" | "long" };
  voice: { uri: string | null; speed: number; pitch: number; readAloud: boolean; handsFree: boolean; listenIn: "en-IN" | "hi-IN" | "en-US" | "en-GB" };
  games: { level: "relaxed" | "even" | "sharp"; pace: "quick" | "normal" | "slow"; celebrate: boolean; sound: boolean; first: "you" | "maya" | "turns"; showMoves: boolean; hidden: string[] };
  learn: boolean;
  /** Saved personalities. The name tells them apart. */
  characters: Character[];
};

/** What belongs to a personality. The rest of "companion" is about the user and stays when the personality changes. */
export const CHARACTER_FIELDS = ["name", "pronouns", "role", "humour", "honesty", "questions", "formality", "style", "length", "language", "emoji", "pictures", "reactions"] as const;
export type Character = Pick<MayaSettings["companion"], (typeof CHARACTER_FIELDS)[number]>;
export const MAX_CHARACTERS = 8;
export const toCharacter = (companion: MayaSettings["companion"]) => Object.fromEntries(CHARACTER_FIELDS.map((field) => [field, companion[field]])) as Character;
export const isCharacterInUse = (character: Character, companion: MayaSettings["companion"]) => CHARACTER_FIELDS.every((field) => character[field] === companion[field]);

export const DEFAULT_SETTINGS: MayaSettings = {
  companion: { name: "Maya", pronouns: "she", role: "friend", humour: "normal", honesty: "normal", questions: "normal", avoid: "", callMe: "", aboutMe: "", style: "", formality: "normal", hindiYou: "auto", interests: "", length: "balanced", language: "auto", emoji: "some", pictures: "sometimes", reactions: "sometimes" },
  look: { accent: null, font: "figtree", userBubble: null, mayaBubble: null, wallpaper: null, photo: "normal", avatar: "round", board: "rose", pieces: "gold", dark: "soft", lines: "normal", arrive: "rise", menuSide: "left", width: "normal", textSize: "normal", density: "cosy", bubbles: "round", background: "plain", motion: "auto" },
  chat: { enterSends: true, showTimes: true, clock: "auto", showListen: true, sound: false, tone: "chime", volume: "normal", replies: "live", starters: [], greeting: "", quickReplies: [], reactions: [], hiddenMenu: [], showPreview: true, hideAway: false, recall: "normal" },
  voice: { uri: null, speed: 1, pitch: 1, readAloud: false, handsFree: false, listenIn: "en-IN" },
  games: { level: "even", pace: "normal", celebrate: true, sound: false, first: "you", showMoves: true, hidden: [] },
  learn: true,
  characters: [],
};

/** Shown in an empty chat until the user writes their own. */
export const DEFAULT_STARTERS = ["I had a long day", "Tell me a joke", "Help me plan my evening", "Let’s play something"];

/** The database keeps a reaction in a short column, so long joined emojis do not fit. */
const REACTION = new RegExp("^(?:\\p{Extended_Pictographic}|\\p{Regional_Indicator}{2})", "u");
const PLAIN_TEXT = new RegExp("[\\p{L}\\p{N}\\s]", "u");
export const isReaction = (value: string) => value.length <= 8 && REACTION.test(value) && !PLAIN_TEXT.test(value);
/** Picks the emojis out of whatever was typed, without repeats. */
export function parseReactions(text: string): string[] {
  const parts = Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text), ({ segment }) => segment);
  return Array.from(new Set(parts.filter(isReaction))).slice(0, 10);
}

/** One entry per line, tidied and cut to size. */
export const parseLines = (text: string, longest: number, most: number) => Array.from(new Set(text.split("\n").map((line) => line.trim().slice(0, longest).trim()).filter(Boolean))).slice(0, most);

type SettingsPatch = { [K in keyof MayaSettings]?: MayaSettings[K] extends unknown[] ? MayaSettings[K] : MayaSettings[K] extends object ? Partial<MayaSettings[K]> : MayaSettings[K] };
export type { SettingsPatch };

export function mergeSettings(current: MayaSettings, patch: SettingsPatch): MayaSettings {
  const next = { ...current } as Record<string, unknown>;
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    next[key] = typeof value === "object" && value !== null && !Array.isArray(value) ? { ...(next[key] as object), ...value } : value;
  }
  return next as MayaSettings;
}

export type AiMode = "built-in" | "server" | "device";

/** The connection as the browser may see it: whether a key is saved, never the key. */
export type AiConnection = {
  mode: AiMode;
  provider: string;
  baseUrl: string;
  model: string;
  seesImages: boolean;
  temperature: number | null;
  fallback: boolean;
  /** True when baseUrl is the full address to post to, not the base that "/chat/completions" is added to. */
  exact: boolean;
  /** The header that carries the key. Empty means "Authorization: Bearer". */
  keyHeader: string;
  /** Extra request fields, as the JSON text the user typed. */
  extraBody: string;
  maxTokens: number | null;
  stream: boolean;
  hasKey: boolean;
  /** Names only: header values may be secrets, so they stay on the server like the key. */
  headerNames: string[];
};

export const BUILT_IN_AI: AiConnection = { mode: "built-in", provider: "maya", baseUrl: "", model: "", seesImages: false, temperature: null, fallback: false, exact: false, keyHeader: "", extraBody: "", maxTokens: null, stream: true, hasKey: false, headerNames: [] };

/** All of these speak the same chat-completions format. "local" ones usually run on the user's own computer. */
export const AI_PROVIDERS = [
  { id: "openai", label: "OpenAI", baseUrl: "https://api.openai.com/v1", local: false },
  { id: "anthropic", label: "Anthropic", baseUrl: "https://api.anthropic.com/v1", local: false },
  { id: "gemini", label: "Google Gemini", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", local: false },
  { id: "openrouter", label: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", local: false },
  { id: "groq", label: "Groq, own key", baseUrl: "https://api.groq.com/openai/v1", local: false },
  { id: "ollama", label: "Ollama", baseUrl: "http://localhost:11434/v1", local: true },
  { id: "lmstudio", label: "LM Studio", baseUrl: "http://localhost:1234/v1", local: true },
  { id: "custom", label: "Custom endpoint", baseUrl: "", local: false },
] as const;

/** Accepts what people paste, including a full ".../chat/completions" address, and returns the base address. */
export function normalizeBaseUrl(value: string): string | null {
  let url: URL;
  try { url = new URL(value.trim()); } catch { return null; }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) return null;
  const path = url.pathname.replace(/\/+$/, "").replace(/\/(chat\/completions|models)$/, "");
  return `${url.origin}${path || "/v1"}`;
}

/** The full address of a custom endpoint, kept as typed. A bare host or a base ending in a version gets the usual path added. */
export function normalizeEndpoint(value: string): string | null {
  let url: URL;
  try { url = new URL(value.trim()); } catch { return null; }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.hash) return null;
  const path = url.pathname.replace(/\/+$/, "");
  url.pathname = !path ? "/v1/chat/completions" : /\/v\d+[a-z]*\d*$/i.test(path) ? `${path}/chat/completions` : path;
  return url.href;
}

/** Addresses are shown again in Settings, so a secret must not hide in one. */
export function hasSecretInAddress(value: string) {
  try { return Array.from(new URL(value.trim()).searchParams.keys()).some((name) => /key|token|secret|password|signature|^sig$/i.test(name)); } catch { return false; }
}

type Address = Pick<AiConnection, "baseUrl" | "exact">;
export const chatAddress = ({ baseUrl, exact }: Address) => exact ? baseUrl : `${baseUrl}/chat/completions`;
/** Null when the address gives no hint where its list of models could be. */
export function modelsAddress({ baseUrl, exact }: Address) {
  if (!exact) return `${baseUrl}/models`;
  const url = new URL(baseUrl);
  if (!url.pathname.endsWith("/chat/completions")) return null;
  url.pathname = url.pathname.replace(/\/chat\/completions$/, "/models");
  return url.href;
}

/** Fields Maya fills in herself. Replacing them would break the conversation. */
const OWN_FIELDS = ["messages", "model", "stream"];
export function parseExtraBody(text: string): Record<string, unknown> {
  if (!text.trim()) return {};
  let body: unknown;
  try { body = JSON.parse(text); } catch { throw new Error("The extra fields are not valid JSON. Example: {\"top_p\": 0.9}"); }
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("The extra fields must be a JSON object. Example: {\"top_p\": 0.9}");
  const own = OWN_FIELDS.find((field) => field in body);
  if (own) throw new Error(`“${own}” is filled in for you, so leave it out of the extra fields.`);
  return body as Record<string, unknown>;
}

const HEADER_NAME = /^[A-Za-z0-9!#$%&'*+.^_`|~-]{1,80}$/;
const MANAGED_HEADERS = /^(?:host|connection|content-(?:length|type|encoding)|transfer-encoding|upgrade|keep-alive|te|trailer|expect|proxy-.*)$/i;
export const isAllowedHeader = (name: string) => HEADER_NAME.test(name) && !MANAGED_HEADERS.test(name);

/** Reads "Name: value" lines. */
export function parseHeaders(text: string): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const entry of text.split(/\r?\n/).filter((line) => line.trim())) {
    const at = entry.indexOf(":");
    const [name, value] = [entry.slice(0, at).trim(), entry.slice(at + 1).trim()];
    if (at < 1 || !value) throw new Error("Write each header on its own line, like “X-Team: maya”.");
    if (!isAllowedHeader(name)) throw new Error(`The header “${name.slice(0, 40)}” cannot be set here.`);
    if (!/^[\x20-\x7e]+$/.test(value)) throw new Error(`The value of “${name.slice(0, 40)}” has characters that a header cannot carry.`);
    headers[name.toLowerCase()] = value;
  }
  if (Object.keys(headers).length > 12) throw new Error("Use at most 12 extra headers.");
  return headers;
}

/** Finds the reply in the shapes that common services answer with. */
export function answerText(body: unknown): string {
  const read = (value: unknown): string => typeof value === "string" ? value
    : Array.isArray(value) ? value.map((part) => read((part as { text?: unknown } | null)?.text)).join("") : "";
  const answer = (body ?? {}) as Record<string, any>;
  return [answer.choices?.[0]?.message?.content, answer.choices?.[0]?.text, answer.message?.content, answer.content, answer.output_text, answer.response, answer.reply, answer.text].map(read).find(Boolean) ?? "";
}

/** Local reasoning models often write their thoughts between these tags before answering. */
const THINK = /<think(?:ing)?>[\s\S]*?(?:<\/think(?:ing)?>|$)/gi;
export const withoutThinking = (text: string) => text.replace(THINK, "").trim();

/** Passes streamed text on without the thinking part, whose tags can arrive split across pieces. */
export function createThinkFilter(onText: (text: string) => void) {
  let held = "";
  let thinking = false;
  let started = false;
  const release = (text: string) => {
    const clean = started ? text : text.trimStart();
    if (clean) { started = true; onText(clean); }
  };
  const mayStart = (tail: string) => ["<thinking>", "<think>", "</thinking>", "</think>"].some((tag) => tag.startsWith(tail.toLowerCase()));
  return {
    push(delta: string) {
      held += delta;
      for (;;) {
        const match = held.match(thinking ? /<\/think(?:ing)?>/i : /<think(?:ing)?>/i);
        if (!match) break;
        if (!thinking) release(held.slice(0, match.index));
        held = held.slice(match.index! + match[0].length);
        thinking = !thinking;
      }
      const open = held.lastIndexOf("<");
      const cut = open >= 0 && mayStart(held.slice(open)) ? open : held.length;
      if (!thinking) release(held.slice(0, cut));
      held = held.slice(cut);
    },
    end() { if (!thinking) release(held); held = ""; },
  };
}

/** Reads a reply whether the service streamed it or sent it in one piece. */
export async function readAnswer(response: Response, onText: (text: string) => void) {
  if (!response.body) throw new Error("The AI model sent no answer.");
  if (!/json/i.test(response.headers.get("content-type") ?? "") || /event-stream|ndjson/i.test(response.headers.get("content-type") ?? "")) return readChatStream(response.body, onText);
  const text = answerText(await response.json().catch(() => null));
  if (text) onText(text);
}

/** Reads a chat-completions event stream and hands over each piece of text. Works in the browser and on the server. */
export async function readChatStream(body: ReadableStream<Uint8Array>, onText: (text: string) => void) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const consume = (line: string) => {
    if (!line.startsWith("data:")) return false;
    const data = line.slice(5).trim();
    if (data === "[DONE]") return true;
    let parsed: { error?: { message?: string } | string; choices?: Array<{ delta?: { content?: string } }> };
    // Keep-alive lines are not JSON and carry nothing.
    try { parsed = JSON.parse(data); } catch { return false; }
    if (parsed.error) throw new Error(typeof parsed.error === "string" ? parsed.error : parsed.error.message || "The AI model stopped with an error.");
    const text = parsed.choices?.[0]?.delta?.content;
    if (text) onText(text);
    return false;
  };
  for (;;) {
    const { value, done } = await reader.read();
    buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = done ? "" : lines.pop() ?? "";
    for (const line of lines) if (consume(line)) { await reader.cancel().catch(() => undefined); return; }
    if (done) return;
  }
}
