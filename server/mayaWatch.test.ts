import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./_core/llm", () => ({ invokeLLM: vi.fn(), invokeLLMStream: vi.fn() }));
vi.mock("./_core/voiceTranscription", async (importOriginal) => ({ ...await importOriginal<typeof import("./_core/voiceTranscription")>(), transcribeAudio: vi.fn() }));

import { invokeLLM } from "./_core/llm";
import { transcribeAudio } from "./_core/voiceTranscription";
import { clockTime, GROQ_VISION_MODEL, hearVideo, parseWatchReply, spokenText, watchPrompt, watchWithMaya } from "./mayaWatch";

const answer = (content: string) => ({ choices: [{ message: { content } }] }) as Awaited<ReturnType<typeof invokeLLM>>;
const frame = "data:image/jpeg;base64,QUJD";

describe("watching a video with Maya", () => {
  beforeEach(() => { vi.clearAllMocks(); vi.spyOn(console, "warn").mockImplementation(() => undefined); });

  it("formats positions and drops words Whisper doubts", () => {
    expect([clockTime(5), clockTime(125.9), clockTime(3725)]).toEqual(["0:05", "2:05", "1:02:05"]);
    expect(spokenText([
      { text: " Hello there.", no_speech_prob: .1, avg_logprob: -.2 },
      { text: " Thank you.", no_speech_prob: .9, avg_logprob: -.3 },
      { text: " mumble", no_speech_prob: .1, avg_logprob: -1.6 },
    ], "ignored")).toBe("Hello there.");
  });

  it("treats a silent clip as nothing heard", async () => {
    vi.mocked(transcribeAudio).mockResolvedValue({ error: "Invalid transcription response", code: "SERVICE_ERROR" });
    await expect(hearVideo(Buffer.from("x"), "audio/webm")).resolves.toBe("");
  });

  it("gives Maya the title, position and notes, and says when there is no picture", () => {
    const prompt = watchPrompt({ title: "Street food", at: 90, duration: 600, moments: [{ at: 30, heard: "Add the onions", seen: "A hot pan" }, { at: 60 }], question: "What next?" });
    expect(prompt).toContain("Position: 1:30 of 10:00");
    expect(prompt).toContain("[0:30] Heard: Add the onions Seen: A hot pan");
    expect(prompt).toContain("cannot see the picture");
    expect(prompt).toContain("The user asks: What next?");
  });

  it("shows the frame to the image model", async () => {
    vi.mocked(invokeLLM).mockResolvedValue(answer('{"seen":"A pan","reply":"That smells good already."}'));
    await expect(watchWithMaya({ at: 1, moments: [], frame })).resolves.toEqual({ seen: "A pan", reply: "That smells good already.", sawFrame: true });
    expect(invokeLLM).toHaveBeenCalledWith(expect.objectContaining({ model: GROQ_VISION_MODEL, reasoningEffort: "none" }));
  });

  it("answers a question from the notes when the image model is over its limit", async () => {
    vi.mocked(invokeLLM).mockRejectedValueOnce(new Error("429")).mockResolvedValueOnce(answer('{"seen":"made up","reply":"I only caught the sound."}'));
    await expect(watchWithMaya({ at: 1, moments: [], frame, question: "What is it?" })).resolves.toEqual({ seen: "", reply: "I only caught the sound.", sawFrame: false });
    expect(vi.mocked(invokeLLM).mock.calls[1][0].model).toBeUndefined();
  });

  it("stays quiet instead of remarking on a picture it could not see", async () => {
    vi.mocked(invokeLLM).mockRejectedValue(new Error("429"));
    await expect(watchWithMaya({ at: 1, moments: [], frame })).rejects.toThrow("429");
    expect(invokeLLM).toHaveBeenCalledTimes(1);
  });

  it("rejects an empty reply", () => { expect(() => parseWatchReply('{"seen":"x"}')).toThrow("empty"); });
});
