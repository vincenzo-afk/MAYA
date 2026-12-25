import crypto from "node:crypto";
import { BUILT_IN_AI, hasSecretInAddress, isAllowedHeader, normalizeBaseUrl, normalizeEndpoint, parseExtraBody, parseHeaders, withoutThinking, type AiConnection } from "../shared/mayaSettings";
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

type Secrets = { key?: string; headers: Record<string, string> };
const NO_SECRETS: Secrets = { headers: {} };

/** A lone key is stored as it is. With extra headers, both go into one sealed JSON object. */
const packSecrets = ({ key, headers }: Secrets) => Object.keys(headers).length ? JSON.stringify({ key, headers }) : key;
function unpackSecrets(text: string | undefined): Secrets {
  if (!text) return NO_SECRETS;
  if (text.startsWith("{")) try {
    const { key, headers } = JSON.parse(text) as Partial<Secrets>;
    if (headers && typeof headers === "object") return { key, headers };
  } catch { /* a key that happens to start with a brace */ }
  return { key: text, headers: {} };
}

const originOf = (address: string) => { try { return new URL(address).origin; } catch { return ""; } };

type Details = Omit<AiConnection, "hasKey" | "headerNames">;

/** Problems with what the user typed are theirs to read, so they keep their wording. */
function readable<T>(read: () => T): T {
  try { return read(); } catch (error) { throw new AiConnectionError(error instanceof Error ? error.message : "Check what you typed."); }
}

function checkAddress(connection: Details) {
  const baseUrl = connection.exact ? normalizeEndpoint(connection.baseUrl) : normalizeBaseUrl(connection.baseUrl);
  if (!baseUrl) throw new AiConnectionError("Enter the full address of your AI service, starting with http:// or https://.");
  if (hasSecretInAddress(baseUrl)) throw new AiConnectionError("Take the key out of the address and put it in the API key box, where it is stored encrypted.");
  return baseUrl;
}

function toTarget(connection: Details, { key, headers }: Secrets): LlmTarget {
  const { model, temperature, exact, keyHeader, stream } = connection;
  if (keyHeader && !isAllowedHeader(keyHeader)) throw new AiConnectionError("That header name for the key cannot be used.");
  return { baseUrl: checkAddress(connection), exact, key, keyHeader, headers, extraBody: readable(() => parseExtraBody(connection.extraBody)), model, temperature, stream };
}

export async function getConnection(userId: number): Promise<{ connection: AiConnection; secrets: Secrets }> {
  const row = await getSettingsRow(userId);
  if (!row) return { connection: BUILT_IN_AI, secrets: NO_SECRETS };
  const secrets = unpackSecrets(openKey(row.aiKey, userId));
  return { connection: readConnection(row.ai, secrets), secrets };
}

/** The user's own model when they connected one that this server calls. Undefined means Maya's built-in AI. */
export async function getTarget(userId: number) {
  const { connection, secrets } = await getConnection(userId);
  return { connection, target: connection.mode === "server" ? toTarget(connection, secrets) : undefined };
}

/** A saved key or header only ever goes back to the service it was entered for. */
function secretsFor(input: ConnectionInput, saved: { connection: AiConnection; secrets: Secrets }): Secrets {
  const kept = originOf(input.baseUrl) === originOf(saved.connection.baseUrl) ? saved.secrets : NO_SECRETS;
  return {
    key: input.key === undefined ? kept.key : input.key ?? undefined,
    headers: input.headers === undefined ? kept.headers : readable(() => parseHeaders(input.headers ?? "")),
  };
}

/** Some custom endpoints serve a single model and take no name. */
function needsModel({ model, exact }: Details) {
  if (!model && !exact) throw new AiConnectionError("Choose or type a model name.");
}

export async function saveConnection(userId: number, input: ConnectionInput): Promise<AiConnection> {
  const saved = await getConnection(userId);
  const { key: _key, headers: _headers, ...connection } = input;
  if (connection.mode !== "built-in") {
    needsModel(connection);
    connection.baseUrl = toTarget(connection, NO_SECRETS).baseUrl;
  }
  // Switching back to the built-in AI keeps the details, so the user can return to their own model later.
  const secrets = connection.mode === "device" ? NO_SECRETS : secretsFor(input, saved);
  const packed = packSecrets(secrets);
  await saveSettingsRow(userId, { ai: connection, aiKey: packed ? sealKey(packed, userId) : null });
  return { ...connection, hasKey: Boolean(secrets.key), headerNames: Object.keys(secrets.headers) };
}

export async function listModels(userId: number, input: ConnectionInput) {
  return listTargetModels(toTarget(input, secretsFor(input, await getConnection(userId))));
}

export async function testConnection(userId: number, input: ConnectionInput) {
  needsModel(input);
  const started = Date.now();
  const target = toTarget(input, secretsFor(input, await getConnection(userId)));
  const response = await invokeLLM({ target, messages: [{ role: "user", content: "Say hello in five words or fewer." }], maxTokens: input.maxTokens ?? 1024 });
  const content = response.choices?.[0]?.message?.content;
  const reply = typeof content === "string" ? withoutThinking(content) : "";
  if (!reply) throw new AiConnectionError("The model answered, but with no text. Try another model.");
  return { reply: reply.slice(0, 200), milliseconds: Date.now() - started };
}
