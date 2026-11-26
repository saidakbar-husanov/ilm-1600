import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server/server';

const dir = mkdtempSync(join(tmpdir(), 'ilm-'));
writeFileSync(join(dir, 'index.html'), '<!doctype html><title>Ilm 1600</title>');
const { server } = createApp({ dbFile: join(dir, 'test.db'), staticDir: dir });
await new Promise<void>((r) => server.listen(0, r));
const base = `http://localhost:${(server.address() as { port: number }).port}`;
test.after(() => server.close());

function client() {
  let cookie = '';
  const go = async (path: string, body?: unknown, extra: Record<string, string> = {}) => {
    const r = await fetch(base + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { ...(body !== undefined ? { 'content-type': 'application/json', 'x-ilm': '1' } : {}), ...(cookie ? { cookie } : {}), ...extra },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = r.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return { status: r.status, json: (await r.json().catch(() => null)) as Record<string, any>, setCookie: set };
  };
  return { go, get cookie() { return cookie; } };
}

test('sign up, sign in, sessions and account isolation', async () => {
  const a = client();
  const bad = await a.go('/api/auth/signup', { username: 'x', password: 'short', displayName: '' });
  assert.equal(bad.status, 400);
  assert.equal(bad.json.field, 'username');
  const up = await a.go('/api/auth/signup', { username: 'ruxshona_07', password: 'correct horse 1', displayName: 'Ruxshona', language: 'ru', timeZone: 'Asia/Tashkent' });
  assert.equal(up.status, 201);
  assert.match(up.setCookie!, /HttpOnly/);
  assert.match(up.setCookie!, /SameSite=Lax/);
  assert.equal(up.json.token, undefined, 'web clients never receive the raw token');
  const dup = await client().go('/api/auth/signup', { username: 'RUXSHONA_07', password: 'another pass 2', displayName: 'X' });
  assert.equal(dup.status, 409, 'usernames are case-insensitive');
  const me = await a.go('/api/auth/me');
  assert.equal(me.json.user.username, 'ruxshona_07');
  const st = await a.go('/api/journey/state');
  assert.equal(st.json.language, 'ru');
  assert.equal(st.json.timeZone, 'Asia/Tashkent');

  // Scoring happens on the server; a retried submission is not rewarded twice.
  await a.go('/api/journey/action', { action: { type: 'startMission', missionId: 'tk-sig', runId: 'run-1' } });
  const submit = { action: { type: 'submitAnswer', attemptId: 'run-1:q-tk-m-01', runId: 'run-1', stepId: 'q-tk-m-01', qid: 'tk-m-01', response: 'B' } };
  const [r1, r2] = await Promise.all([a.go('/api/journey/action', submit), a.go('/api/journey/action', submit)]);
  assert.equal(r1.json.result.feedback.attempt.xp + r2.json.result.feedback.attempt.xp, 20, 'same stored result twice');
  assert.equal((await a.go('/api/journey/state')).json.xp, 10);

  // A second student sees only their own progress.
  const b = client();
  await b.go('/api/auth/signup', { username: 'sanjar', password: 'a different pass', displayName: 'Sanjar' });
  assert.equal((await b.go('/api/journey/state')).json.xp, 0);

  // Sign out, then sign in again (by username, case-insensitive).
  await a.go('/api/auth/signout', {});
  assert.equal((await a.go('/api/auth/me')).status, 401);
  assert.equal((await a.go('/api/auth/signin', { username: 'Ruxshona_07', password: 'wrong password' })).status, 401);
  const inOk = await a.go('/api/auth/signin', { username: 'Ruxshona_07', password: 'correct horse 1' });
  assert.equal(inOk.status, 200);
  assert.equal((await a.go('/api/journey/state')).json.xp, 10, 'progress survives sign-out');
});

test('security guards: request header, unknown actions, rate limits, settings validation', async () => {
  const c = client();
  await c.go('/api/auth/signup', { username: 'madina', password: 'madina pass 123', displayName: 'Madina' });
  const noHeader = await fetch(`${base}/api/journey/action`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: c.cookie }, body: '{}' });
  assert.equal(noHeader.status, 403, 'cross-site style POST without the custom header is refused');
  assert.equal((await c.go('/api/journey/action', { action: { type: 'grantXp', xp: 9999 } })).status, 400);
  assert.equal((await c.go('/api/journey/action', { action: { type: 'setSettings', patch: { avatar: 'javascript:alert(1)' } } })).json.result.ok, false);
  const s = await c.go('/api/journey/action', { action: { type: 'setSettings', patch: { character: 'madina', xp: 5000 } } });
  assert.equal(s.json.state.settings.character, 'madina');
  assert.equal(s.json.state.xp, 0, 'only known settings are applied');
  const qs = (await c.go('/api/journey/questions')).json as unknown as Record<string, unknown>[];
  assert.ok(qs.every((q) => !('answer' in q) && !('explanation' in q)));
  const att = client();
  let last = 0;
  for (let i = 0; i < 12; i++) last = (await att.go('/api/auth/signin', { username: 'madina', password: `guess-${i}-xxxx` })).status;
  assert.equal(last, 429, 'password guessing is rate-limited');
  // A faked X-Forwarded-For on every guess still hits the per-username limit.
  const spoof = client();
  const codes: number[] = [];
  for (let i = 0; i < 32; i++) codes.push((await spoof.go('/api/auth/signin', { username: 'ruxshona', password: `guess-${i}-xxxx` }, { 'x-forwarded-for': `10.9.${i}.1` })).status);
  assert.ok(codes.slice(0, 30).every((c) => c === 401) && codes.slice(30).every((c) => c === 429), `rotating forwarded addresses can't bypass the account limit: ${codes.join(',')}`);
  assert.equal((await client().go('/api/journey/state')).status, 401);
  const page = await fetch(`${base}/some/deep/link`);
  assert.equal(page.status, 200, 'app routes fall back to index.html');
  assert.match(page.headers.get('content-security-policy') ?? '', /default-src 'self'/);
});
