import "dotenv/config";
import express from "express";
import { createServer } from "http";
import net from "net";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerEmailAuthRoutes } from "./emailAuth";
import { registerStorageProxy } from "./storageProxy";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { sdk } from "./sdk";
import { serveStatic, setupVite } from "./vite";
import { isLocalStorageMode } from "../localStore";
import { getSupabaseServerClient } from "../supabaseConfig";
import { HttpError } from "@shared/_core/errors";
import { createMessage, getOwnUserMessage, toggleMessageReaction } from "../db";
import { finalizeStreamedMayaReply, streamMayaReply } from "../mayaBrain";

function isPortAvailable(port: number): Promise<boolean> {
  return new Promise(resolve => {
    const server = net.createServer();
    server.listen(port, () => {
      server.close(() => resolve(true));
    });
    server.on("error", () => resolve(false));
  });
}

async function findAvailablePort(startPort: number = 3000): Promise<number> {
  for (let port = startPort; port < startPort + 20; port++) {
    if (await isPortAvailable(port)) {
      return port;
    }
  }
  throw new Error(`No available port found starting from ${startPort}`);
}

async function startServer() {
  const app = express();
  const server = createServer(app);
  // Render terminates TLS one hop in front of this process, so trust exactly that proxy.
  app.set("trust proxy", 1);
  // Configure body parser with larger size limit for file uploads
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));
  registerStorageProxy(app);
  registerEmailAuthRoutes(app);
  app.post("/api/maya/stream", async (req, res) => {
    let finished = false;
    const send = (event: string, payload: unknown) => res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
    res.on("close", () => { finished = true; });
    try {
      const user = await sdk.authenticateRequest(req);
      const content = typeof req.body?.content === "string" ? req.body.content.trim() : "";
      if (!content || content.length > 4000) {
        res.status(400).json({ error: "Message content must be between 1 and 4,000 characters." });
        return;
      }
      res.status(200).set({
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      });
      res.flushHeaders();
      // A retry reuses the message saved by the failed attempt instead of storing it twice.
      const retryMessageId = Number(req.body?.retryMessageId);
      const saved = Number.isSafeInteger(retryMessageId) && retryMessageId > 0 ? await getOwnUserMessage(user.id, retryMessageId) : undefined;
      const userMessage = saved?.content === content ? saved : await createMessage({ userId: user.id, role: "user", kind: "text", content });
      if (!userMessage) throw new Error("The message was not saved.");
      send("user", userMessage);
      const reply = await streamMayaReply(user.id, { content, kind: "text" }, (delta) => {
        if (!finished) send("delta", { delta });
      });
      const { mayaMessage, mediaMessage, reaction } = await finalizeStreamedMayaReply(user.id, content, reply);
      const alreadyReacted = reaction && userMessage.reactions?.includes(reaction);
      const reactions = reaction && !alreadyReacted ? await toggleMessageReaction(user.id, userMessage.id, reaction) : undefined;
      if (!finished) send("done", { mayaMessage, mediaMessage, reactions, userMessageId: userMessage.id });
    } catch (error) {
      const expected = error instanceof HttpError;
      if (!expected) console.error("[MayaStream] failed:", error);
      const message = expected ? error.message : "Maya could not reply just now. Please try again.";
      if (res.headersSent) send("error", { message }); else res.status(expected ? error.statusCode : 500).json({ error: message });
    } finally {
      if (!res.writableEnded) res.end();
    }
  });
  // tRPC API
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );
  // development mode uses Vite, production mode uses static files
  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const preferredPort = parseInt(process.env.PORT || "3000");
  const port = await findAvailablePort(preferredPort);

  if (port !== preferredPort) {
    console.log(`Port ${preferredPort} is busy, using port ${port} instead`);
  }

  // Local mode signs in without email verification, so it must not be reachable from other devices.
  server.listen(port, isLocalStorageMode() ? "localhost" : undefined, () => {
    console.log(`Server running on http://localhost:${port}/`);
    // Creating the local database takes several seconds the first time, so start now rather than at the first sign-in.
    if (isLocalStorageMode()) void getSupabaseServerClient().from("users").select("id").limit(1).then(({ error }) => console.log(error ? `Local database could not be opened: ${error.message}` : "Local database ready"));
  });
}

startServer().catch(console.error);
