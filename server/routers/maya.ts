import { z } from "zod";
import { getFileExtension, transcribeAudio } from "../_core/voiceTranscription";
import { protectedProcedure, router } from "../_core/trpc";
import { storagePut } from "../storage";
import {
  createMemory,
  createMessage,
  deleteOwn,
  exportOwn,
  getDailyCheckIns,
  getKnowledge,
  getMemories,
  getMoodLog,
  getOrCreatePreferences,
  getOrCreateRelationship,
  getRecentMessages,
  openDailyCheckIn,
  resetRelationship,
  saveGameSession,
  saveSettingsRow,
  saveYoutubeSession,
  setRelationshipTone,
  toggleMessageReaction,
  updatePreferences,
} from "../db";
import { getConnection, getTarget, listModels, saveConnection, testConnection } from "../mayaAi";
import { finalizeStreamedMayaReply, getUserSettings, inferStreamEmotion, streamMayaReply } from "../mayaBrain";
import { applyLearned, learnFromPast, learningPrompt, pastMessageGroups, removeLooseNodes } from "../mayaKnowledge";
import { connectionInput, readSettings, settingsPatch } from "../mayaSettings";
import { mergeSettings } from "../../shared/mayaSettings";
import { gifMessage } from "../mayaMedia";
import { MAYA_GIFS, MAYA_STICKERS, type MayaGif } from "../../shared/mayaMedia";
import { clockTime, hearVideo, watchWithMaya } from "../mayaWatch";

const messageInput = z.object({
  content: z.string().trim().min(1).max(4000),
  kind: z.enum(["text", "voice", "activity"]).default("text"),
  mediaUrl: z.string().max(2048).optional(),
});

/** Recorders add parameters such as ";codecs=opus" to the MIME type, so those are accepted and dropped. */
export function decodeAudioDataUrl(dataUrl: string) {
  const match = dataUrl.match(/^data:(audio\/[^;,]+)(?:;[^,]*)?;base64,(.+)$/i);
  if (!match) throw new Error("The recorded audio could not be read.");
  return { mimeType: match[1].toLowerCase(), bytes: Buffer.from(match[2], "base64") };
}

const jpegDataUrl = (limit: number) => z.string().regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/).max(limit);
async function savePicture(userId: number, path: string, dataUrl: string) {
  const bytes = Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64");
  if (!(bytes[0] === 0xff && bytes[1] === 0xd8)) throw new Error("That picture could not be read.");
  return (await storagePut(`maya/${userId}/${path}`, bytes, "image/jpeg")).url;
}

