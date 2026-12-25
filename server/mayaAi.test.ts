import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createThinkFilter, normalizeBaseUrl, readChatStream, withoutThinking } from "../shared/mayaSettings";
import { fetchPublicUrl, isPublicAddress } from "./_core/safeFetch";

vi.hoisted(() => { process.env.JWT_SECRET = "test-secret-test-secret-test-secret"; });
const store = vi.hoisted(() => ({ row: undefined as undefined | { settings: object; ai: object; aiKey: string | null } }));
vi.mock("./db", () => ({
  getSettingsRow: vi.fn(async () => store.row),
  saveSettingsRow: vi.fn(async (_userId: number, input: object) => { store.row = { settings: {}, ai: {}, aiKey: null, ...store.row, ...input } as typeof store.row; }),
}));
import { getConnection, getTarget, listModels, openKey, saveConnection, sealKey, testConnection } from "./mayaAi";

const base = { mode: "server" as const, provider: "custom", baseUrl: "https://ai.example.com/v1", model: "m1", seesImages: false, temperature: null, fallback: false };

describe("addresses a hosted server may call", () => {
  it.each(["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "::1", "::ffff:127.0.0.1", "fd00::1", "fe80::1", "2002:7f00:1::", "64:ff9b::7f00:1", "nonsense"])("refuses %s", (address) => expect(isPublicAddress(address)).toBe(false));
  it.each(["8.8.8.8", "1.1.1.1", "2606:4700::1111"])("allows %s", (address) => expect(isPublicAddress(address)).toBe(true));
  it.each(["http://example.com/v1", "https://127.0.0.1/v1", "https://[::1]/v1", "https://169.254.169.254/latest", "https://2130706433/", "https://localhost/v1"])("never opens %s", async (address) => {
    await expect(fetchPublicUrl(address, {}).catch((error) => { throw error.cause ?? error; })).rejects.toThrow("public internet");
  });
});

describe("saved API keys", () => {
  beforeEach(() => { store.row = undefined; });

  it("are encrypted, differ every time and open only for their owner", () => {
    const sealed = sealKey("sk-secret", 7);
    expect(sealed).not.toContain("sk-secret");
    expect(sealKey("sk-secret", 7)).not.toBe(sealed);
    expect(openKey(sealed, 7)).toBe("sk-secret");
    expect(openKey(sealed, 8)).toBeUndefined();
    expect(openKey("damaged", 7)).toBeUndefined();
  });

  it("are never returned, and are dropped when the address points somewhere else", async () => {
    const saved = await saveConnection(7, { ...base, key: "sk-secret" });
    expect(saved.hasKey).toBe(true);
    expect(JSON.stringify([saved, (await getConnection(7)).connection, store.row])).not.toContain("sk-secret");
    expect((await getTarget(7)).target?.key).toBe("sk-secret");
    expect((await saveConnection(7, { ...base, model: "m2" })).hasKey).toBe(true);
    expect((await saveConnection(7, { ...base, baseUrl: "https://evil.example.org/v1" })).hasKey).toBe(false);
  });

  it("does not use a saved service once the built-in AI is chosen", async () => {
    await saveConnection(7, { ...base, key: "sk-secret" });
    await saveConnection(7, { ...base, mode: "built-in" });
    expect((await getTarget(7)).target).toBeUndefined();
  });

  it("asks for a usable address and model", async () => {
    await expect(saveConnection(7, { ...base, baseUrl: "file:///etc/passwd" })).rejects.toThrow("full address");
    await expect(saveConnection(7, { ...base, model: "" })).rejects.toThrow("model name");
  });
});

describe("a model on this computer", () => {
  let server: http.Server;
  let address = "";
  const seen: Array<{ url?: string; auth?: string; body: Record<string, unknown> }> = [];
  let answer: { status: number; body: unknown; headers?: Record<string, string> };
  beforeAll(async () => {
    server = http.createServer(async (req, res) => {
      let body = ""; for await (const chunk of req) body += chunk;
      seen.push({ url: req.url, auth: req.headers.authorization, body: body ? JSON.parse(body) : {} });
      res.writeHead(answer.status, { "content-type": "application/json", ...answer.headers }).end(JSON.stringify(answer.body));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    address = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
  });
  afterAll(() => new Promise((resolve) => server.close(resolve)));
  beforeEach(() => { store.row = undefined; seen.length = 0; vi.stubEnv("MAYA_STORAGE", "local"); });
  afterEach(() => vi.unstubAllEnvs());

  it("is reached in local mode, with only widely supported fields", async () => {
    answer = { status: 200, body: { choices: [{ message: { content: "<think>hmm</think>Hello there!" } }] } };
    expect((await testConnection(7, { ...base, baseUrl: address, temperature: .5, key: "k" })).reply).toBe("Hello there!");
    expect(seen[0]).toMatchObject({ url: "/v1/chat/completions", auth: "Bearer k" });
    expect(Object.keys(seen[0].body).sort()).toEqual(["max_tokens", "messages", "model", "temperature"]);
  });

  it("is refused by a hosted server", async () => {
    vi.stubEnv("MAYA_STORAGE", "");
    await expect(testConnection(7, { ...base, baseUrl: address })).rejects.toThrow("On my own computer");
    expect(seen).toHaveLength(0);
  });

  it("lists models and explains failures in plain words", async () => {
    answer = { status: 200, body: { data: [{ id: "b" }, { id: "a" }] } };
    expect(await listModels(7, { ...base, baseUrl: address })).toEqual(["a", "b"]);
    answer = { status: 401, body: { error: { message: "bad key sk-123" } } };
    await expect(testConnection(7, { ...base, baseUrl: address })).rejects.toThrow(/^Your AI service refused the API key\.$/);
    answer = { status: 404, body: { error: "model not found" } };
    await expect(testConnection(7, { ...base, baseUrl: address })).rejects.toThrow("model not found");
    answer = { status: 302, body: {}, headers: { location: "http://127.0.0.1:1/" } };
    await expect(testConnection(7, { ...base, baseUrl: address })).rejects.toThrow("redirects");
    await expect(testConnection(7, { ...base, baseUrl: "http://127.0.0.1:1/v1" })).rejects.toThrow("could not be reached");
  });
});

describe("reading answers", () => {
  it("cleans pasted addresses", () => {
    expect(normalizeBaseUrl(" http://localhost:11434/ ")).toBe("http://localhost:11434/v1");
    expect(normalizeBaseUrl("https://openrouter.ai/api/v1/chat/completions")).toBe("https://openrouter.ai/api/v1");
    expect(normalizeBaseUrl("https://user:pass@example.com")).toBeNull();
    expect(normalizeBaseUrl("localhost:11434")).toBeNull();
  });

  it("hides thinking however the pieces are split", () => {
    const text = "<think>secret < plan</think>\n\nHi <3 there";
    for (let size = 1; size < 12; size += 1) {
      let shown = "";
      const filter = createThinkFilter((piece) => { shown += piece; });
      for (let at = 0; at < text.length; at += size) filter.push(text.slice(at, at + size));
      filter.end();
      expect(shown).toBe("Hi <3 there");
    }
    expect(withoutThinking("<think>never closed")).toBe("");
  });

  it("reads event streams and reports an error sent inside one", async () => {
    const stream = (text: string) => new ReadableStream<Uint8Array>({ start(controller) { for (const byte of new TextEncoder().encode(text)) controller.enqueue(Uint8Array.of(byte)); controller.close(); } });
    let text = "";
    await readChatStream(stream(': ping\r\n\r\ndata: {"choices":[{"delta":{"content":"नमस्ते"}}]}\r\n\r\ndata: {"choices":[{"delta":{"content":"!"}}]}'), (piece) => { text += piece; });
    expect(text).toBe("नमस्ते!");
    await expect(readChatStream(stream('data: {"error":{"message":"out of memory"}}\n\n'), () => undefined)).rejects.toThrow("out of memory");
  });
});
