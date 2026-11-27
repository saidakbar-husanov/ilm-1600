// Accounts: sign up, sign in, sessions. Passwords use scrypt with a per-user salt;
// session tokens are random 256-bit values stored only as SHA-256 hashes.
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import type { Db, UserRow } from './db';

export const SESSION_TTL = 30 * 24 * 3600 * 1000;
const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export interface PublicUser { id: string; username: string; displayName: string; email: string | null; createdAt: number; mustChangePassword?: boolean; role?: string }
export const publicUser = (u: UserRow): PublicUser => ({
  id: u.id, username: u.username, displayName: u.display_name, email: u.email, createdAt: u.created_at,
  ...(u.must_change_password ? { mustChangePassword: true } : {}),
  ...(u.role && u.role !== 'player' ? { role: u.role } : {}),
});

export function hashPassword(password: string, salt: string): Promise<string> {
  return new Promise((resolve, reject) => scrypt(password.normalize('NFKC'), salt, 64, SCRYPT, (err, key) => (err ? reject(err) : resolve(key.toString('hex')))));
}
export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

export type AuthResult = { ok: true; user: PublicUser; token: string } | { ok: false; status: number; error: string; field?: string };

export function validateSignup(b: { username?: unknown; password?: unknown; displayName?: unknown; email?: unknown }): { error: string; field: string } | null {
  const username = typeof b.username === 'string' ? b.username.trim() : '';
  const password = typeof b.password === 'string' ? b.password : '';
  const displayName = typeof b.displayName === 'string' ? b.displayName.trim() : '';
  const email = typeof b.email === 'string' ? b.email.trim() : '';
  if (!/^[a-zA-Z0-9_.]{3,24}$/.test(username)) return { field: 'username', error: 'Username: 3–24 letters, numbers, dots or underscores.' };
  if (password.length < 8) return { field: 'password', error: 'Password: at least 8 characters.' };
  if (password.length > 128) return { field: 'password', error: 'Password: at most 128 characters.' };
  if (password.toLowerCase() === username.toLowerCase()) return { field: 'password', error: 'Password must be different from your username.' };
  if (!displayName || displayName.length > 40) return { field: 'displayName', error: 'Name: 1–40 characters.' };
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { field: 'email', error: 'That email address does not look right.' };
  return null;
}

export async function signUp(db: Db, b: { username: string; password: string; displayName: string; email?: string }, now: number): Promise<AuthResult> {
  const bad = validateSignup(b);
  if (bad) return { ok: false, status: 400, ...bad };
  const username = b.username.trim();
  const email = b.email?.trim() || null;
  if (db.userByName(username)) return { ok: false, status: 409, field: 'username', error: 'That username is taken.' };
  if (email && db.userByEmail(email)) return { ok: false, status: 409, field: 'email', error: 'An account with that email already exists.' };
  const salt = randomBytes(16).toString('hex');
  const user: UserRow = { id: `u_${randomUUID()}`, username, display_name: b.displayName.trim(), email, pass_hash: await hashPassword(b.password, salt), pass_salt: salt, created_at: now, last_login: now, role: 'player', status: 'active', must_change_password: 0, temp_expires: null, is_test: 0 };
  try {
    db.createUser(user);
  } catch {
    return { ok: false, status: 409, field: 'username', error: 'That username is taken.' };
  }
  return { ok: true, user: publicUser(user), token: newSession(db, user.id, now) };
}

const DUMMY_SALT = randomBytes(16).toString('hex');
export async function signIn(db: Db, b: { username?: unknown; password?: unknown }, now: number): Promise<AuthResult> {
  const login = typeof b.username === 'string' ? b.username.trim() : '';
  const password = typeof b.password === 'string' ? b.password : '';
  const user = login.includes('@') ? db.userByEmail(login) : db.userByName(login);
  // Hash even when the user doesn't exist, so timing doesn't reveal which usernames are real.
  const hash = await hashPassword(password, user?.pass_salt ?? DUMMY_SALT);
  if (!user || !timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(user.pass_hash, 'hex'))) {
    return { ok: false, status: 401, error: 'Wrong username or password.' };
  }
  if (user.status === 'suspended') return { ok: false, status: 403, error: 'This account is suspended. Ask your teacher or the Ilm 1600 team.' };
  if (user.must_change_password && user.temp_expires && user.temp_expires < now) return { ok: false, status: 403, error: 'This temporary password has expired. Ask staff for a new one.' };
  db.touchLogin(user.id, now);
  return { ok: true, user: publicUser(user), token: newSession(db, user.id, now) };
}

export function newSession(db: Db, userId: string, now: number): string {
  const token = randomBytes(32).toString('base64url');
  db.createSession(sha256(token), userId, now, SESSION_TTL);
  return token;
}

export function userForToken(db: Db, token: string | undefined, now: number): UserRow | undefined {
  if (!token || token.length < 20 || token.length > 100) return undefined;
  const s = db.session(sha256(token));
  if (!s || s.expires_at < now) return undefined;
  const u = db.userById(s.user_id);
  return u && u.status !== 'suspended' ? u : undefined;
}

/** Simple fixed-window rate limiter (per process). */
export class RateLimiter {
  private hits = new Map<string, { n: number; start: number }>();
  constructor(private max: number, private windowMs: number) {}
  allow(key: string, now: number): boolean {
    const h = this.hits.get(key);
    if (!h || now - h.start > this.windowMs) { this.hits.set(key, { n: 1, start: now }); return true; }
    h.n++;
    if (this.hits.size > 50_000) this.hits.clear();
    return h.n <= this.max;
  }
  reset(key: string) { this.hits.delete(key); }
}


/** Sets a new password. `temporary` makes it single-use: it expires and must be changed at next sign-in. */
export async function setPassword(db: Db, userId: string, password: string, opts: { temporary?: boolean; ttlMs?: number; now: number }) {
  const salt = randomBytes(16).toString('hex');
  db.setPassword(userId, await hashPassword(password, salt), salt, !!opts.temporary, opts.temporary ? opts.now + (opts.ttlMs ?? 24 * 3600 * 1000) : null);
  db.dropSessions(userId);
}

/** Password rules shared by sign-up, password change and staff setup. */
export function passwordProblem(password: unknown, username?: string): string | null {
  if (typeof password !== 'string' || password.length < 8) return 'Use at least 8 characters.';
  if (password.length > 128) return 'Use at most 128 characters.';
  if (username && password.toLowerCase() === username.toLowerCase()) return 'The password can’t be the same as the username.';
  return null;
}

/** A readable one-time password, e.g. "tulip-river-4821". */
export function temporaryPassword(): string {
  const words = ['apple', 'river', 'tulip', 'cedar', 'falcon', 'amber', 'silk', 'harbor', 'meadow', 'comet', 'lotus', 'orbit', 'pine', 'saffron', 'willow', 'zephyr'];
  const b = randomBytes(4);
  return `${words[b[0] % words.length]}-${words[b[1] % words.length]}-${1000 + (b.readUInt16BE(2) % 9000)}`;
}
