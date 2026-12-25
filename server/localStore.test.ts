import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as db from "./db";
import { createLocalClient, isLocalStorageMode } from "./localStore";
import { storagePut } from "./storage";

const holder = vi.hoisted(() => ({ client: undefined as unknown }));
vi.mock("./supabaseConfig", () => ({ getSupabaseServerClient: () => holder.client }));

let directory = "";
beforeAll(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), "maya-test-"));
  vi.stubEnv("MAYA_STORAGE", "local");
  vi.stubEnv("MAYA_DATA_DIR", directory);
  holder.client = createLocalClient("memory://");
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await fs.rm(directory, { recursive: true, force: true });
});

describe("local storage mode", () => {
  it("is used only when it is requested explicitly", () => {
    expect(isLocalStorageMode({})).toBe(false);
    expect(isLocalStorageMode({ MAYA_STORAGE: "local" })).toBe(true);
  });

  it("runs the real data layer on the tracked migration and keeps accounts separate", async () => {
    await db.upsertUser({ openId: "a", name: "Aisha", email: "a@example.com" });
    await db.upsertUser({ openId: "b", name: "Bob", email: "b@example.com" });
    await db.upsertUser({ openId: "a", lastSignedIn: new Date() });
    const a = (await db.getUserByOpenId("a"))!;
    const b = (await db.getUserByOpenId("b"))!;
    expect(a).toMatchObject({ name: "Aisha", role: "user" });

    const first = await db.createMessage({ userId: a.id, role: "user", content: "hello" });
    await db.createMessage({ userId: a.id, role: "maya", content: "hi 🌙" });
    expect((await db.getRecentMessages(a.id)).map((message) => message.content)).toEqual(["hi 🌙", "hello"]);
    expect(await db.getRecentMessages(b.id)).toEqual([]);
    expect(await db.toggleMessageReaction(a.id, first.id, "✨")).toEqual(["✨"]);
    await expect(db.toggleMessageReaction(b.id, first.id, "✨")).rejects.toThrow("not available");
    expect(await db.getOwnUserMessage(b.id, first.id)).toBeUndefined();

    await db.createMemory(a.id, "tea", "The user likes tea.", "preference");
    await db.createMemory(a.id, "tea", "The user loves tea.", "preference");
    expect((await db.getMemories(a.id)).map((memory) => memory.detail)).toEqual(["The user loves tea."]);

    await db.updateRelationship(a.id, { mood: "steady", topic: "tea" });
    await db.updateRelationship(a.id, { mood: "steady" });
    expect(await db.getOrCreateRelationship(a.id)).toMatchObject({ lastMeaningfulTopic: "tea", rapportScore: 3 });
    expect(await db.updatePreferences(a.id, { theme: "ocean", voiceStyle: 4 })).toMatchObject({ theme: "ocean", voiceStyle: 4 });
    expect((await db.openDailyCheckIn(a.id, "2026-12-25")).created).toBe(true);
    expect((await db.openDailyCheckIn(a.id, "2026-12-25")).created).toBe(false);
    await db.saveGameSession(a.id, "ludo", { user: [0] }, "won");
    await expect(db.saveGameSession(a.id, "poker" as "ludo", {})).rejects.toThrow("could not save");
  }, 30_000);

  it("keeps recordings inside the data folder", async () => {
    const { key } = await storagePut("maya/1/voice/a.webm", Buffer.from("audio"), "audio/webm");
    expect(await fs.readFile(path.join(directory, "media", key), "utf8")).toBe("audio");
    await expect(storagePut("../../escape.webm", Buffer.from("x"))).rejects.toThrow("Invalid media key");
  });
});
