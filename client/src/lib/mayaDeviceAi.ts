import { chatAddress, createThinkFilter, modelsAddress, normalizeBaseUrl, normalizeEndpoint, parseExtraBody, readAnswer, type AiConnection } from "@shared/mayaSettings";

export type ChatMessage = { role: string; content: unknown };

/** When Maya herself runs on this computer, her server can reach local models without any browser setup. */
export const siteIsLocal = () => ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname);

export function isPrivateAddress(address: string) {
  try {
    const host = new URL(address).hostname;
    return host === "localhost" || host === "[::1]" || host.endsWith(".local") || /^(?:127|10)\.|^192\.168\.|^172\.(?:1[6-9]|2\d|3[01])\./.test(host);
  } catch { return false; }
}

type Address = Pick<AiConnection, "baseUrl" | "exact">;

async function call({ baseUrl: typed, exact }: Address, find: (address: Address) => string | null, init?: RequestInit) {
  const baseUrl = exact ? normalizeEndpoint(typed) : normalizeBaseUrl(typed);
  if (!baseUrl) throw new Error("Enter the full address of your AI, starting with http://.");
  const address = find({ baseUrl, exact });
  if (!address) throw new Error("This endpoint cannot list its models. Type the model name, or leave it empty if it needs none.");
  let response: Response;
  try { response = await fetch(address, init); } catch {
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
  const response = await call(connection, chatAddress, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...(connection.model ? { model: connection.model } : {}), messages, ...(connection.stream ? { stream: true } : {}), max_tokens: connection.maxTokens ?? 4096, ...(connection.temperature === null ? {} : { temperature: connection.temperature }), ...parseExtraBody(connection.extraBody) }),
  });
  let reply = "";
  const spoken = createThinkFilter((text) => { reply += text; onText(text); });
  await readAnswer(response, (text) => spoken.push(text));
  spoken.end();
  if (!reply.trim()) throw new Error("The AI on this device answered with no text. Try another model.");
  return reply.trim();
}

export async function listDeviceModels(connection: Address) {
  const body = await (await call(connection, modelsAddress)).json().catch(() => null) as { data?: Array<{ id: string }> } | null;
  const models = (body?.data ?? []).map((model) => model.id).filter(Boolean).sort();
  if (!models.length) throw new Error("It is running, but has no models yet. Download one first.");
  return models;
}
