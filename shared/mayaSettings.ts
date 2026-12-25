/** Everything a user can change about Maya, shared by the settings screen and the server. */
export const FREQUENCIES = ["never", "sometimes", "often"] as const;
export type Frequency = (typeof FREQUENCIES)[number];

export type MayaSettings = {
  companion: {
    name: string;
    callMe: string;
    aboutMe: string;
    style: string;
    length: "short" | "balanced" | "detailed";
    language: "auto" | "english" | "hinglish" | "hindi";
    emoji: "none" | "some" | "lots";
    pictures: Frequency;
    reactions: Frequency;
  };
  look: {
    accent: string | null;
    textSize: "small" | "normal" | "large" | "largest";
    density: "cosy" | "compact";
    bubbles: "round" | "soft" | "square";
    background: "plain" | "tint" | "dots";
    motion: "auto" | "less";
  };
  chat: { enterSends: boolean; showTimes: boolean };
  voice: { uri: string | null; speed: number; pitch: number; readAloud: boolean; listenIn: "en-IN" | "hi-IN" | "en-US" | "en-GB" };
  games: { level: "relaxed" | "even" | "sharp"; celebrate: boolean };
  learn: boolean;
};

export const DEFAULT_SETTINGS: MayaSettings = {
  companion: { name: "Maya", callMe: "", aboutMe: "", style: "", length: "balanced", language: "auto", emoji: "some", pictures: "sometimes", reactions: "sometimes" },
  look: { accent: null, textSize: "normal", density: "cosy", bubbles: "round", background: "plain", motion: "auto" },
  chat: { enterSends: true, showTimes: true },
  voice: { uri: null, speed: 1, pitch: 1, readAloud: false, listenIn: "en-IN" },
  games: { level: "even", celebrate: true },
  learn: true,
};

type SettingsPatch = { [K in keyof MayaSettings]?: MayaSettings[K] extends object ? Partial<MayaSettings[K]> : MayaSettings[K] };
export type { SettingsPatch };

export function mergeSettings(current: MayaSettings, patch: SettingsPatch): MayaSettings {
  const next = { ...current } as Record<string, unknown>;
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    next[key] = typeof value === "object" && value !== null ? { ...(next[key] as object), ...value } : value;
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
  hasKey: boolean;
};

export const BUILT_IN_AI: AiConnection = { mode: "built-in", provider: "maya", baseUrl: "", model: "", seesImages: false, temperature: null, fallback: false, hasKey: false };

/** All of these speak the same chat-completions format. "local" ones usually run on the user's own computer. */
export const AI_PROVIDERS = [
  { id: "openai", label: "OpenAI", baseUrl: "https://api.openai.com/v1", local: false },
  { id: "anthropic", label: "Anthropic", baseUrl: "https://api.anthropic.com/v1", local: false },
  { id: "gemini", label: "Google Gemini", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", local: false },
  { id: "openrouter", label: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", local: false },
  { id: "groq", label: "Groq, own key", baseUrl: "https://api.groq.com/openai/v1", local: false },
  { id: "ollama", label: "Ollama", baseUrl: "http://localhost:11434/v1", local: true },
  { id: "lmstudio", label: "LM Studio", baseUrl: "http://localhost:1234/v1", local: true },
  { id: "custom", label: "Something else", baseUrl: "", local: false },
] as const;

/** Accepts what people paste, including a full ".../chat/completions" address, and returns the base address. */
export function normalizeBaseUrl(value: string): string | null {
  let url: URL;
  try { url = new URL(value.trim()); } catch { return null; }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) return null;
  const path = url.pathname.replace(/\/+$/, "").replace(/\/(chat\/completions|models)$/, "");
  return `${url.origin}${path || "/v1"}`;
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