export const mayaRouter = router({
  bootstrap: protectedProcedure.query(async ({ ctx }) => {
    const [messages, preferences, mood, dailyCheckIns, relationship, settings, { connection }] = await Promise.all([
      getRecentMessages(ctx.user.id, 80),
      getOrCreatePreferences(ctx.user.id),
      getMoodLog(ctx.user.id, 12),
      getDailyCheckIns(ctx.user.id, 30),
      getOrCreateRelationship(ctx.user.id),
      getUserSettings(ctx.user.id),
      getConnection(ctx.user.id),
    ]);
    return { messages: messages.reverse(), preferences, mood, dailyCheckIns, relationship, settings, ai: connection };
  }),

  sendMessage: protectedProcedure.input(messageInput).mutation(async ({ ctx, input }) => {
    const userMessage = await createMessage({ userId: ctx.user.id, role: "user", ...input });
    const reply = await streamMayaReply(ctx.user.id, input, () => undefined);
    const { mayaMessage, mediaMessage } = await finalizeStreamedMayaReply(ctx.user.id, input.content, reply);
    return { userMessage, mayaMessage, mediaMessage };
  }),

  /** Saves a recording as a message. The client then asks for a reply the same way as for typed text. */
  processVoiceNote: protectedProcedure.input(z.object({
    audioData: z.string().min(32).max(15_000_000),
    fileName: z.string().max(120).default("voice-note.webm"),
    language: z.string().max(8).optional(),
  })).mutation(async ({ ctx, input }) => {
    const { bytes, mimeType } = decodeAudioDataUrl(input.audioData);
    if (bytes.byteLength > 16 * 1024 * 1024) throw new Error("Voice notes must be below 16 MB.");
    // Whisper detects the format from the extension, and Safari records MP4 rather than WebM.
    const extension = getFileExtension(mimeType);
    const fileName = extension === "audio" ? input.fileName : `${input.fileName.replace(/\.[^.]*$/, "")}.${extension}`;
    const key = `maya/${ctx.user.id}/voice/${Date.now()}-${fileName.replace(/[^a-z0-9._-]/gi, "-")}`;
    const { url } = await storagePut(key, bytes, mimeType);
    const transcriptResult = await transcribeAudio({
      audioData: bytes,
      fileName,
      mimeType,
      language: input.language,
      prompt: "A personal conversation with Maya, an AI companion. The user may speak English or Hinglish.",
    });
    if (!("text" in transcriptResult) || !transcriptResult.text?.trim()) {
      throw new Error("Maya could not transcribe that voice note. Please try again in a quieter place or send a shorter recording.");
    }
    const transcript = transcriptResult.text.trim();
    const userMessage = await createMessage({ userId: ctx.user.id, role: "user", kind: "voice", content: transcript, mediaUrl: url });
    return { userMessage, transcript };
  }),

  setReaction: protectedProcedure.input(z.object({
    messageId: z.number().int().positive(),
    emoji: z.string().min(1).max(8),
  })).mutation(({ ctx, input }) => toggleMessageReaction(ctx.user.id, input.messageId, input.emoji)),

  sendMedia: protectedProcedure.input(z.discriminatedUnion("type", [
    z.object({ type: z.literal("GIF"), gif: z.enum(MAYA_GIFS.map((gif) => gif.id) as [MayaGif["id"], ...MayaGif["id"][]]) }),
    z.object({ type: z.literal("sticker"), sticker: z.enum(MAYA_STICKERS) }),
  ])).mutation(({ ctx, input }) => createMessage({
    userId: ctx.user.id,
    role: "user",
    kind: "activity",
    ...(input.type === "GIF" ? gifMessage(input.gif)! : { content: `Sticker: ${input.sticker}` }),
  })),

  memories: protectedProcedure.query(({ ctx }) => getMemories(ctx.user.id, 100)),
  mood: protectedProcedure.query(({ ctx }) => getMoodLog(ctx.user.id, 30)),
  dailyCheckIns: protectedProcedure.query(({ ctx }) => getDailyCheckIns(ctx.user.id, 30)),
  openDailyCheckIn: protectedProcedure.input(z.object({ checkInDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) })).mutation(({ ctx, input }) => openDailyCheckIn(ctx.user.id, input.checkInDate)),

  preferences: protectedProcedure.query(({ ctx }) => getOrCreatePreferences(ctx.user.id)),
  updateSettings: protectedProcedure.input(settingsPatch).mutation(async ({ ctx, input }) => {
    const settings = mergeSettings(await getUserSettings(ctx.user.id), input);
    await saveSettingsRow(ctx.user.id, { settings });
    return settings;
  }),
  /** Restores a settings file, or the defaults when there is none. Unreadable values become defaults. The wallpaper is a stored picture, so it stays. */
  replaceSettings: protectedProcedure.input(z.object({ settings: z.unknown() })).mutation(async ({ ctx, input }) => {
    const { wallpaper } = (await getUserSettings(ctx.user.id)).look;
    const settings = mergeSettings(readSettings(input.settings), { look: { wallpaper: input.settings ? wallpaper : null } });
    await saveSettingsRow(ctx.user.id, { settings });
    return settings;
  }),
  /** The browser shrinks pictures first; null brings Maya's own portrait back. */
  setPortrait: protectedProcedure.input(z.object({ image: jpegDataUrl(400_000).nullable() })).mutation(async ({ ctx, input }) => {
    const displayPhoto = input.image ? await savePicture(ctx.user.id, "portrait/maya.jpg", input.image) : null;
    return updatePreferences(ctx.user.id, { displayPhoto });
  }),
  setWallpaper: protectedProcedure.input(z.object({ image: jpegDataUrl(2_000_000).nullable() })).mutation(async ({ ctx, input }) => {
    const wallpaper = input.image ? await savePicture(ctx.user.id, "wallpaper/chat.jpg", input.image) : null;
    const settings = mergeSettings(await getUserSettings(ctx.user.id), { look: { wallpaper } });
    await saveSettingsRow(ctx.user.id, { settings });
    return settings;
  }),

  saveAi: protectedProcedure.input(connectionInput).mutation(({ ctx, input }) => saveConnection(ctx.user.id, input)),
  testAi: protectedProcedure.input(connectionInput).mutation(({ ctx, input }) => testConnection(ctx.user.id, input)),
  aiModels: protectedProcedure.input(connectionInput).mutation(({ ctx, input }) => listModels(ctx.user.id, input)),

  knowledge: protectedProcedure.query(({ ctx }) => getKnowledge(ctx.user.id)),
  forgetFact: protectedProcedure.input(z.object({ id: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
    await deleteOwn(ctx.user.id, "maya_knowledge_edges", input.id);
    await removeLooseNodes(ctx.user.id);
  }),
  forgetThing: protectedProcedure.input(z.object({ id: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
    await deleteOwn(ctx.user.id, "maya_knowledge_nodes", input.id);
    await removeLooseNodes(ctx.user.id);
  }),
  learnFromPast: protectedProcedure.mutation(async ({ ctx }) => ({ added: await learnFromPast(ctx.user.id) })),
  /** For a model on the user's own computer: the browser runs these prompts and sends the answers to saveLearned. */
  learningPrompts: protectedProcedure.input(z.object({ past: z.boolean(), latest: z.string().max(4000).optional() })).mutation(async ({ ctx, input }) => {
    if (!(await getUserSettings(ctx.user.id)).learn) return [];
    const groups = input.past ? await pastMessageGroups(ctx.user.id) : input.latest ? [[input.latest]] : [];
    return (await Promise.all(groups.map((group) => learningPrompt(ctx.user.id, group)))).flatMap((prompt) => prompt ? [prompt] : []);
  }),
  saveLearned: protectedProcedure.input(z.object({ raw: z.string().max(40_000) })).mutation(async ({ ctx, input }) => ({ added: await applyLearned(ctx.user.id, input.raw) })),

  addMemory: protectedProcedure.input(z.object({ detail: z.string().trim().min(3).max(300) })).mutation(({ ctx, input }) => createMemory(ctx.user.id, input.detail, input.detail, "note")),
  forgetMemory: protectedProcedure.input(z.object({ id: z.number().int().positive() })).mutation(({ ctx, input }) => deleteOwn(ctx.user.id, "maya_memories", input.id)),
  clearChat: protectedProcedure.mutation(({ ctx }) => deleteOwn(ctx.user.id, "maya_messages")),
  forgetEverything: protectedProcedure.mutation(async ({ ctx }) => {
    await deleteOwn(ctx.user.id, "maya_knowledge_edges");
    for (const table of ["maya_knowledge_nodes", "maya_memories", "maya_mood_logs", "maya_daily_checkins"] as const) await deleteOwn(ctx.user.id, table);
    await resetRelationship(ctx.user.id);
  }),
  exportData: protectedProcedure.mutation(async ({ ctx }) => ({ exportedAt: new Date().toISOString(), settings: await getUserSettings(ctx.user.id), ...await exportOwn(ctx.user.id) })),

  updatePreferences: protectedProcedure.input(z.object({
    theme: z.enum(["violet", "rose", "ocean", "sunset"]).optional(),
    voiceStyle: z.number().int().min(0).max(9).optional(),
    displayPhoto: z.string().max(2048).nullable().optional(),
  })).mutation(({ ctx, input }) => updatePreferences(ctx.user.id, input)),

  setCompanionTone: protectedProcedure.input(z.object({
    tone: z.enum(["soft and reassuring", "playful and cheeky", "honest and direct", "quiet and spacious"]),
  })).mutation(({ ctx, input }) => setRelationshipTone(ctx.user.id, input.tone)),

  saveGameSession: protectedProcedure.input(z.object({
    gameType: z.enum(["chess", "sudoku", "ticTacToe", "brainteaser", "math", "calendar", "voice", "ludo", "snakesLadders", "connectFour", "game2048", "wouldYouRather"]),
    state: z.record(z.string(), z.unknown()),
    result: z.string().max(32).optional(),
  })).mutation(({ ctx, input }) => saveGameSession(ctx.user.id, input.gameType, input.state, input.result)),

  /** Follows a video with the user: hears a short clip, and looks at the current frame when one is sent. */
  watchVideo: protectedProcedure.input(z.object({
    title: z.string().trim().max(200).optional(),
    at: z.number().min(0).max(1_000_000),
    duration: z.number().min(0).max(1_000_000).optional(),
    moments: z.array(z.object({ at: z.number().min(0).max(1_000_000), heard: z.string().max(1200).optional(), seen: z.string().max(400).optional() })).max(40).default([]),
    audio: z.string().max(6_000_000).optional(),
    frame: z.string().regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/).max(1_500_000).optional(),
    question: z.string().trim().min(1).max(1000).optional(),
  })).mutation(async ({ ctx, input }) => {
    const { audio, ...moment } = input;
    const clip = audio ? decodeAudioDataUrl(audio) : null;
    const heard = clip ? await hearVideo(clip.bytes, clip.mimeType) : "";
    const { target, connection } = await getTarget(ctx.user.id);
    if (!input.frame && !input.question) return { heard, seen: "", reply: "", sawFrame: false };
    const answer = await watchWithMaya({ ...moment, moments: heard ? [...input.moments, { at: input.at, heard }] : input.moments }, target && { target, seesImages: connection.seesImages });
    if (input.question) {
      // Questions join the normal conversation so Maya can pick the thread up later.
      const emotion = inferStreamEmotion(input.question);
      await createMessage({ userId: ctx.user.id, role: "user", kind: "text", content: `${input.question}\n(watching ${input.title ? `“${input.title}”` : "a video"} at ${clockTime(input.at)})` });
      await createMessage({ userId: ctx.user.id, role: "maya", kind: "text", content: answer.reply, emotion: emotion.label, emotionIntensity: emotion.intensity });
    }
    return { heard, ...answer };
  }),

  saveYoutubeSession: protectedProcedure.input(z.object({
    videoUrl: z.string().url().max(2048),
    title: z.string().max(320).optional(),
    notes: z.string().max(6000).optional(),
  })).mutation(({ ctx, input }) => saveYoutubeSession(ctx.user.id, input.videoUrl, input.title, input.notes)),
});
