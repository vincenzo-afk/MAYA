import crypto from "node:crypto";
import { BUILT_IN_AI, normalizeBaseUrl, withoutThinking, type AiConnection } from "../shared/mayaSettings";
import { ENV } from "./_core/env";
import { AiConnectionError, invokeLLM, listTargetModels, type LlmTarget } from "./_core/llm";
import { getSettingsRow, saveSettingsRow } from "./db";
import { readConnection, type ConnectionInput } from "./mayaSettings";

const vaultKey = () => Buffer.from(crypto.hkdfSync("sha256", ENV.cookieSecret, "", "maya-ai-key", 32));

/** The user id is part of the seal, so a stored key is useless in anyone else's row. */
export function sealKey(key: string, userId: number) {
  if (!ENV.cookieSecret) throw new Error("JWT_SECRET must be set before an API key can be saved.");
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", vaultKey(), iv);
  cipher.setAAD(Buffer.from(String(userId)));
  const sealed = Buffer.concat([cipher.update(key, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), sealed]).toString("base64");
}

/** Returns undefined when the key cannot be opened, for example after JWT_SECRET changed. */
export function openKey(sealed: string | null | undefined, userId: number) {
  if (!sealed) return undefined;
  try {
    const raw = Buffer.from(sealed, "base64");
    const decipher = crypto.createDecipheriv("aes-256-gcm", vaultKey(), raw.subarray(0, 12));
    decipher.setAAD(Buffer.from(String(userId)));
    decipher.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
  } catch { return undefined; }
}

const originOf = (address: string) => { try { return new URL(address).origin; } catch { return ""; } };

function toTarget(connection: Omit<AiConnection, "hasKey">, key: string | undefined): LlmTarget {
  const baseUrl = normalizeBaseUrl(connection.baseUrl);
  if (!baseUrl) throw new AiConnectionError("Enter the full address of your AI service, starting with https://.");
  return { baseUrl, key, model: connection.model, temperature: connection.temperature };
}

export async function getConnection(userId: number): Promise<{ connection: AiConnection; key?: string }> {
  const row = await getSettingsRow(userId);
  if (!row) return { connection: BUILT_IN_AI };
  const key = openKey(row.aiKey, userId);
  return { connection: readConnection(row.ai, Boolean(key)), key };
}

/** The user's own model when they connected one that this server calls. Undefined means Maya's built-in AI. */
export async function getTarget(userId: number) {
  const { connection, key } = await getConnection(userId);
  return { connection, target: connection.mode === "server" ? toTarget(connection, key) : undefined };
}

/** A saved key only ever goes back to the service it was entered for. */
function keyFor(input: ConnectionInput, saved: { connection: AiConnection; key?: string }) {
  if (input.key !== undefined) return input.key ?? undefined;
  return originOf(input.baseUrl) === originOf(saved.connection.baseUrl) ? saved.key : undefined;
}

export async function saveConnection(userId: number, input: ConnectionInput): Promise<AiConnection> {
  const saved = await getConnection(userId);
  const { key: _key, ...connection } = input;
  if (connection.mode !== "built-in") {
    const baseUrl = normalizeBaseUrl(connection.baseUrl);
    if (!baseUrl) throw new AiConnectionError("Enter the full address of your AI service, starting with http:// or https://.");
    if (!connection.model) throw new AiConnectionError("Choose or type a model name.");
    connection.baseUrl = baseUrl;
  }
  // Switching back to the built-in AI keeps the details, so the user can return to their own model later.
  const key = connection.mode === "device" ? undefined : keyFor(input, saved);
  await saveSettingsRow(userId, { ai: connection, aiKey: key ? sealKey(key, userId) : null });
  return { ...connection, hasKey: Boolean(key) };
}

export async function listModels(userId: number, input: ConnectionInput) {
  return listTargetModels(toTarget(input, keyFor(input, await getConnection(userId))));
}

export async function testConnection(userId: number, input: ConnectionInput) {
  if (!input.model) throw new AiConnectionError("Choose or type a model name.");
  const started = Date.now();
  const target = toTarget(input, keyFor(input, await getConnection(userId)));
  const response = await invokeLLM({ target, messages: [{ role: "user", content: "Say hello in five words or fewer." }], maxTokens: 1024 });
  const content = response.choices?.[0]?.message?.content;
  const reply = typeof content === "string" ? withoutThinking(content) : "";
  if (!reply) throw new AiConnectionError("The model answered, but with no text. Try another model.");
  return { reply: reply.slice(0, 200), milliseconds: Date.now() - started };
}
