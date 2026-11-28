// Ilm 1600 server: serves the game, owns the database, accounts and scoring.
//   npm run build && npm start         → http://localhost:8080
// Environment:
//   PORT (8080) · DB_FILE (data/ilm1600.db) · STATIC_DIR (dist/ilm1600)
//   SECURE_COOKIES=1 behind HTTPS · DEFAULT_TZ (Asia/Tashkent)
//   ILM_SETUP_CODE (optional): fixed first-Owner setup code instead of a random one printed at start.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { applyAction, createInitialState, normalizeState, type Action } from '../src/engine/game';
import { isValidTimeZone } from '../src/engine/rules';
import { toPublic, type PlayerState } from '../src/engine/types';
import { createAdmin, makeSetupCode } from './admin';
import { passwordProblem, publicUser, RateLimiter, setPassword, sha256, signIn, signUp, userForToken, SESSION_TTL } from './auth';
import { createContent } from './content';
import { createRules } from './rules';
import { openDb, type Db } from './db';
import { createMultiplayer } from './mp';

const ALLOWED = new Set(['setLanguage', 'setSettings', 'setTimeZone', 'setLocation', 'markOnboarding', 'startMission', 'saveStep', 'revealSolution', 'submitAnswer', 'reviewMistake', 'completeMission', 'abandonMission', 'vocabAnswer', 'startTrial', 'submitTrialAnswer', 'finishTrial']);
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon' };

export interface ServerOptions { dbFile?: string; staticDir?: string; secureCookies?: boolean; defaultTz?: string; mediaDir?: string; setupCode?: string; quiet?: boolean }

