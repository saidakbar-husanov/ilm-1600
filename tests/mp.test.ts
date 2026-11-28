// Multiplayer server rules: membership, removal, hidden answers, team gates and the coin ledger.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server/server';

const dir = mkdtempSync(join(tmpdir(), 'ilm-mp-'));
writeFileSync(join(dir, 'index.html'), '<!doctype html><title>Ilm 1600</title>');
const { server } = createApp({ dbFile: join(dir, 'mp.db'), staticDir: dir, setupCode: 'mp-unit-setup-1234', quiet: true } as never);
await new Promise<void>((r) => server.listen(0, r));
const port = (server.address() as { port: number }).port;
const base = `http://127.0.0.1:${port}`;
const sockets: WebSocket[] = [];
test.after(() => { for (const s of sockets) s.close(); server.close(); setTimeout(() => process.exit(process.exitCode ?? 0), 200).unref(); });

type J = Record<string, any>;
function person(name: string) {
  let cookie = '';
  const go = async (path: string, body?: unknown, extra: Record<string, string> = {}): Promise<{ status: number; json: J }> => {
    const r = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'content-type': 'application/json', 'x-ilm': '1', ...(cookie ? { cookie } : {}), ...extra }, body: body === undefined ? undefined : JSON.stringify(body) });
    const set = r.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return { status: r.status, json: (await r.json().catch(() => ({}))) as J };
  };
  const inbox: J[] = [];
  let ws: WebSocket | null = null, rid = 0;
  const waitFor = async (pred: (m: J) => boolean, ms = 4000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) { const i = inbox.findIndex(pred); if (i >= 0) return inbox.splice(i, 1)[0]; await new Promise((r) => setTimeout(r, 15)); }
    throw new Error(`${name}: nothing matched in ${ms} ms`);
  };
  const connect = async (query = '') => {
    ws = new WebSocket(`ws://127.0.0.1:${port}/api/mp/ws${query}`, { headers: { cookie, origin: base } } as never);
    sockets.push(ws);
    ws.onmessage = (e) => inbox.push(JSON.parse(String(e.data)));
    await new Promise((r) => (ws!.onopen = r));
    await waitFor((m) => m.t === 'welcome');
  };
  const req = async (m: J) => { const id = `${name}-${++rid}`; ws!.send(JSON.stringify({ ...m, rid: id })); return waitFor((x) => x.t === 'ack' && x.rid === id); };
  return { name, go, connect, req, waitFor, inbox, get ws() { return ws; } };
}

const owner = person('owner');
const [ana, ben, cem] = ['ana', 'ben', 'cem'].map(person);
for (const p of [ana, ben, cem]) assert.equal((await p.go('/api/auth/signup', { username: p.name + '_mp', password: 'Team-play-2026', displayName: p.name[0].toUpperCase() + p.name.slice(1) })).status, 201);
await owner.go('/api/auth/signup', { username: 'owner_mp', password: 'Owner-pass-2026', displayName: 'Owner' });
assert.equal((await owner.go('/api/admin/setup', { code: 'mp-unit-setup-1234', username: 'owner_mp', password: 'Owner-pass-2026' })).status, 200);
for (const p of [ana, ben, cem]) await p.connect();

