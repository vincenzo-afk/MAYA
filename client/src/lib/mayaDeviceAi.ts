import { createThinkFilter, normalizeBaseUrl, readChatStream, type AiConnection } from "@shared/mayaSettings";

export type ChatMessage = { role: string; content: unknown };

/** When Maya herself runs on this computer, her server can reach local models without any browser setup. */
export const siteIsLocal = () => ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname);

export function isPrivateAddress(address: string) {
  try {
    const host = new URL(address).hostname;
    return host === "localhost" || host === "[::1]" || host.endsWith(".local") || /^(?:127|10)\.|^192\.168\.|^172\.(?:1[6-9]|2\d|3[01])\./.test(host);
  } catch { return false; }
}

async function call(connection: Pick<AiConnection, "baseUrl">, path: string, init?: RequestInit) {
  const baseUrl = normalizeBaseUrl(connection.baseUrl);
  if (!baseUrl) throw new Error("Enter the full address of your AI, starting with http://.");
  let response: Response;
  try { response = await fetch(`${baseUrl}${path}`, init); } catch {
    throw new Error("Your browser could not reach the AI on this device. Check that it is running and that it allows this site.");
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { error?: { message?: string } | string } | null;
    const detail = typeof body?.error === "string" ? body.error : body?.error?.message;
    throw new Error(`The AI on this device answered with an error (${response.status}).${detail ? ` It said: ${detail.slice(0, 160)}` : ""}`);
  }
  return response;
}

/** Calls a model on the user's own computer straight from this browser, so the conversation reaches it without our server in between. */
export async function askDeviceModel(connection: AiConnection, messages: ChatMessage[], onText: (text: string) => void = () => undefined) {
  const response = await call(connection, "/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ model: connection.model, messages, stream: true, max_tokens: 4096, ...(connection.temperature === null ? {} : { temperature: connection.temperature }) }),
  });
  if (!response.body) throw new Error("The AI on this device sent no answer.");
  let reply = "";
  const spoken = createThinkFilter((text) => { reply += text; onText(text); });
  await readChatStream(response.body, (text) => spoken.push(text));
  spoken.end();
  if (!reply.trim()) throw new Error("The AI on this device answered with no text. Try another model.");
  return reply.trim();
}

export async function listDeviceModels(connection: Pick<AiConnection, "baseUrl">) {
  const body = await (await call(connection, "/models")).json().catch(() => null) as { data?: Array<{ id: string }> } | null;
  const models = (body?.data ?? []).map((model) => model.id).filter(Boolean).sort();
  if (!models.length) throw new Error("It is running, but has no models yet. Download one first.");
  return models;
}
