// A small RFC 6455 WebSocket server (text frames only), so the game needs no extra packages.
import { createHash } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_MESSAGE = 64 * 1024;

export interface WsConn {
  readonly id: number;
  send(obj: unknown): void;
  close(code?: number, reason?: string): void;
  onMessage(fn: (data: unknown) => void): void;
  onClose(fn: () => void): void;
  open: boolean;
}

let seq = 0;

/** Completes the handshake and returns a connection, or null after refusing the request. */
export function acceptWebSocket(req: IncomingMessage, socket: Duplex, head: Buffer): WsConn | null {
  const key = req.headers['sec-websocket-key'];
  if (req.headers.upgrade?.toLowerCase() !== 'websocket' || typeof key !== 'string' || req.headers['sec-websocket-version'] !== '13') {
    socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
    return null;
  }
  const accept = createHash('sha1').update(key + GUID).digest('base64');
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  const messageFns: ((d: unknown) => void)[] = [];
  const closeFns: (() => void)[] = [];
  let buf: Buffer = head && head.length ? Buffer.from(head) : Buffer.alloc(0);
  let fragments: Buffer[] = [];
  let lastSeen = Date.now();
  const conn: WsConn = {
    id: ++seq,
    open: true,
    send(obj) {
      if (!conn.open) return;
      const payload = Buffer.from(JSON.stringify(obj));
      socket.write(Buffer.concat([frameHeader(0x1, payload.length), payload]));
    },
    close(code = 1000, reason = '') {
      if (!conn.open) return;
      const r = Buffer.from(reason.slice(0, 100));
      const body = Buffer.alloc(2 + r.length);
      body.writeUInt16BE(code, 0);
      r.copy(body, 2);
      try { socket.write(Buffer.concat([frameHeader(0x8, body.length), body])); } catch { /* already gone */ }
      finish();
      setTimeout(() => socket.destroy(), 200);
    },
    onMessage(fn) { messageFns.push(fn); },
    onClose(fn) { closeFns.push(fn); },
  };
  const finish = () => {
    if (!conn.open) return;
    conn.open = false;
    clearInterval(ping);
    for (const fn of closeFns) { try { fn(); } catch { /* listener error */ } }
  };
  // Keep the connection alive through proxies; drop it if the client stops answering.
  const ping = setInterval(() => {
    if (Date.now() - lastSeen > 70_000) { socket.destroy(); return; }
    try { socket.write(frameHeader(0x9, 0)); } catch { /* closing */ }
  }, 25_000);
  socket.on('data', (chunk: Buffer) => {
    lastSeen = Date.now();
    buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
    for (;;) {
      if (buf.length < 2) return;
      const fin = (buf[0] & 0x80) !== 0, op = buf[0] & 0x0f, masked = (buf[1] & 0x80) !== 0;
      let len = buf[1] & 0x7f, off = 2;
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (buf.length < 10) return; const big = buf.readBigUInt64BE(2); if (big > BigInt(MAX_MESSAGE)) { conn.close(1009, 'Too big'); return; } len = Number(big); off = 10; }
      if (!masked) { conn.close(1002, 'Client frames must be masked'); return; }
      if (len > MAX_MESSAGE) { conn.close(1009, 'Too big'); return; }
      if (buf.length < off + 4 + len) return;
      const mask = buf.subarray(off, off + 4);
      const data = Buffer.from(buf.subarray(off + 4, off + 4 + len));
      for (let i = 0; i < data.length; i++) data[i] ^= mask[i & 3];
      buf = buf.subarray(off + 4 + len);
      if (op === 0x8) { conn.close(1000); return; }
      if (op === 0x9) { try { socket.write(Buffer.concat([frameHeader(0xa, data.length), data])); } catch { /* closing */ } continue; }
      if (op === 0xa) continue;
      if (op === 0x2) { conn.close(1003, 'Text only'); return; }
      if (op === 0x1 || op === 0x0) {
        fragments.push(data);
        if (fragments.reduce((n, f) => n + f.length, 0) > MAX_MESSAGE) { conn.close(1009, 'Too big'); return; }
        if (!fin) continue;
        const text = Buffer.concat(fragments).toString('utf8');
        fragments = [];
        let parsed: unknown;
        try { parsed = JSON.parse(text); } catch { continue; }
        for (const fn of messageFns) { try { fn(parsed); } catch (e) { console.error('ws handler', e); } }
      }
    }
  });
  socket.on('close', finish);
  socket.on('end', finish);
  socket.on('error', finish);
  return conn;
}

function frameHeader(op: number, len: number): Buffer {
  if (len < 126) return Buffer.from([0x80 | op, len]);
  if (len < 65536) { const b = Buffer.alloc(4); b[0] = 0x80 | op; b[1] = 126; b.writeUInt16BE(len, 2); return b; }
  const b = Buffer.alloc(10); b[0] = 0x80 | op; b[1] = 127; b.writeBigUInt64BE(BigInt(len), 2); return b;
}