test('groups are private: only members read or post, and a removed member loses access at once', async () => {
  const g = await ana.go('/api/mp/groups', {});
  assert.equal(g.status, 200);
  assert.match(g.json.code, /^[A-Z0-9]{6}$/);
  assert.equal((await ben.go('/api/mp/join', { code: g.json.code.toLowerCase() })).status, 200, 'codes are case-insensitive');
  await ben.waitFor((m) => m.t === 'history');
  assert.ok((await ana.req({ t: 'chat', text: 'Salom! Привет! Hello' })).ok !== false);
  const live = await ben.waitFor((m) => m.t === 'chat' && m.msg.text === 'Salom! Привет! Hello');
  assert.equal(live.msg.name, 'Ana', 'messages carry the display name, never an email or id');
  assert.equal(JSON.stringify(live).includes('@'), false);

  // an outsider
  assert.equal((await cem.go(`/api/mp/groups/${g.json.groupId}/messages`)).status, 403);
  assert.ok((await cem.req({ t: 'chat', text: 'let me in', groupId: g.json.groupId })).error);
  assert.equal((await cem.go('/api/mp/join', { code: 'ZZZZZZ' })).status, 404);
  assert.equal(cem.inbox.some((m) => m.t === 'chat'), false, 'an outsider never receives the group’s messages');

  // only the host removes; removal revokes the live connection and the history
  const benId = (await ben.go('/api/auth/me')).json.user.id;
  assert.ok((await ben.req({ t: 'remove', userId: (await ana.go('/api/auth/me')).json.user.id })).error, 'a member cannot remove the host');
  assert.ok((await ana.req({ t: 'remove', userId: benId })).ok !== false);
  await ben.waitFor((m) => m.t === 'removed');
  assert.equal((await ben.go(`/api/mp/groups/${g.json.groupId}/messages`)).status, 403);
  assert.ok((await ben.req({ t: 'chat', text: 'still here?' })).error);
  await ana.req({ t: 'chat', text: 'after removal' });
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(ben.inbox.some((m) => m.t === 'chat' && m.msg?.text === 'after removal'), false);
  assert.equal((await ben.go('/api/mp/join', { code: g.json.code })).status, 404, 'a removed student cannot rejoin with the old code');
  const audit = await owner.go('/api/admin/audit?q=mp.member');
  assert.equal(audit.status, 200);
  assert.ok(JSON.stringify(audit.json).includes('mp.member.removed'), 'removal is audited');
});

test('the coin ledger is server-side and idempotent', async () => {
  const anaId = (await ana.go('/api/auth/me')).json.user.id;
  const cfg = (await owner.go('/api/admin/mp')).json.config;
  assert.equal(cfg.features.arena, false, 'optional activities start off');
  assert.equal((await ana.go('/api/mp/shop/buy', { itemId: 'blaster-splash', requestId: 'req-unit-0001' })).status, 403, 'switched-off features are refused');
  assert.equal((await owner.go('/api/admin/mp/config', { config: { ...cfg, features: { ...cfg.features, arena: true, rentals: true } } })).status, 200);
  assert.equal((await owner.go('/api/admin/mp/coins', { userId: anaId, delta: 30, reason: '' })).status, 400, 'a correction needs a reason');
  assert.equal((await owner.go('/api/admin/mp/coins', { userId: anaId, delta: 30, reason: 'unit test top-up' })).json.balance, 30);
  // the same purchase sent twice at once is charged once
  const buy = { itemId: 'blaster-splash', requestId: 'req-unit-0002' };
  const [b1, b2] = await Promise.all([ana.go('/api/mp/shop/buy', buy), ana.go('/api/mp/shop/buy', buy)]);
  assert.deepEqual([b1.status, b2.status], [200, 200]);
  const led = (await ana.go('/api/mp/ledger')).json;
  assert.equal(led.coins, 20);
  assert.equal(led.entries.filter((e: J) => e.kind === 'shop.buy').length, 1);
  assert.equal((await ana.go('/api/mp/shop/buy', { itemId: 'blaster-splash', requestId: 'req-unit-0003' })).status, 409, 'cannot buy what you own');
  assert.equal((await ana.go('/api/mp/shop/buy', { itemId: 'blaster-aurora', requestId: 'req-unit-0004' })).status, 402, 'cannot overspend');
  assert.equal((await ana.go('/api/mp/ledger')).json.coins, 20);
  // a rental sent twice is charged once; a second car is refused
  const rent = { carId: 'sedan', requestId: 'req-unit-0005', city: 'tashkent' };
  const [r1, r2] = await Promise.all([ana.go('/api/mp/shop/rent', rent), ana.go('/api/mp/shop/rent', rent)]);
  assert.deepEqual([r1.status, r2.status], [200, 200]);
  assert.equal((await ana.go('/api/mp/ledger')).json.coins, 5);
  assert.equal((await ana.go('/api/mp/shop/rent', { ...rent, requestId: 'req-unit-0006' })).status, 409);
  // a student cannot pay themselves through the action API or the admin API
  assert.equal((await ana.go('/api/admin/mp/coins', { userId: anaId, delta: 100, reason: 'free money' })).status, 403);
  assert.equal((await ana.go('/api/journey/action', { action: { type: 'awardCoins', amount: 100 } })).status, 400, 'there is no client action that grants coins');
  assert.equal((await ana.go('/api/mp/ledger')).json.coins, 5);
});

