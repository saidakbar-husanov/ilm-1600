// Ilm 1600 database: SQLite built into Node (node:sqlite, Node 22.5+). One file, no extra service.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export interface UserRow { id: string; username: string; display_name: string; email: string | null; pass_hash: string; pass_salt: string; created_at: number; last_login: number | null }

export function openDb(file: string) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      display_name TEXT NOT NULL,
      email TEXT UNIQUE COLLATE NOCASE,
      pass_hash TEXT NOT NULL,
      pass_salt TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      last_login INTEGER
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
    CREATE TABLE IF NOT EXISTS progress (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      state TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);
  const q = {
    insertUser: db.prepare('INSERT INTO users (id, username, display_name, email, pass_hash, pass_salt, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'),
    userByName: db.prepare('SELECT * FROM users WHERE username = ?'),
    userByEmail: db.prepare('SELECT * FROM users WHERE email = ?'),
    userById: db.prepare('SELECT * FROM users WHERE id = ?'),
    touchLogin: db.prepare('UPDATE users SET last_login = ? WHERE id = ?'),
    deleteUser: db.prepare('DELETE FROM users WHERE id = ?'),
    insertSession: db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)'),
    session: db.prepare('SELECT s.user_id, s.expires_at FROM sessions s WHERE s.token_hash = ?'),
    deleteSession: db.prepare('DELETE FROM sessions WHERE token_hash = ?'),
    purgeSessions: db.prepare('DELETE FROM sessions WHERE expires_at < ?'),
    getState: db.prepare('SELECT state FROM progress WHERE user_id = ?'),
    putState: db.prepare('INSERT INTO progress (user_id, state, updated_at) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET state = excluded.state, updated_at = excluded.updated_at'),
    countUsers: db.prepare('SELECT COUNT(*) AS n FROM users'),
  };
  return {
    db,
    createUser(u: Omit<UserRow, 'last_login'>) { q.insertUser.run(u.id, u.username, u.display_name, u.email, u.pass_hash, u.pass_salt, u.created_at); },
    userByName: (name: string) => q.userByName.get(name) as UserRow | undefined,
    userByEmail: (email: string) => q.userByEmail.get(email) as UserRow | undefined,
    userById: (id: string) => q.userById.get(id) as UserRow | undefined,
    touchLogin: (id: string, at: number) => { q.touchLogin.run(at, id); },
    deleteUser: (id: string) => { q.deleteUser.run(id); },
    createSession: (hash: string, userId: string, now: number, ttl: number) => { q.insertSession.run(hash, userId, now, now + ttl); },
    session: (hash: string) => q.session.get(hash) as { user_id: string; expires_at: number } | undefined,
    deleteSession: (hash: string) => { q.deleteSession.run(hash); },
    purgeSessions: (now: number) => { q.purgeSessions.run(now); },
    getState: (userId: string) => (q.getState.get(userId) as { state: string } | undefined)?.state,
    putState: (userId: string, state: string, now: number) => { q.putState.run(userId, state, now); },
    countUsers: () => (q.countUsers.get() as { n: number }).n,
    close: () => db.close(),
  };
}

export type Db = ReturnType<typeof openDb>;
