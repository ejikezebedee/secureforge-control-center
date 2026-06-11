import bcrypt from "bcryptjs";
import type { CookieOptions, Request, Response, NextFunction } from "express";
import { nanoid } from "nanoid";

const sessions = new Map<string, { username: string; createdAt: number }>();
const cookieName = "secureforge_session";

const demoUser = process.env.ADMIN_USERNAME ?? "admin";
const demoPassword = process.env.ADMIN_PASSWORD ?? "change-this-demo-only-password";
const passwordHash = bcrypt.hashSync(demoPassword, 10);

const cookieOptions: CookieOptions = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.SECURE_COOKIE === "true",
  path: "/"
};

export function login(username: string, password: string): string | undefined {
  if (username !== demoUser) return undefined;
  if (!bcrypt.compareSync(password, passwordHash)) return undefined;
  const sessionId = nanoid();
  sessions.set(sessionId, { username, createdAt: Date.now() });
  return sessionId;
}

export function attachSession(res: Response, sessionId: string): void {
  res.cookie(cookieName, sessionId, cookieOptions);
}

export function logout(req: Request, res: Response): void {
  const sessionId = req.cookies?.[cookieName];
  if (sessionId) sessions.delete(sessionId);
  res.clearCookie(cookieName, cookieOptions);
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const sessionId = req.cookies?.[cookieName];
  if (!sessionId || !sessions.has(sessionId)) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }
  next();
}

export function actor(req: Request): string {
  const sessionId = req.cookies?.[cookieName];
  return sessions.get(sessionId)?.username ?? "system";
}