test('team missions: clients cannot forge co-op runs, and solve-together answers stay hidden until everyone has answered', async () => {
  const forged = await cem.go('/api/journey/action', { action: { type: 'startMission', missionId: 'tk-sig', runId: 'forged-1', steps: [{ kind: 'review', id: 'review' }], coop: { session: 'x', group: 'y', pattern: 'roles' } } });
  assert.equal(forged.json.result.ok, false, 'a client cannot choose its own mission steps');
  assert.equal(forged.json.state.runs['forged-1'], undefined);
  // a fresh group of Cem and Ben solving a skill quest together
  const g = await cem.go('/api/mp/groups', {});
  await ben.go('/api/mp/join', { code: g.json.code });
  await cem.req({ t: 'select', missionId: 'tk-quest-math', pattern: 'together' });
  await ben.req({ t: 'ready', ready: true });
  await cem.waitFor((m) => m.t === 'group' && m.group?.members?.length === 2 && m.group.members.every((x: J) => x.ready && x.eligible?.ok), 6000);
  const st = await cem.req({ t: 'start' });
  assert.equal(st.error, undefined, st.error);
  const sc = (await cem.go('/api/journey/state')).json, sb = (await ben.go('/api/journey/state')).json;
  const runC = sc.runs[sc.activeRunId], runB = sb.runs[sb.activeRunId];
  const step = runC.steps.find((s: J) => s.kind === 'question');
  assert.equal(step.together, true);
  assert.deepEqual(runB.steps.map((s: J) => s.qid ?? s.kind), runC.steps.map((s: J) => s.qid ?? s.kind), 'both get the same questions');
  // Cem locks in privately; Ben's view shows that Cem answered, but not what
  const q = (await owner.go(`/api/admin/questions/${step.qid}`)).json.draft;
  const sub = await cem.req({ t: 'tg.submit', stepId: step.id, response: q.answer.kind === 'choice' ? 'A' : '7' });
  assert.equal(sub.error, undefined, sub.error);
  const view = await ben.waitFor((m) => m.t === 'group' && m.group?.session?.together?.[step.id]?.submitted?.length === 1);
  assert.deepEqual(view.group.session.together[step.id].answers, {}, 'a teammate’s answer stays hidden before the reveal');
  assert.deepEqual(view.group.session.together[step.id].results, {});
  assert.equal((await cem.go('/api/journey/state')).json.attempts[`${runC.id}:${step.id}`], undefined, 'not graded before the reveal');
  // the team gate: nobody can finish the mission while the team is mid-way
  const done = await cem.go('/api/journey/action', { action: { type: 'completeMission', runId: runC.id } });
  assert.equal(done.json.result.ok, false, 'cannot complete ahead of the team');
  assert.equal(done.json.state.runs[runC.id].completedAt, undefined);
});

test('a car rental cut short by a server restart is closed and refunded once', async () => {
  const file = join(dir, 'restart.db');
  const boot = async () => { const a = createApp({ dbFile: file, staticDir: dir, setupCode: 'mp-restart-1234', quiet: true } as never); await new Promise<void>((r) => a.server.listen(0, r)); return { app: a, url: `http://127.0.0.1:${(a.server.address() as { port: number }).port}` }; };
  const jar: Record<string, string> = {};
  const go = async (url: string, who: string, path: string, body?: unknown) => {
    const r = await fetch(url + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'content-type': 'application/json', 'x-ilm': '1', cookie: jar[who] ?? '' }, body: body === undefined ? undefined : JSON.stringify(body) });
    const sc = r.headers.get('set-cookie'); if (sc) jar[who] = sc.split(';')[0];
    return { status: r.status, json: (await r.json().catch(() => ({}))) as J };
  };
  let s1 = await boot();
  await go(s1.url, 'o', '/api/auth/signup', { username: 'owner_rs', password: 'Owner-pass-2026', displayName: 'Owner' });
  await go(s1.url, 'o', '/api/admin/setup', { code: 'mp-restart-1234', username: 'owner_rs', password: 'Owner-pass-2026' });
  const cfg = (await go(s1.url, 'o', '/api/admin/mp')).json.config;
  await go(s1.url, 'o', '/api/admin/mp/config', { config: { ...cfg, features: { ...cfg.features, rentals: true } } });
  await go(s1.url, 'd', '/api/auth/signup', { username: 'driver_rs', password: 'Team-play-2026', displayName: 'Driver' });
  const id = (await go(s1.url, 'd', '/api/auth/me')).json.user.id;
  await go(s1.url, 'o', '/api/admin/mp/coins', { userId: id, delta: 20, reason: 'test' });
  assert.equal((await go(s1.url, 'd', '/api/mp/shop/rent', { carId: 'sedan', requestId: 'req-rs-0001', city: 'tashkent' })).status, 200);
  assert.equal((await go(s1.url, 'd', '/api/mp/ledger')).json.coins, 5);
  s1.app.server.close();
  for (let i = 0; i < 2; i++) {
    const s2 = await boot();
    const led = (await go(s2.url, 'd', '/api/mp/ledger')).json;
    assert.equal(led.coins, 20, 'the unused rental is paid back');
    assert.equal(led.entries.filter((e: J) => e.kind === 'shop.refund').length, 1, 'only once, however often the server restarts');
    s2.app.server.close();
    s1 = s2;
  }
  const s3 = await boot();
  assert.equal((await go(s3.url, 'd', '/api/mp/shop/rent', { carId: 'sedan', requestId: 'req-rs-0002', city: 'tashkent' })).status, 200, 'the student can rent again');
  s3.app.server.close();
});

