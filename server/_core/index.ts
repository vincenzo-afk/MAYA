import "dotenv/config";
import express from "express";
import { createServer } from "http";
import net from "net";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerEmailAuthRoutes } from "./emailAuth";
import { registerStorageProxy } from "./storageProxy";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { serveStatic, setupVite } from "./vite";
import { isLocalStorageMode } from "../localStore";
import { getSupabaseServerClient } from "../supabaseConfig";
import { registerMayaStream } from "../mayaStream";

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
  registerMayaStream(app);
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
