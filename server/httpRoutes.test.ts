import express from "express";
import type { Server } from "http";
import type { AddressInfo } from "net";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  signInWithOtp: vi.fn(),
  getUser: vi.fn(),
  upsertUser: vi.fn(),
  authenticateRequest: vi.fn(),
  createEmailSessionToken: vi.fn(),
  storageGetSignedUrl: vi.fn(),
}));

vi.mock("./supabaseConfig", () => ({ getSupabaseServerClient: () => ({ auth: { signInWithOtp: mocks.signInWithOtp, getUser: mocks.getUser } }) }));
vi.mock("./db", () => ({ upsertUser: mocks.upsertUser }));
vi.mock("./storage", () => ({ storageGetSignedUrl: mocks.storageGetSignedUrl }));
vi.mock("./_core/sdk", () => ({ sdk: { authenticateRequest: mocks.authenticateRequest, createEmailSessionToken: mocks.createEmailSessionToken } }));

import { registerEmailAuthRoutes } from "./_core/emailAuth";
import { isOwnMediaKey, registerStorageProxy } from "./_core/storageProxy";

let server: Server;
let origin = "";

beforeAll(async () => {
  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json());
  registerStorageProxy(app);
  registerEmailAuthRoutes(app);
  await new Promise<void>((resolve) => { server = app.listen(0, "127.0.0.1", resolve); });
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise((resolve) => server.close(resolve)));
beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  fetch(`${origin}${path}`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });

describe("email sign-in routes", () => {
  it("answers with an error instead of crashing when the auth provider throws", async () => {
    mocks.signInWithOtp.mockRejectedValue(new Error("not configured"));
    const response = await post("/api/auth/request-email-verification", { email: "a@example.com" });
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("not configured");
  });

  it("returns the user to the public HTTPS address behind the hosting proxy", async () => {
    mocks.signInWithOtp.mockResolvedValue({ error: null });
    await post("/api/auth/request-email-verification", { email: "a@example.com" }, { "x-forwarded-proto": "https" });
    expect(mocks.signInWithOtp.mock.calls[0][0].options.emailRedirectTo).toMatch(/^https:\/\//);
  });

  it("sets a session cookie that browsers accept over local HTTP and over HTTPS", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: "u1", email: "a@example.com", user_metadata: {} } }, error: null });
    mocks.createEmailSessionToken.mockResolvedValue("token");
    const local = await post("/api/auth/complete-email-verification", { accessToken: "x" });
    expect(local.headers.get("set-cookie")).toMatch(/HttpOnly; SameSite=Lax/);
    const hosted = await post("/api/auth/complete-email-verification", { accessToken: "x" }, { "x-forwarded-proto": "https" });
    expect(hosted.headers.get("set-cookie")).toMatch(/Secure; SameSite=None/);
  });
});

describe("private media route", () => {
  const open = (key: string) => fetch(`${origin}/manus-storage/${key}`, { redirect: "manual" });

  it("requires a session before signing a media URL", async () => {
    mocks.authenticateRequest.mockRejectedValue(new Error("no session"));
    expect((await open("maya/7/voice/a.webm")).status).toBe(401);
    expect(mocks.storageGetSignedUrl).not.toHaveBeenCalled();
  });

  it("serves only the signed-in user's own media", async () => {
    mocks.authenticateRequest.mockResolvedValue({ id: 7 });
    mocks.storageGetSignedUrl.mockResolvedValue("https://storage.example.com/signed");
    expect((await open("maya/7/voice/a.webm")).status).toBe(307);
    expect((await open("maya/8/voice/a.webm")).status).toBe(404);
    expect((await open("maya/7/%2e%2e%2f8/voice/a.webm")).status).toBe(404);
    expect(mocks.storageGetSignedUrl).toHaveBeenCalledTimes(1);
  });

  it("does not confuse user ids that share a prefix", () => {
    expect(isOwnMediaKey("maya/71/voice/a.webm", 7)).toBe(false);
  });
});
