import type { Express } from "express";
import { isLocalStorageMode, localMediaRoot } from "../localStore";
import { storageGetSignedUrl } from "../storage";
import { sdk } from "./sdk";

/** Media keys are written as maya/<userId>/..., so only that user's own prefix is readable. */
export function isOwnMediaKey(key: string, userId: number) {
  return key.startsWith(`maya/${userId}/`) && !key.includes("\\") && !key.split("/").some((part) => part === "." || part === "..");
}

export function registerStorageProxy(app: Express) {
  app.get("/manus-storage/*", async (req, res) => {
    const key = (req.params as Record<string, string>)[0];
    if (!key) {
      res.status(400).send("Missing storage key");
      return;
    }

    const user = await sdk.authenticateRequest(req).catch(() => null);
    if (!user) {
      res.status(401).send("Sign in to open this media");
      return;
    }
    if (!isOwnMediaKey(key, user.id)) {
      res.status(404).send("Media not found");
      return;
    }

    if (isLocalStorageMode()) {
      res.set("Cache-Control", "no-store");
      res.sendFile(key, { root: localMediaRoot(), cacheControl: false }, (error) => {
        if (error && !res.headersSent) res.status(404).send("Media not found");
      });
      return;
    }

    try {
      const signedUrl = await storageGetSignedUrl(key);
      res.set("Cache-Control", "no-store");
      res.redirect(307, signedUrl);
    } catch (err) {
      console.error("[StorageProxy] failed:", err);
      res.status(502).send("Storage proxy error");
    }
  });
}
