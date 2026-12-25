import { createHash } from "crypto";
import type { Express, Request, Response } from "express";
import { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";
import * as db from "../db";
import { isLocalStorageMode } from "../localStore";
import { getSupabaseServerClient } from "../supabaseConfig";
import { getSessionCookieOptions } from "./cookies";
import { sdk } from "./sdk";

export function normalizeEmail(value: unknown) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

export function displayNameForEmail(email: string) {
  return email.split("@")[0]?.replace(/[._-]+/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase()) || "Friend";
}

function publicOrigin(req: { protocol: string; get(name: string): string | undefined }) {
  const host = req.get("host");
  if (!host) throw new Error("Maya could not determine the verification return address.");
  return `${req.protocol}://${host}`;
}

/** Express 4 does not catch async rejections; without this one failed request would stop the server. */
function safely(handler: (req: Request, res: Response) => Promise<void>) {
  return async (req: Request, res: Response) => {
    try {
      await handler(req, res);
    } catch (error) {
      console.error("[EmailAuth] failed:", error);
      if (!res.headersSent) res.status(500).json({ error: "Sign-in is unavailable right now. Please try again shortly." });
    }
  };
}

async function startSession(req: Request, res: Response, openId: string, name: string, email: string) {
  await db.upsertUser({ openId, name, email, loginMethod: "email", lastSignedIn: new Date() });
  const token = await sdk.createEmailSessionToken(openId, name);
  res.cookie(COOKIE_NAME, token, { ...getSessionCookieOptions(req), maxAge: ONE_YEAR_MS });
}

export function registerEmailAuthRoutes(app: Express) {
  app.post("/api/auth/request-email-verification", safely(async (req, res) => {
    const email = normalizeEmail(req.body?.email);
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      res.status(400).json({ error: "Enter a valid email address." });
      return;
    }

    // Local mode has no email service. The server only listens on this computer, so the address just names the profile.
    if (isLocalStorageMode()) {
      const openId = `local-${createHash("sha256").update(email).digest("hex").slice(0, 32)}`;
      await startSession(req, res, openId, displayNameForEmail(email), email);
      res.json({ success: true, signedIn: true });
      return;
    }

    const { error } = await getSupabaseServerClient().auth.signInWithOtp({
      email,
      options: { shouldCreateUser: true, emailRedirectTo: publicOrigin(req) },
    });
    if (error) {
      res.status(400).json({ error: "Maya could not send that verification email. Please try again." });
      return;
    }
    res.json({ success: true });
  }));

  app.post("/api/auth/complete-email-verification", safely(async (req, res) => {
    const accessToken = typeof req.body?.accessToken === "string" ? req.body.accessToken : "";
    if (!accessToken) {
      res.status(400).json({ error: "The email verification link is incomplete." });
      return;
    }

    const { data, error } = await getSupabaseServerClient().auth.getUser(accessToken);
    const email = normalizeEmail(data.user?.email);
    if (error || !data.user || !email) {
      res.status(401).json({ error: "That verification link has expired. Request a new one." });
      return;
    }

    const name = typeof data.user.user_metadata?.full_name === "string" ? data.user.user_metadata.full_name : displayNameForEmail(email);
    await startSession(req, res, data.user.id, name, email);
    res.json({ success: true });
  }));
}
