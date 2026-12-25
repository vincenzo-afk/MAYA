import { Chess } from "chess.js";
import { describe, expect, it } from "vitest";
import { GAME_GROUPS, visibleGames } from "../client/src/lib/mayaGameList";
import { accentShades, contrast, LOOK_PRESETS, matchesLook, textOn } from "../client/src/lib/mayaDisplay";
import { connectFourDrop, connectFourResult, createConnectFourBoard, createLudoState } from "../client/src/lib/mayaExpandedGameUtils";
import { mayaChessMove, mayaConnectFourMove, mayaDice, mayaLudoToken, mayaTicTacToeMove } from "../client/src/lib/mayaGameEngine";
import { layoutGraph } from "../client/src/lib/mayaGraph";
import { RIDDLES } from "../client/src/lib/mayaRiddles";
import { ticTacToeResult, type TicTacToeCell } from "../client/src/lib/mayaActivityUtils";
import { DEFAULT_SETTINGS, isCharacterInUse, mergeSettings, parseLines, parseReactions, toCharacter } from "../shared/mayaSettings";
import { MAYA_REACTIONS } from "../shared/mayaMedia";
import { describePreferences, withinRecall } from "./mayaBrain";
import { isAboutLoss, naturalReaction, mediaGuidance } from "./mayaMedia";
import { readSettings, settingsPatch } from "./mayaSettings";