export function createApp(opts: ServerOptions = {}) {
  const dbFile = opts.dbFile ?? process.env.DB_FILE ?? join(process.cwd(), 'data', 'ilm1600.db');
  const db: Db = openDb(dbFile);
  // Questions, missions and releases live in the database; built-in content becomes release 1 on first start.
  const content = createContent(db.db);
  // Game rules: the newest version whose effective date has passed (the specification's defaults otherwise).
  const rules = createRules(db.db);
  // Uploaded question pictures live next to the database (on the persistent disk), not in the build.
  const mediaDir = resolve(opts.mediaDir ?? process.env.MEDIA_DIR ?? join(dbFile === ':memory:' ? join(process.cwd(), 'data') : dirname(dbFile), 'media'));
  let setupCode: string | null = db.countRole('owner') === 0 ? (opts.setupCode ?? process.env.ILM_SETUP_CODE ?? makeSetupCode()) : null;
  if (setupCode && !opts.quiet) console.log(`\n  Ilm 1600 admin setup — no Owner yet.\n  Open /admin and enter this one-time setup code: ${setupCode}\n`);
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

  /** Staff previews: in-memory copies of their journey that are thrown away. */
  const sandbox = new Map<string, PlayerState>();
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
  async function body(req: IncomingMessage, limit = 64_000): Promise<Record<string, unknown>> {
    let raw = '';
    for await (const chunk of req) { raw += chunk; if (raw.length > limit) throw Object.assign(new Error(limit > 64_000 ? 'This file is too large (25 MB at most). Split it into smaller files.' : 'Request too large'), { status: 413 }); }
    try { return raw ? JSON.parse(raw) : {}; } catch { throw Object.assign(new Error('Invalid JSON'), { status: 400 }); }
  }

  const clip = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : '');
  const admin = createAdmin({
    db, content, mediaDir, rules,
    loadState: (id) => loadState(id, Date.now()),
    saveState: (id, s) => db.putState(id, JSON.stringify(s), Date.now()),
    serial,
    setupCode: () => setupCode,
    clearSetupCode: () => { setupCode = null; },
    mp: () => mpRef,
  });
  // Groups, chat, co-op missions, coins, cars and the arena (live connections at /api/mp/ws).
  // eslint-disable-next-line prefer-const
  let mpRef: ReturnType<typeof createMultiplayer> | null = null;
  const mp = createMultiplayer({
    db, content, serial,
    loadState: (id, t) => loadState(id, t),
    saveState: (id, s, t) => db.putState(id, JSON.stringify(s), t),
    userForRequest: (req) => userForToken(db, tokenOf(req), Date.now()) ?? null,
  });
  mpRef = mp;
  /** Server-side journey events: reliable, and never written for previews or test accounts. */
  function logActionEvents(userId: string, isTest: boolean, action: Action, s: PlayerState, result: { ok: boolean; kind?: string }, before: { unlocks: number; completed: number }, t: number) {
    if (isTest || !result.ok) return;
    const ins = content.db.prepare('INSERT INTO events(at, user_id, kind, city, mission_id, release, device, lang, step, meta) VALUES(?,?,?,?,?,?,?,?,?,?)');
    const run = 'runId' in action && typeof action.runId === 'string' ? s.runs[action.runId] : undefined;
    const dev = s.settings.device === 'auto' ? null : s.settings.device;
    if (action.type === 'startMission' && run && !(result as { existing?: boolean }).existing) ins.run(t, userId, 'mission_start', run.city, run.missionId, run.release ?? content.live.id, dev, s.language, null, '{}');
    if (action.type === 'completeMission' && run?.completedAt === t) ins.run(t, userId, 'mission_complete', run.city, run.missionId, run.release ?? content.live.id, dev, s.language, null, '{}');
    if (s.unlocks.length > before.unlocks) for (const u of s.unlocks.slice(before.unlocks)) ins.run(t, userId, 'unlock', run?.city ?? s.location.city, run?.missionId ?? null, content.live.id, dev, s.language, null, JSON.stringify({ unlock: u }));
  }

  async function api(req: IncomingMessage, res: ServerResponse, path: string) {
    const now = Date.now();
    rules.refresh();
    if (req.method === 'POST') {
      // Cross-site request guard: browsers cannot add this header without CORS, which we never allow.
      if (req.headers['x-ilm'] !== '1') return json(res, 403, { error: 'Missing request header' });
    }
    if (path === '/api/health') return json(res, 200, { ok: true, app: 'Ilm 1600', users: db.countUsers(), questions: content.live.bank.all.length, release: content.live.id });
    if (path === '/api/journey/questions' && req.method === 'GET') {
      res.writeHead(200, headers({ 'content-type': 'application/json', 'cache-control': 'no-cache' }));
      return res.end(JSON.stringify(content.live.bank.all.map(toPublic)));
    }
    // Live content for the game: public questions (no keys) and missions. ?release=N serves the
    // release a student's mission started with, so an active session keeps its content.
    if (path === '/api/journey/content' && req.method === 'GET') {
      const want = Number(new URL(req.url ?? '', 'http://x').searchParams.get('release') ?? 0);
      let rel = content.live;
      if (want && want !== rel.id) { try { rel = content.buildRelease(want); } catch { return json(res, 404, { error: 'No such release' }); } }
      res.writeHead(200, headers({ 'content-type': 'application/json', 'cache-control': 'no-cache' }));
      // The live rules ride along, so levels and gates on screen match the server's.
      return res.end(`{"rules":${JSON.stringify(rules.current())},${rel.publicJson.slice(1)}`);
    }
    if (path.startsWith('/api/admin/')) {
      const u = userForToken(db, tokenOf(req), now);
      const b = req.method === 'POST' || req.method === 'PUT' ? await body(req, path.startsWith('/api/admin/import/') ? 25_000_000 : 1_000_000) : {};
      if (req.method === 'PUT' && req.headers['x-ilm'] !== '1') return json(res, 403, { error: 'Missing request header' });
      const r = await admin.handle(req.method ?? 'GET', path, new URL(req.url ?? '', 'http://x'), b, u, ipOf(req));
      return json(res, r.status, r.body, r.headers ?? {});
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
    if (path === '/api/auth/password' && req.method === 'POST') {
      const b = await body(req);
      const check = await signIn(db, { username: user.username, password: b.current }, now);
      if (!check.ok) return json(res, 401, { error: 'Your current password is not correct.', field: 'current' });
      const problem = passwordProblem(b.next, user.username);
      if (problem) return json(res, 400, { error: problem, field: 'next' });
      if (b.next === b.current) return json(res, 400, { error: 'Choose a password different from the temporary one.', field: 'next' });
      await setPassword(db, user.id, String(b.next), { now });
      const s = await signIn(db, { username: user.username, password: b.next }, now);
      if (!s.ok) return json(res, 500, { error: 'Server error' });
      content.audit({ id: user.id, name: user.username, role: user.role }, 'account.password-changed', { type: 'user', id: user.id });
      return json(res, 200, { user: s.user }, { 'set-cookie': cookie(s.token, SESSION_TTL) });
    }
    // After a temporary password, nothing else works until a new one is chosen.
    if (user.must_change_password) return json(res, 403, { error: 'Choose a new password to continue.', mustChangePassword: true });
    if (path === '/api/auth/delete' && req.method === 'POST') {
      const b = await body(req);
      const check = await signIn(db, { username: user.username, password: b.password }, now);
      if (!check.ok) return json(res, 401, { error: 'Password is not correct.' });
      db.deleteUser(user.id);
      return json(res, 200, { ok: true }, { 'set-cookie': cookie('', 0) });
    }
    // Staff preview (x-ilm-preview from an Admin or Owner): play against a copy of their state that is never saved.
    const preview = req.headers['x-ilm-preview'] === '1' && (user.role === 'admin' || user.role === 'owner');
    const stateFor = (t: number) => { if (!preview) return loadState(user.id, t); let sb = sandbox.get(user.id); if (!sb) sandbox.set(user.id, (sb = structuredClone(loadState(user.id, t)))); return structuredClone(sb); };
    if (path === '/api/journey/state' && req.method === 'GET') {
      return json(res, 200, await serial(user.id, () => stateFor(now)));
    }
    if (path === '/api/journey/action' && req.method === 'POST') {
      if (!actionLimit.allow(user.id, now)) return json(res, 429, { error: 'Slow down a little.' });
      const { action } = (await body(req)) as { action?: Action };
      if (!action || typeof action !== 'object' || !ALLOWED.has(action.type)) return json(res, 400, { error: 'Unknown action' });
      // Vocabulary progress only for words that are in the live release.
      if (action.type === 'vocabAnswer' && !content.live.vocab.some((v) => v.id === action.itemId)) return json(res, 400, { error: 'That word is not in the game.' });
      const out = await serial(user.id, () => {
        const t = Date.now();
        const s = stateFor(t);
        const before = { unlocks: s.unlocks.length, completed: s.completedMissions.length };
        // Team missions: shared questions go through the team, and nobody finishes before the team's results are in.
        const blocked = mp.checkAction(user.id, s, action);
        if (blocked) return { state: s, result: { ok: false as const, error: blocked } };
        // Graded against the release the mission run started with (see content.ctxFor).
        // Generated questions (the braking test) are graded with this student's own key.
        const r = applyAction(s, action, mp.gradeCtx(user.id, s, action, content.ctxFor(s, action as { type: string; runId?: string }, t)));
        if (preview) { sandbox.set(user.id, structuredClone(r.state)); return { state: r.state, result: r.result }; }
        if (r.state !== s) db.putState(user.id, JSON.stringify(r.state), t);
        logActionEvents(user.id, user.is_test === 1, action, r.state, r.result, before, t);
        // Ilm Coins for a finished mission (once per run; separate from XP and credit).
        const coins = mp.afterAction(user.id, r.state, action, r.result);
        if (coins && r.result.ok && r.result.kind === 'completed') r.result.complete.coins = coins;
        return { state: r.state, result: r.result };
      });
      return json(res, 200, out);
    }
    if (path.startsWith('/api/mp/')) {
      const b = req.method === 'POST' ? await body(req) : Object.fromEntries(new URL(req.url ?? '/', 'http://local').searchParams);
      const r = await mp.handle(req.method ?? 'GET', path, user, b, preview);
      if (r) return json(res, r.status, r.body);
    }
    // Journey analytics from the game: screens entered and asset problems. Missions are logged above.
    if (path === '/api/journey/event' && req.method === 'POST') {
      if (!actionLimit.allow(`ev:${user.id}`, now)) return json(res, 429, { error: 'Slow down a little.' });
      const b = await body(req);
      const kind = String(b.kind ?? '');
      if (!['city_enter', 'mission_view', 'asset_error', 'step_view'].includes(kind)) return json(res, 400, { error: 'Unknown event' });
      if (!user.is_test && user.role === 'player') {
        content.db.prepare('INSERT INTO events(at, user_id, kind, city, mission_id, release, device, lang, step, meta) VALUES(?,?,?,?,?,?,?,?,?,?)')
          .run(now, user.id, kind, clip(b.city, 20), clip(b.missionId, 80), content.live.id, clip(b.device, 10), clip(b.lang, 5), clip(b.step, 40), JSON.stringify({ detail: clip(b.detail, 300) }));
      }
      return json(res, 200, { ok: true });
    }
    // "Report an issue" from inside a mission. Captures exactly what the student saw.
    if (path === '/api/journey/report' && req.method === 'POST') {
      if (!actionLimit.allow(`rep:${user.id}`, now)) return json(res, 429, { error: 'Slow down a little.' });
      const b = await body(req);
      const kind = String(b.kind ?? '');
      if (!['wrong-answer', 'unclear-explanation', 'translation', 'broken-diagram', 'broken-3d', 'other'].includes(kind)) return json(res, 400, { error: 'Choose what kind of problem it is.' });
      const s = loadState(user.id, now);
      const run = typeof b.runId === 'string' ? s.runs[b.runId] : undefined;
      const qid = clip(b.questionId, 120);
      const release = run?.release ?? content.live.id;
      let version: number | null = null;
      if (qid) { try { version = content.snapshotOf(release).q[qid] ?? null; } catch { version = null; } }
      const groupKey = `${kind}|${qid || clip(b.missionId, 80) || 'general'}|${version ?? ''}`;
      const r = content.db.prepare(`INSERT INTO reports(at, user_id, kind, message, question_id, question_version, mission_id, run_id, step_id, step_index, city, lang, device, release, group_key)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(now, user.id, kind, clip(b.message, 1000), qid || null, version, run?.missionId ?? (clip(b.missionId, 80) || null), run?.id ?? null, clip(b.stepId, 80) || null,
        run ? run.stepIndex : null, run?.city ?? s.location.city, s.language, clip(b.device, 10), release, groupKey);
      return json(res, 200, { ok: true, id: Number(r.lastInsertRowid) });
    }
    return json(res, 404, { error: 'Not found' });
  }

  async function serveStatic(req: IncomingMessage, res: ServerResponse, path: string) {
    let rel = decodeURIComponent(path);
    // Uploaded question pictures (persistent disk).
    if (rel.startsWith('/media/')) {
      const name = rel.slice(7);
      if (!/^[a-f0-9]{8,40}\.(png|jpg|gif|webp|svg)$/.test(name)) { res.writeHead(404, headers()).end('Not found'); return; }
      try {
        const data = await readFile(join(mediaDir, name));
        res.writeHead(200, headers({ 'content-type': TYPES[extname(name)] ?? 'application/octet-stream', 'cache-control': 'public, max-age=31536000, immutable', ...(name.endsWith('.svg') ? { 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:" } : {}) }));
        res.end(req.method === 'HEAD' ? undefined : data);
      } catch { res.writeHead(404, headers()).end('Not found'); }
      return;
    }
    if (rel === '/admin') rel = '/admin/';
    if (rel.endsWith('/')) rel += 'index.html';
    let file = normalize(join(staticDir, rel));
    if (!file.startsWith(staticDir)) { res.writeHead(403).end(); return; }
    try {
      if (!(await stat(file)).isFile()) throw new Error('dir');
    } catch {
      if (extname(rel)) { res.writeHead(404, headers()).end('Not found'); return; }
      file = join(staticDir, rel.startsWith('/admin/') ? 'admin/index.html' : 'index.html');
    }
    const data = await readFile(file);
    const isHtml = file.endsWith('.html');
    res.writeHead(200, headers({
      'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
      'cache-control': isHtml ? 'no-cache' : 'public, max-age=31536000, immutable',
      ...(isHtml ? { 'content-security-policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'self'" } : {}),
      // Question pictures come from other systems: an SVG opened on its own can never run script here.
      ...(file.endsWith('.svg') ? { 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:" } : {}),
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
  server.on('upgrade', (req, socket, head) => {
    const path = new URL(req.url ?? '/', 'http://x').pathname;
    if (path === '/api/mp/ws') mp.onUpgrade(req, socket, head);
    else socket.destroy();
  });
  return { server, db, content, mp, setupCode: () => setupCode };
}

const isMain = process.argv[1] && /server(\.ts|\.mjs)$/.test(process.argv[1]);
if (isMain) {
  const port = Number(process.env.PORT ?? 8080);
  const { server } = createApp();
  server.listen(port, () => console.log(`Ilm 1600 running at http://localhost:${port}`));
}
