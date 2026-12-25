import { beforeAll, describe, expect, it, vi } from "vitest";
import * as db from "./db";
import { createLocalClient } from "./localStore";
import { applyLearned, describeFacts, learningPrompt, nameKeyOf, parseLearned, relevantFacts, removeLooseNodes } from "./mayaKnowledge";

const holder = vi.hoisted(() => ({ client: undefined as unknown }));
vi.mock("./supabaseConfig", () => ({ getSupabaseServerClient: () => holder.client }));

const json = (facts: string[][], extra: object = {}) => JSON.stringify({ entities: [], facts: facts.map(([from, relation, to]) => ({ from, relation, to })), outdated: [], ...extra });

describe("what Maya takes from a model's answer", () => {
  it("drops a note copied into a name", () => {
    expect(parseLearned('{"facts":[{"from":"user","relation":"had a dog","to":"Bruno (passed away)"}]}').facts[0].to).toBe("Bruno");
  });

  it("finds the JSON inside prose and drops anything malformed or private", () => {
    const learned = parseLearned(`<think>ok</think>Sure!\n\`\`\`json\n${JSON.stringify({
      entities: [{ name: "Priya", kind: "person", note: "sister" }, { name: "Loose", kind: "place" }, "bad"],
      facts: [{ from: "user", relation: "Sister", to: "Priya" }, { from: "user", relation: "password", to: "hunter2" }, { from: "user", relation: "card", to: "4111 1111 1111 1111" }, { from: "me", relation: "is", to: "you" }, { from: "", relation: "x", to: "y" }],
      outdated: ["F12", "nope", -4],
    })}\n\`\`\``);
    expect(learned).toEqual({ entities: [{ name: "Priya", kind: "person", note: "sister" }], facts: [{ from: "user", relation: "sister", to: "Priya" }], outdated: [12] });
    expect(parseLearned("I could not find any facts.")).toEqual({ entities: [], facts: [], outdated: [] });
  });

  it("treats different ways of naming the same thing as one", () => {
    expect(nameKeyOf(" The  Apollo Hospital")).toBe("apollo hospital");
    expect(nameKeyOf("Me")).toBe(nameKeyOf("the user"));
  });
});

describe("the stored map", () => {
  let a = 0;
  let b = 0;
  beforeAll(async () => {
    holder.client = createLocalClient("memory://");
    for (const id of ["a", "b"]) await db.upsertUser({ openId: id, name: id });
    [a, b] = [(await db.getUserByOpenId("a"))!.id, (await db.getUserByOpenId("b"))!.id];
  }, 60_000);

  it("grows, strengthens, replaces outdated facts and stays private to its owner", async () => {
    expect(await applyLearned(a, json([["user", "sister", "Priya"], ["Priya", "works at", "Apollo Hospital"], ["user", "lives in", "Chennai"]], { entities: [{ name: "Priya", kind: "person", note: "a nurse" }] }))).toBe(3);
    expect(await applyLearned(a, json([["user", "sister", "priya"]]))).toBe(0);
    let map = await db.getKnowledge(a);
    expect(map.nodes.map((node) => node.name).sort()).toEqual(["Apollo Hospital", "Chennai", "Priya", "You"]);
    expect(map.edges.find((edge) => edge.relation === "sister")?.mentions).toBe(2);

    const old = map.edges.find((edge) => edge.relation === "lives in")!;
    // Another account can neither see the map nor remove a fact by guessing its id.
    await applyLearned(b, json([], { outdated: [`F${old.id}`] }));
    await db.deleteOwn(b, "maya_knowledge_edges", old.id);
    expect(await db.getKnowledge(b)).toMatchObject({ nodes: [], edges: [] });
    expect((await db.getKnowledge(a)).edges).toHaveLength(3);

    await applyLearned(a, json([["user", "lives in", "Pune"]], { outdated: [`F${old.id}`] }));
    map = await db.getKnowledge(a);
    expect(map.nodes.some((node) => node.name === "Chennai")).toBe(false);
    expect(describeFacts(map, map.edges)).toContain("the user — lives in → Pune");
  }, 30_000);

  it("brings up what is connected to the person just mentioned", async () => {
    for (let index = 0; index < 8; index += 1) await applyLearned(a, json([["user", "likes", `Film ${index}`], ["user", "likes", `Film ${index}`]]));
    const map = await db.getKnowledge(a);
    const facts = describeFacts(map, relevantFacts(map, "Priya called me today", "", 2));
    expect(facts).toContain("the user — sister → Priya (a nurse)");
    expect(facts).toContain("Apollo Hospital");
  }, 30_000);

  it("skips small talk and removes things nothing refers to", async () => {
    expect(await learningPrompt(a, ["ok", "GIF: Big hug", "Sticker: 🌷 haha"])).toBeUndefined();
    expect(JSON.stringify(await learningPrompt(a, ["Priya got a new job at Fortis"]))).toMatch(/F\d+: the user — sister/);
    for (const edge of (await db.getKnowledge(a)).edges.filter((item) => item.relation === "likes")) await db.deleteOwn(a, "maya_knowledge_edges", edge.id);
    await removeLooseNodes(a);
    expect((await db.getKnowledge(a)).nodes.some((node) => node.name.startsWith("Film"))).toBe(false);
  }, 30_000);

  it("saves settings, exports everything except the key, and forgets on request", async () => {
    await db.saveSettingsRow(a, { settings: { learn: false } });
    await db.saveSettingsRow(a, { ai: { mode: "built-in" }, aiKey: "sealed" });
    expect(await db.getSettingsRow(a)).toEqual({ settings: { learn: false }, ai: { mode: "built-in" }, aiKey: "sealed" });
    await db.createMessage({ userId: a, role: "user", content: "hello" });
    await db.createMessage({ userId: b, role: "user", content: "not yours" });
    const data = await db.exportOwn(a);
    expect(data.messages).toHaveLength(1);
    expect(JSON.stringify(data)).not.toMatch(/sealed|not yours|user_id/);
    await db.deleteOwn(a, "maya_messages");
    expect(await db.getRecentMessages(a)).toEqual([]);
    expect(await db.getRecentMessages(b)).toHaveLength(1);
  }, 30_000);
});

describe("a hosted database without the newer tables", () => {
  it("keeps chat working and explains what is needed", async () => {
    const missing = { data: null, error: { code: "PGRST205", message: "Could not find the table in the schema cache" } };
    const chain: unknown = new Proxy({}, { get: (_target, key) => key === "then" ? (resolve: (value: unknown) => void) => resolve(missing) : () => chain });
    holder.client = { from: () => chain };
    expect(await db.getSettingsRow(1)).toBeUndefined();
    expect(await db.getKnowledge(1)).toEqual({ available: false, nodes: [], edges: [] });
    await expect(db.saveSettingsRow(1, { settings: {} })).rejects.toThrow("Update a hosted database");
    await expect(db.deleteOwn(1, "maya_knowledge_nodes")).resolves.toBeUndefined();
  });
});