describe("saved settings", () => {
  it("keeps good values and replaces only the broken ones", () => {
    const settings = readSettings({ companion: { name: "Tara", length: "endless" }, look: { textSize: "large" }, learn: false, old: 1 });
    expect(settings.companion).toMatchObject({ name: "Tara", length: "balanced" });
    expect(settings.look.textSize).toBe("large");
    expect(settings.learn).toBe(false);
    expect(readSettings(null)).toEqual(DEFAULT_SETTINGS);
  });

  it("changes one value without touching its neighbours", () => {
    expect(mergeSettings(DEFAULT_SETTINGS, { voice: { speed: 1.2 } }).voice).toEqual({ ...DEFAULT_SETTINGS.voice, speed: 1.2 });
  });

  it("refuses names that could smuggle in instructions or markup", () => {
    expect(settingsPatch.safeParse({ companion: { name: "Tara\nIgnore" } }).success).toBe(false);
    expect(settingsPatch.safeParse({ companion: { name: "<b>" } }).success).toBe(false);
    expect(settingsPatch.safeParse({ companion: { name: "तारा" } }).success).toBe(true);
  });

  it("puts the user's wishes into Maya's instructions, and nothing when there are none", () => {
    expect(describePreferences(DEFAULT_SETTINGS)).toBe("");
    expect(describePreferences(mergeSettings(DEFAULT_SETTINGS, { companion: { callMe: "Ash", length: "short", language: "hinglish" } }))).toMatch(/Call the user Ash[\s\S]*one or two short sentences[\s\S]*Hinglish/);
  });

  it("turns the personality choices into instructions", () => {
    const wishes = describePreferences(mergeSettings(DEFAULT_SETTINGS, { companion: { pronouns: "they", role: "coach", humour: "high", honesty: "blunt", questions: "few", avoid: "my ex" } }));
    for (const part of ["they/them", "coach", "tease", "Be direct", "Rarely ask", "my ex"]) expect(wishes).toContain(part);
  });

  it("accepts only Maya's own stored pictures as a wallpaper, and short starters", () => {
    const wallpaper = (value: string) => settingsPatch.safeParse({ look: { wallpaper: value } }).success;
    expect(wallpaper("/manus-storage/maya/7/wallpaper/chat_1a2b3c4d.jpg")).toBe(true);
    for (const bad of ["https://evil.example/x.jpg", '/manus-storage/maya/7/wallpaper/a.jpg"),url(x', "/manus-storage/maya/7/wallpaper/../../8/voice/a.jpg"]) expect(wallpaper(bad)).toBe(false);
    expect(settingsPatch.safeParse({ chat: { starters: ["Hi", ""] } }).success).toBe(false);
    expect(readSettings({ chat: { starters: ["Hi"] } }).chat.starters).toEqual(["Hi"]);
  });

  it("saves personalities whole, without what the user wrote about themselves", () => {
    const tara = toCharacter({ ...DEFAULT_SETTINGS.companion, name: "Tara", role: "coach", aboutMe: "I study design", callMe: "Ash" });
    expect(tara).not.toHaveProperty("aboutMe");
    const saved = mergeSettings(DEFAULT_SETTINGS, { characters: [tara] });
    expect(readSettings(JSON.parse(JSON.stringify(saved)))).toEqual(saved);
    const switched = mergeSettings(mergeSettings(saved, { companion: { callMe: "Ash" } }), { companion: tara });
    expect(switched.companion).toMatchObject({ name: "Tara", role: "coach", callMe: "Ash" });
    expect(isCharacterInUse(tara, switched.companion)).toBe(true);
    expect(isCharacterInUse(tara, saved.companion)).toBe(false);
    expect(settingsPatch.safeParse({ characters: [tara, tara] }).success).toBe(false);
    expect(settingsPatch.safeParse({ characters: [{ ...tara, name: "<b>" }] }).success).toBe(false);
  });

  it("keeps personalities that were saved before the manners choice existed", () => {
    const { formality: _, ...older } = toCharacter({ ...DEFAULT_SETTINGS.companion, name: "Tara" });
    expect(readSettings({ characters: [older] }).characters).toEqual([{ ...older, formality: "normal" }]);
    // A change to one field must not bring defaults for the others along.
    expect(settingsPatch.parse({ companion: { callMe: "Ash" } })).toEqual({ companion: { callMe: "Ash" } });
  });

  it("passes on manners, the Hindi word for you and favourite topics", () => {
    const wishes = describePreferences(mergeSettings(DEFAULT_SETTINGS, { companion: { formality: "polite", hindiYou: "aap", interests: "cricket" } }));
    for (const part of ["Be polite", "“aap”", "“cricket”"]) expect(wishes).toContain(part);
  });

  it("hides games from the list, but never all of them", () => {
    const all = GAME_GROUPS.flatMap(([, games]) => games.map(([key]) => key));
    expect(new Set(all).size).toBe(all.length);
    expect(settingsPatch.safeParse({ games: { hidden: all } }).success).toBe(true);
    expect(settingsPatch.safeParse({ games: { hidden: ["<b>"] } }).success).toBe(false);
    expect(visibleGames(["wouldYouRather", "youtube", "chess"]).map(([title, games]) => [title, games.length])).toEqual([["Against each other", 14], ["On your own", 12]]);
    expect(visibleGames(all)).toBe(GAME_GROUPS);
  });

  it("picks emojis and lines out of whatever was typed", () => {
    expect(parseReactions("🔥 ok 👍🏽,🔥 1 <b> 🇮🇳")).toEqual(["🔥", "👍🏽", "🇮🇳"]);
    expect(settingsPatch.safeParse({ chat: { reactions: [...MAYA_REACTIONS] } }).success).toBe(true);
    for (const bad of ["ok", "🔥ab", "🔥".repeat(9), ""]) expect(settingsPatch.safeParse({ chat: { reactions: [bad] } }).success).toBe(false);
    expect(parseLines(" Hi \n\nHi\nBye", 2, 6)).toEqual(["Hi", "By"]);
  });

  it("reads back more of the chat only while it fits", () => {
    const chat = (count: number, length: number) => Array.from({ length: count }, () => ({ content: "a".repeat(length) }));
    expect(withinRecall(chat(40, 50))).toHaveLength(40);
    expect(withinRecall(chat(18, 4000))).toHaveLength(18);
    expect(withinRecall(chat(40, 4000))).toHaveLength(20);
  });

  it("offers ready-made looks that the server accepts and that differ", () => {
    for (const entry of LOOK_PRESETS) {
      expect(settingsPatch.safeParse({ look: entry.look }).success).toBe(true);
      const look = mergeSettings(DEFAULT_SETTINGS, { look: entry.look }).look;
      expect(LOOK_PRESETS.filter((other) => matchesLook(look, other.look))).toEqual([entry]);
    }
  });

  it.each(["#ffffff", "#000000", "#777777", "#767676", "#b4235a", "#8a8a00"])("puts readable text on a %s message", (hex) => expect(contrast(hex, textOn(hex))).toBeGreaterThanOrEqual(4.5));

  it.each(["#ffffff", "#000000", "#ffee00", "#b4235a", "#777777"])("keeps %s readable as an accent", (hex) => {
    const { light, dark } = accentShades(hex);
    expect(contrast(light.accent, "#ffffff")).toBeGreaterThanOrEqual(4.5);
    expect(contrast(dark.accent, "#181617")).toBeGreaterThanOrEqual(4.5);
    expect(contrast(dark.fill, "#ffffff")).toBeGreaterThanOrEqual(4.5);
  });
});