test('a staff preview uses draft settings for that staff member only: free, unsaved and closed to students', async () => {
  const P = { 'x-ilm-preview': '1' };
  const live0 = (await owner.go('/api/admin/mp')).json.config;
  const draft = { ...live0, features: { ...live0.features, rentals: true, arena: true, course: true }, cars: live0.cars.map((c: J) => ({ ...c, price: 999 })), arena: { ...live0.arena, scoreLimit: 4 } };
  const pv = await owner.go('/api/admin/mp/preview', { config: draft });
  assert.equal(pv.status, 200);
  assert.equal(pv.json.url, '/?preview=1');
  assert.deepEqual((await owner.go('/api/admin/mp')).json.config, live0, 'previewing never changes the live settings');
  // A student cannot open a preview.
  assert.equal((await ana.go('/api/admin/mp/preview', { config: draft })).status, 403);
  await owner.connect('?preview=1');
  const coins0 = (await owner.go('/api/mp/ledger')).json.coins;
  const rent = await owner.go('/api/mp/shop/rent', { carId: 'sedan', requestId: 'req-preview-0001', city: 'tashkent' }, P);
  assert.equal(rent.status, 200, JSON.stringify(rent.json));
  const buy = await owner.go('/api/mp/shop/buy', { itemId: 'blaster-splash', requestId: 'req-preview-0002' }, P);
  assert.equal(buy.status, 200);
  const led = (await owner.go('/api/mp/ledger')).json;
  assert.equal(led.coins, coins0, 'a 999-coin rental and a blaster cost nothing in the preview');
  assert.equal(led.entries.filter((e: J) => e.kind === 'shop.rent' || e.kind === 'shop.buy').length, 0, 'and leave no ledger entries');
  // Students still see the live settings: draft prices and switches don't reach them.
  const shopAna = (await ana.go('/api/mp/shop')).json;
  assert.ok(shopAna.cars.every((c: J) => c.price !== 999), 'students never see draft prices');
  if (!live0.features.rentals) assert.equal((await ana.go('/api/mp/shop/rent', { carId: 'sedan', requestId: 'req-preview-ana1', city: 'tashkent' })).status, 403, 'a feature on only in the draft stays off for students');
  // Journey actions in a preview run on a throw-away copy.
  const before = (await owner.go('/api/journey/state')).json.settings.textScale;
  const act = await owner.go('/api/journey/action', { action: { type: 'setSettings', patch: { textScale: before === 1.3 ? 1 : 1.3 } } }, P);
  assert.equal(act.status, 200);
  assert.notEqual((await owner.go('/api/journey/state', undefined, P)).json.settings.textScale, before, 'the preview sees its own change');
  assert.equal((await owner.go('/api/journey/state')).json.settings.textScale, before, 'the saved journey is untouched');
  // Groups: a preview can't join a student group, and students can't join a preview group.
  const sg = await ben.go('/api/mp/groups', {});
  assert.equal((await owner.go('/api/mp/join', { code: sg.json.code })).status, 403);
  const og = await owner.go('/api/mp/groups', {});
  assert.equal(og.status, 200);
  assert.equal((await cem.go('/api/mp/join', { code: og.json.code })).status, 403);
  owner.ws!.close();
});
