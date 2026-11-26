// Ilm 1600 server: serves the game, owns the database, accounts and scoring.
//   npm run build && npm start         → http://localhost:8080
// Environment:
//   PORT (8080) · DB_FILE (data/ilm1600.db) · STATIC_DIR (dist/ilm1600)
//   SECURE_COOKIES=1 behind HTTPS · DEFAULT_TZ (Asia/Tashkent)
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { buildBank } from '../src/content/bank';
import { MISSIONS } from '../src/content/cities';
import { applyAction, createInitialState, normalizeState, type Action } from '../src/engine/game';
import { isValidTimeZone } from '../src/engine/rules';
import { toPublic, type PlayerState } from '../src/engine/types';
import { publicUser, RateLimiter, sha256, signIn, signUp, userForToken, SESSION_TTL } from './auth';
import { openDb, type Db } from './db';

const bank = buildBank();
const PUBLIC_QUESTIONS = JSON.stringify(bank.all.map(toPublic));
const ALLOWED = new Set(['setLanguage', 'setSettings', 'setTimeZone', 'setLocation', 'markOnboarding', 'startMission', 'saveStep', 'revealSolution', 'submitAnswer', 'reviewMistake', 'completeMission', 'abandonMission', 'vocabAnswer', 'startTrial', 'submitTrialAnswer', 'finishTrial']);
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon' };

export interface ServerOptions { dbFile?: string; staticDir?: string; secureCookies?: boolean; defaultTz?: string }

