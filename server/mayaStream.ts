import type { Express, Request, Response } from "express";
import { BadRequestError, HttpError } from "@shared/_core/errors";
import { AiConnectionError } from "./_core/llm";
import { sdk } from "./_core/sdk";
import { createMessage, getOwnUserMessage, toggleMessageReaction } from "./db";
import { buildMayaContext, finalizeStreamedMayaReply, getUserSettings, streamMayaReply } from "./mayaBrain";
import { learnInBackground } from "./mayaKnowledge";

/** Signs the user in and saves their message. A retry reuses the message saved by the failed attempt. */
async function openTurn(req: Request) {
  const user = await sdk.authenticateRequest(req);
  const content = typeof req.body?.content === "string" ? req.body.content.trim() : "";
  if (!content || content.length > 4000) throw BadRequestError("Message content must be between 1 and 4,000 characters.");
  return {
    user, content,
    save: async () => {
      const retryMessageId = Number(req.body?.retryMessageId);
      const saved = Number.isSafeInteger(retryMessageId) && retryMessageId > 0 ? await getOwnUserMessage(user.id, retryMessageId) : undefined;
      const message = saved?.content === content ? saved : await createMessage({ userId: user.id, role: "user", kind: "text", content });
      if (!message) throw new Error("The message was not saved.");
      return message;
    },
  };
}

type SavedMessage = NonNullable<Awaited<ReturnType<typeof getOwnUserMessage>>>;

async function closeTurn(userId: number, userMessage: SavedMessage, reply: string) {
  const { mayaMessage, mediaMessage, reaction, learns } = await finalizeStreamedMayaReply(userId, userMessage.content, reply);
  const alreadyReacted = reaction && userMessage.reactions?.includes(reaction);
  const reactions = reaction && !alreadyReacted ? await toggleMessageReaction(userId, userMessage.id, reaction) : undefined;
  return { learns, done: { mayaMessage, mediaMessage, reactions, userMessageId: userMessage.id } };
}

function describeError(error: unknown) {
  if (error instanceof HttpError) return { status: error.statusCode, message: error.message };
  if (error instanceof AiConnectionError) return { status: 502, message: error.message };
  console.error("[MayaStream] failed:", error);
  return { status: 500, message: "Maya could not reply just now. Please try again." };
}

export function registerMayaStream(app: Express) {
  app.post("/api/maya/stream", async (req: Request, res: Response) => {
    let finished = false;
    const send = (event: string, payload: unknown) => res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
    res.on("close", () => { finished = true; });
    try {
      const turn = await openTurn(req);
      res.status(200).set({
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      });
      res.flushHeaders();
      const userMessage = await turn.save();
      send("user", userMessage);
      const reply = await streamMayaReply(turn.user.id, { content: turn.content, kind: "text" }, (delta) => { if (!finished) send("delta", { delta }); });
      const { done, learns } = await closeTurn(turn.user.id, userMessage, reply);
      if (!finished) send("done", done);
      if (learns) void learnInBackground(turn.user.id, turn.content);
    } catch (error) {
      const { status, message } = describeError(error);
      if (res.headersSent) send("error", { message }); else res.status(status).json({ error: message });
    } finally {
      if (!res.writableEnded) res.end();
    }
  });

  // A model on the user's own computer is called by their browser, so these two steps wrap around that call.
  const step = (run: (req: Request) => Promise<unknown>) => async (req: Request, res: Response) => {
    try { res.json(await run(req)); } catch (error) {
      const { status, message } = describeError(error);
      res.status(status).json({ error: message });
    }
  };
  app.post("/api/maya/prepare", step(async (req) => {
    const turn = await openTurn(req);
    const userMessage = await turn.save();
    return { userMessage, messages: await buildMayaContext(turn.user.id, { content: turn.content, kind: "text" }, await getUserSettings(turn.user.id)) };
  }));
  app.post("/api/maya/complete", step(async (req) => {
    const user = await sdk.authenticateRequest(req);
    const reply = typeof req.body?.reply === "string" ? req.body.reply.trim() : "";
    if (!reply || reply.length > 40_000) throw BadRequestError("The model’s answer was empty or too long.");
    const messageId = Number(req.body?.userMessageId);
    const userMessage = Number.isSafeInteger(messageId) ? await getOwnUserMessage(user.id, messageId) : undefined;
    if (!userMessage) throw BadRequestError("That message is not available.");
    const { done, learns } = await closeTurn(user.id, userMessage, reply);
    return { ...done, learns };
  }));
}
