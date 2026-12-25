import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { gifPath, MAYA_GIFS } from "../shared/mayaMedia";
import { createTagFilter, describeForPrompt, extractMayaExtras } from "./mayaMedia";

const stream = (pieces: string[]) => { let shown = ""; const filter = createTagFilter((text) => { shown += text; }); pieces.forEach(filter.push); filter.end(); return shown; };

describe("GIFs, stickers and reactions from Maya", () => {
  it("has a file for every GIF on offer", () => { for (const gif of MAYA_GIFS) expect(fs.existsSync(`client/public${gifPath(gif.id)}`), gif.id).toBe(true); });

  it("separates her words from the picture and reaction", () => {
    expect(extractMayaExtras("You did it! [react:♥] [gif:party]")).toEqual({ text: "You did it!", media: { content: "GIF: Party time", mediaUrl: "/gifs/party.webp" }, reaction: "♥" });
    expect(extractMayaExtras("[sticker:☕]")).toEqual({ text: "", media: { content: "Sticker: ☕" }, reaction: undefined });
  });

  it("drops anything outside the known set and sends one picture at most", () => {
    expect(extractMayaExtras("Hi [gif:https://evil.example/x] [sticker:💣] [react:💣]")).toEqual({ text: "Hi", media: undefined, reaction: undefined });
    expect(extractMayaExtras("[gif:hug][gif:laugh]").media?.mediaUrl).toBe("/gifs/hug.webp");
  });

  it("never shows a tag while streaming, however it is split", () => {
    const reply = "Proud of you! [gif:clap]";
    for (let size = 1; size < 8; size += 1) expect(stream(reply.match(new RegExp(`.{1,${size}}`, "g"))!).trim()).toBe("Proud of you!");
  });

  it("leaves ordinary brackets alone", () => {
    expect(stream(["see [1", "] and [not", "e that this is long enough to be text"])).toBe("see [1] and [note that this is long enough to be text");
    expect(extractMayaExtras("a [note] b").text).toBe("a [note] b");
  });

  it("shows sent pictures to the model as the tags it writes", () => {
    expect([describeForPrompt("GIF: Big hug"), describeForPrompt("Sticker: 🌙"), describeForPrompt("GIF"), describeForPrompt("hello")]).toEqual(["[gif:hug]", "[sticker:🌙]", "[gif:picture]", "hello"]);
  });
});