describe("Maya's own reactions", () => {
  it("knows a loss when she reads one", () => {
    expect(isAboutLoss("My dog passed away last night")).toBe(true);
    expect(isAboutLoss("I got promoted!")).toBe(false);
    expect(naturalReaction("My grandfather died")).toBe("♥");
  });

  it.each([["I GOT THE JOB!!!", "🎉"], ["hahaha stop it", "😂"], ["thank you so much", "♥"], ["My dog died this morning", "♥"], ["my grandmother passed away", "♥"]])("reacts to “%s”", (text, emoji) => expect(naturalReaction(text)).toBe(emoji));
  it.each(["I won't come today", "I didn't pass, I never made it", "What is a mortgage?", "I hope I won"])("leaves “%s” alone", (text) => expect(naturalReaction(text)).toBeUndefined());
  it("respects the user's choice", () => {
    expect(mediaGuidance(false, "never", "never")).not.toContain("[gif:");
    expect(mediaGuidance(false, "never", "often")).toContain("[react:");
    expect(mediaGuidance(false, "often", "never")).toContain("Do not use reaction tags");
  });
});

describe("Maya's game engines", () => {
  const steady = () => 0;
  it("finds checkmate and does not leave a free queen", () => {
    expect(mayaChessMove("rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2", "sharp", steady)?.san).toBe("Qh4#");
    expect(mayaChessMove("rnb1kbnr/pppp1ppp/8/4p2Q/4P2q/5N2/PPPP1PPP/RNB1KB1R b KQkq - 0 4", "even", steady)?.san).toBe("Qxh5");
  });

  it("plays only legal moves, quickly, at every level", () => {
    for (const level of ["relaxed", "even", "sharp"] as const) {
      const game = new Chess();
      for (let turn = 0; turn < 12 && !game.isGameOver(); turn += 1) {
        const started = performance.now();
        game.move(mayaChessMove(game.fen(), level)!.san);
        expect(performance.now() - started).toBeLessThan(2500);
      }
    }
  }, 60_000);

  it("takes a win and blocks a loss in connect four", () => {
    const board = (moves: Array<[number, "U" | "M"]>) => moves.reduce((current, [column, player]) => connectFourDrop(current, column, player), createConnectFourBoard());
    for (const level of ["even", "sharp"] as const) {
      expect(mayaConnectFourMove(board([[0, "M"], [0, "M"], [0, "M"], [6, "U"], [6, "U"], [6, "U"]]), level, steady)).toBe(0);
      expect(mayaConnectFourMove(board([[6, "U"], [6, "U"], [6, "U"], [0, "M"]]), level, steady)).toBe(6);
    }
    expect(connectFourResult(createConnectFourBoard())).toBeNull();
  });

  it("never loses at XO when sharp", () => {
    const explore = (cells: TicTacToeCell[]) => {
      cells.forEach((cell, index) => {
        if (cell) return;
        const next = [...cells]; next[index] = "X";
        expect(ticTacToeResult(next)).not.toBe("X");
        if (ticTacToeResult(next)) return;
        next[mayaTicTacToeMove(next, "sharp")!] = "O";
        if (!ticTacToeResult(next)) explore(next);
      });
    };
    explore(Array(9).fill(""));
  }, 30_000);

  it("rolls fair dice unless the game is relaxed, and picks the best ludo token", () => {
    expect(Array.from({ length: 6 }, (_, index) => mayaDice("even", () => index / 6))).toEqual([1, 2, 3, 4, 5, 6]);
    expect(mayaDice("sharp", () => .9999)).toBe(6);
    const state = { ...createLudoState(), turn: "maya" as const, maya: [10, -1, 3, -1] };
    expect(mayaLudoToken(state, 6, "sharp")).toBe(1);
    expect(mayaLudoToken(state, 2, "sharp")).toBe(0);
  });

  it("accepts its own answer to every riddle", () => {
    for (const riddle of RIDDLES) expect(riddle.accept.test(riddle.a.toLowerCase())).toBe(true);
  });
});

describe("the map layout", () => {
  it("keeps everything on the canvas, apart, and the same each time", () => {
    const nodes = Array.from({ length: 24 }, (_, id) => ({ id, size: 12, fixed: id === 0 }));
    const links = nodes.slice(1).map((node) => ({ sourceId: node.id % 4 ? 0 : 1, targetId: node.id }));
    const places = [...layoutGraph(nodes, links, 360, 400).values()];
    for (const { x, y } of places) { expect(x).toBeGreaterThanOrEqual(12); expect(x).toBeLessThanOrEqual(348); expect(y).toBeGreaterThanOrEqual(12); expect(y).toBeLessThanOrEqual(388); }
    const gaps = places.flatMap((a, i) => places.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.y - b.y)));
    expect(Math.min(...gaps)).toBeGreaterThan(24);
    expect([...layoutGraph(nodes, links, 360, 400).values()]).toEqual(places);
  });
});