export function createApp(opts: ServerOptions = {}) {
  const db: Db = openDb(opts.dbFile ?? process.env.DB_FILE ?? join(process.cwd(), 'data', 'ilm1600.db'));
  const staticDir = resolve(opts.staticDir ?? process.env.STATIC_DIR ?? join(process.cwd(), 'dist', 'ilm1600'));
  const secure = opts.secureCookies ?? process.env.SECURE_COOKIES === '1';
  const defaultTz = opts.defaultTz ?? process.env.DEFAULT_TZ ?? 'Asia/Tashkent';
  // Per network + username: stops one device guessing passwords.
  const signInLimit = new RateLimiter(10, 15 * 60 * 1000);
  // Per username alone: a forwarded address can be faked, a username can't.
  const accountLimit = new RateLimiter(30, 15 * 60 * 1000);
  // Per network: generous, because a whole classroom shares one school address.
  const signUpLimit = new RateLimiter(200, 60 * 60 * 1000);
  const actionLimit = new RateLimiter(600, 60 * 1000);
  // One queue per student so actions always apply in order.
  const queues = new Map<string, Promise<unknown>>();
  const serial = <T,>(key: string, fn: () => Promise<T> | T): Promise<T> => {
    const next = (queues.get(key) ?? Promise.resolve()).then(fn, fn);
    queues.set(key, next.catch(() => undefined));
    return next;
  };
  setInterval(() => db.purgeSessions(Date.now()), 3600_000).unref();

  const loadState = (userId: string, now: number, tz?: string): PlayerState => {
    const raw = db.getState(userId);
    const s = raw ? normalizeState(JSON.parse(raw), now) : null;
    return s ?? createInitialState(userId, now, tz && isValidTimeZone(tz) ? tz : defaultTz);
  };

  const headers = (extra: Record<string, string> = {}) => ({
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'same-origin',
    'x-frame-options': 'SAMEORIGIN',
    ...extra,
  });
  const json = (res: ServerResponse, code: number, body: unknown, extra: Record<string, string> = {}) => {
    res.writeHead(code, headers({ 'content-type': 'application/json', 'cache-control': 'no-store', ...extra }));
    res.end(JSON.stringify(body));
  };
  const cookie = (token: string, maxAgeMs: number) => `ilm_session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(maxAgeMs / 1000)}${secure ? '; Secure' : ''}`;
  const tokenOf = (req: IncomingMessage) => {
    const auth = req.headers.authorization;
    if (auth?.startsWith('Bearer ')) return auth.slice(7).trim();
    const m = /(?:^|;\s*)ilm_session=([^;]+)/.exec(req.headers.cookie ?? '');
    return m?.[1];
  };
  const ipOf = (req: IncomingMessage) => (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0].trim() || req.socket.remoteAddress || '?';
  async function body(req: IncomingMessage): Promise<Record<string, unknown>> {
    let raw = '';
    for await (const chunk of req) { raw += chunk; if (raw.length > 64_000) throw Object.assign(new Error('Request too large'), { status: 413 }); }
    try { return raw ? JSON.parse(raw) : {}; } catch { throw Object.assign(new Error('Invalid JSON'), { status: 400 }); }
  }

  async function api(req: IncomingMessage, res: ServerResponse, path: string) {
    const now = Date.now();
    if (req.method === 'POST') {
      // Cross-site request guard: browsers cannot add this header without CORS, which we never allow.
      if (req.headers['x-ilm'] !== '1') return json(res, 403, { error: 'Missing request header' });
    }
    if (path === '/api/health') return json(res, 200, { ok: true, app: 'Ilm 1600', users: db.countUsers(), questions: bank.all.length });
    if (path === '/api/journey/questions' && req.method === 'GET') {
      res.writeHead(200, headers({ 'content-type': 'application/json', 'cache-control': 'private, max-age=300' }));
      return res.end(PUBLIC_QUESTIONS);
    }
    if (path === '/api/auth/signup' && req.method === 'POST') {
      if (!signUpLimit.allow(ipOf(req), now)) return json(res, 429, { error: 'Too many sign-ups from this network. Try again later.' });
      const b = await body(req);
      const r = await signUp(db, { username: String(b.username ?? ''), password: String(b.password ?? ''), displayName: String(b.displayName ?? ''), email: b.email ? String(b.email) : undefined }, now);
      if (!r.ok) return json(res, r.status, { error: r.error, field: r.field });
      const state = createInitialState(r.user.id, now, typeof b.timeZone === 'string' && isValidTimeZone(b.timeZone) ? b.timeZone : defaultTz);
      if (b.language === 'ru' || b.language === 'uz') state.language = b.language;
      db.putState(r.user.id, JSON.stringify(state), now);
      return json(res, 201, { user: r.user, ...(req.headers['x-ilm-client'] === 'app' ? { token: r.token } : {}) }, { 'set-cookie': cookie(r.token, SESSION_TTL) });
    }
    if (path === '/api/auth/signin' && req.method === 'POST') {
      const b = await body(req);
      const name = String(b.username ?? '').trim().toLowerCase();
      const key = `${ipOf(req)}|${name}`;
      if (!signInLimit.allow(key, now) || !accountLimit.allow(name, now)) return json(res, 429, { error: 'Too many attempts. Wait 15 minutes and try again.' });
      const r = await signIn(db, b, now);
      if (!r.ok) return json(res, r.status, { error: r.error });
      signInLimit.reset(key);
      accountLimit.reset(name);
      return json(res, 200, { user: r.user, ...(req.headers['x-ilm-client'] === 'app' ? { token: r.token } : {}) }, { 'set-cookie': cookie(r.token, SESSION_TTL) });
    }
    if (path === '/api/auth/signout' && req.method === 'POST') {
      const t = tokenOf(req);
      if (t) db.deleteSession(sha256(t));
      return json(res, 200, { ok: true }, { 'set-cookie': cookie('', 0) });
    }
    const user = userForToken(db, tokenOf(req), now);
    if (!user) return json(res, 401, { error: 'Please sign in.' });
    if (path === '/api/auth/me') return json(res, 200, { user: publicUser(user) });
    if (path === '/api/auth/delete' && req.method === 'POST') {
      const b = await body(req);
      const check = await signIn(db, { username: user.username, password: b.password }, now);
      if (!check.ok) return json(res, 401, { error: 'Password is not correct.' });
      db.deleteUser(user.id);
      return json(res, 200, { ok: true }, { 'set-cookie': cookie('', 0) });
    }
    if (path === '/api/journey/state' && req.method === 'GET') {
      return json(res, 200, await serial(user.id, () => loadState(user.id, now)));
    }
    if (path === '/api/journey/action' && req.method === 'POST') {
      if (!actionLimit.allow(user.id, now)) return json(res, 429, { error: 'Slow down a little.' });
      const { action } = (await body(req)) as { action?: Action };
      if (!action || typeof action !== 'object' || !ALLOWED.has(action.type)) return json(res, 400, { error: 'Unknown action' });
      const out = await serial(user.id, () => {
        const s = loadState(user.id, Date.now());
        const r = applyAction(s, action, { bank, missions: MISSIONS, now: Date.now() });
        if (r.state !== s) db.putState(user.id, JSON.stringify(r.state), Date.now());
        return { state: r.state, result: r.result };
      });
      return json(res, 200, out);
    }
    return json(res, 404, { error: 'Not found' });
  }

  async function serveStatic(req: IncomingMessage, res: ServerResponse, path: string) {
    let rel = decodeURIComponent(path);
    if (rel.endsWith('/')) rel += 'index.html';
    let file = normalize(join(staticDir, rel));
    if (!file.startsWith(staticDir)) { res.writeHead(403).end(); return; }
    try {
      if (!(await stat(file)).isFile()) throw new Error('dir');
    } catch {
      if (extname(rel)) { res.writeHead(404, headers()).end('Not found'); return; }
      file = join(staticDir, 'index.html');
    }
    const data = await readFile(file);
    const isHtml = file.endsWith('.html');
    res.writeHead(200, headers({
      'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
      'cache-control': isHtml ? 'no-cache' : 'public, max-age=31536000, immutable',
      ...(isHtml ? { 'content-security-policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'self'" } : {}),
    }));
    res.end(req.method === 'HEAD' ? undefined : data);
  }

  const server = createServer(async (req, res) => {
    const path = new URL(req.url ?? '/', 'http://x').pathname;
    try {
      if (path.startsWith('/api/')) await api(req, res, path);
      else await serveStatic(req, res, path);
    } catch (e) {
      const status = (e as { status?: number }).status ?? 500;
      if (!res.headersSent) json(res, status, { error: status === 500 ? 'Server error' : (e as Error).message });
      if (status === 500) console.error(e);
    }
  });
  return { server, db };
}

const isMain = process.argv[1] && /server(\.ts|\.mjs)$/.test(process.argv[1]);
if (isMain) {
  const port = Number(process.env.PORT ?? 8080);
  const { server } = createApp();
  server.listen(port, () => console.log(`Ilm 1600 running at http://localhost:${port}`));
}
