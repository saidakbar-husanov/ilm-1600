// Procedural textures drawn on canvases, so the game ships no image files.
type Painter = (c: CanvasRenderingContext2D, s: number, rand: () => number) => void;

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function noise(c: CanvasRenderingContext2D, s: number, rand: () => number, alpha: number, dark = true, size = 2) {
  for (let i = 0; i < (s * s) / (size * 6); i++) {
    c.fillStyle = dark ? `rgba(0,0,0,${rand() * alpha})` : `rgba(255,255,255,${rand() * alpha})`;
    c.fillRect(rand() * s, rand() * s, size, size);
  }
}

function windowGrid(c: CanvasRenderingContext2D, s: number, rand: () => number, o: { wall: string; glass: string[]; cols: number; rows: number; wx: number; wy: number; lit?: number; frame?: string }) {
  c.fillStyle = o.wall;
  c.fillRect(0, 0, s, s);
  noise(c, s, rand, 0.05);
  const cw = s / o.cols, ch = s / o.rows;
  for (let y = 0; y < o.rows; y++) {
    for (let x = 0; x < o.cols; x++) {
      const w = cw * o.wx, h = ch * o.wy;
      const px = x * cw + (cw - w) / 2, py = y * ch + (ch - h) * 0.45;
      const g = c.createLinearGradient(px, py, px, py + h);
      const base = o.glass[Math.floor(rand() * o.glass.length)];
      g.addColorStop(0, base);
      g.addColorStop(1, shade(base, -0.25));
      c.fillStyle = g;
      c.fillRect(px, py, w, h);
      if (o.lit && rand() < o.lit) { c.fillStyle = 'rgba(255,214,150,0.55)'; c.fillRect(px + 1, py + 1, w - 2, h - 2); }
      if (o.frame) { c.strokeStyle = o.frame; c.lineWidth = Math.max(1, s / 256); c.strokeRect(px, py, w, h); c.beginPath(); c.moveTo(px + w / 2, py); c.lineTo(px + w / 2, py + h); c.stroke(); }
    }
  }
}

function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v + 255 * amt)));
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

/** Blend two hex colours (t = 0 → a, 1 → b) into a hex colour. */
function mix(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = (sh: number) => Math.round(((pa >> sh) & 255) * (1 - t) + ((pb >> sh) & 255) * t);
  return '#' + ((1 << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).slice(1);
}

const PAINTERS: Record<string, Painter> = {
  glass: (c, s, r) => windowGrid(c, s, r, { wall: '#c9d1d8', glass: ['#5d7d99', '#6a8aa6', '#557590', '#7393ad'], cols: 4, rows: 4, wx: 0.86, wy: 0.8, frame: '#b8c2cb' }),
  glassDark: (c, s, r) => windowGrid(c, s, r, { wall: '#39424d', glass: ['#3d5872', '#46627d', '#355069'], cols: 6, rows: 8, wx: 0.9, wy: 0.84, lit: 0.06 }),
  panel: (c, s, r) => {
    windowGrid(c, s, r, { wall: '#ddd5c4', glass: ['#4b5763', '#56626e', '#3f4a55'], cols: 4, rows: 4, wx: 0.42, wy: 0.48, frame: '#f1ece2' });
    c.fillStyle = 'rgba(0,0,0,0.08)';
    for (let y = 0; y < 4; y++) c.fillRect(0, y * (s / 4) + s / 4 - 3, s, 3);
  },
  stone: (c, s, r) => windowGrid(c, s, r, { wall: '#d9cbb0', glass: ['#3d4954', '#4a5560'], cols: 4, rows: 4, wx: 0.38, wy: 0.62, frame: '#efe6d4' }),
  brick: (c, s, r) => {
    c.fillStyle = '#9c5a43';
    c.fillRect(0, 0, s, s);
    const bh = s / 32, bw = s / 8;
    for (let y = 0; y < 32; y++) for (let x = -1; x < 9; x++) {
      c.fillStyle = shade('#9c5a43', (r() - 0.5) * 0.12);
      c.fillRect(x * bw + (y % 2 ? bw / 2 : 0) + 1, y * bh + 1, bw - 2, bh - 2);
    }
    windowGrid(c, s, r, { wall: 'rgba(0,0,0,0)', glass: ['#2e3a44', '#36434e'], cols: 4, rows: 4, wx: 0.36, wy: 0.56, frame: '#e9e2d3' });
  },
  lattice: (c, s) => {
    c.fillStyle = '#f0ece2';
    c.fillRect(0, 0, s, s);
    const n = 8, cw = s / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const cx = x * cw + cw / 2, cy = y * cw + cw / 2;
      c.fillStyle = '#7d8790';
      c.beginPath();
      c.moveTo(cx, cy - cw * 0.38);
      c.lineTo(cx + cw * 0.26, cy);
      c.lineTo(cx, cy + cw * 0.38);
      c.lineTo(cx - cw * 0.26, cy);
      c.closePath();
      c.fill();
      c.fillStyle = 'rgba(40,50,60,0.55)';
      c.fillRect(cx - cw * 0.08, cy - cw * 0.16, cw * 0.16, cw * 0.32);
    }
  },
  majolica: (c, s) => {
    c.fillStyle = '#1f7fa8';
    c.fillRect(0, 0, s, s);
    const n = 4, cw = s / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const cx = x * cw + cw / 2, cy = y * cw + cw / 2;
      star(c, cx, cy, cw * 0.42, cw * 0.2, 8, '#2fb5c9');
      star(c, cx, cy, cw * 0.22, cw * 0.11, 8, '#f3ede0');
      c.fillStyle = '#123f75';
      c.beginPath(); c.arc(cx, cy, cw * 0.06, 0, Math.PI * 2); c.fill();
    }
  },
  tileBand: (c, s) => {
    c.fillStyle = '#e9dfca';
    c.fillRect(0, 0, s, s);
    c.fillStyle = '#1b6d9c';
    c.fillRect(0, 0, s, s * 0.18);
    c.fillRect(0, s * 0.82, s, s * 0.18);
    for (let i = 0; i < 8; i++) star(c, (i + 0.5) * (s / 8), s / 2, s / 18, s / 40, 8, '#2fa8c0');
  },
  sandBrick: (c, s, r) => {
    c.fillStyle = '#c9a56f';
    c.fillRect(0, 0, s, s);
    const bh = s / 24;
    for (let y = 0; y < 24; y++) { c.fillStyle = 'rgba(90,60,30,0.18)'; c.fillRect(0, y * bh, s, 1.5); }
    noise(c, s, r, 0.12);
  },
  paving: (c, s, r) => {
    c.fillStyle = '#cfc7b8';
    c.fillRect(0, 0, s, s);
    const n = 8, cw = s / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      c.fillStyle = shade('#cfc7b8', (r() - 0.5) * 0.1);
      c.fillRect(x * cw + 1, y * cw + 1, cw - 2, cw - 2);
    }
  },
  grass: (c, s, r) => {
    c.fillStyle = '#7d9150';
    c.fillRect(0, 0, s, s);
    noise(c, s, r, 0.25, true, 3);
    noise(c, s, r, 0.12, false, 2);
  },
  asphalt: (c, s, r) => {
    c.fillStyle = '#5c5f63';
    c.fillRect(0, 0, s, s);
    noise(c, s, r, 0.2, true, 2);
    noise(c, s, r, 0.08, false, 1);
  },
  sand: (c, s, r) => {
    c.fillStyle = '#dcbf8a';
    c.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 6) { c.strokeStyle = 'rgba(150,110,60,0.12)'; c.beginPath(); for (let x = 0; x <= s; x += 8) c.lineTo(x, y + Math.sin(x / 20 + y) * 2); c.stroke(); }
    noise(c, s, r, 0.1);
  },
  steppe: (c, s, r) => {
    c.fillStyle = '#9ba46a';
    c.fillRect(0, 0, s, s);
    noise(c, s, r, 0.22, true, 3);
    noise(c, s, r, 0.15, false, 2);
  },
  shopfront: (c, s, r) => {
    c.fillStyle = '#3b3f44';
    c.fillRect(0, 0, s, s);
    const n = 3, cw = s / n;
    for (let i = 0; i < n; i++) {
      const g = c.createLinearGradient(0, s * 0.3, 0, s);
      g.addColorStop(0, '#9fb7c7'); g.addColorStop(1, '#4f6676');
      c.fillStyle = g;
      c.fillRect(i * cw + 6, s * 0.3, cw - 12, s * 0.66);
      c.fillStyle = 'rgba(255,230,180,0.25)';
      c.fillRect(i * cw + 10, s * 0.62, cw - 20, s * 0.3);
      if (i === 1) { c.fillStyle = '#2a2e33'; c.fillRect(i * cw + cw * 0.36, s * 0.42, cw * 0.28, s * 0.54); }
      c.fillStyle = ['#c0392b', '#1f6f9c', '#2e7d4f', '#b7791f', '#6b4fa0'][Math.floor(r() * 5)];
      c.fillRect(i * cw + 4, s * 0.06, cw - 8, s * 0.18);
    }
    noise(c, s, r, 0.05);
  },
  urban: (c, s, r) => {
    c.fillStyle = '#a39c8d';
    c.fillRect(0, 0, s, s);
    noise(c, s, r, 0.14, true, 3);
    noise(c, s, r, 0.06, false, 2);
    c.fillStyle = 'rgba(80,70,60,0.10)';
    for (let i = 0; i < 4; i++) { c.fillRect(0, i * (s / 4), s, 2); c.fillRect(i * (s / 4), 0, 2, s); }
  },
  concrete: (c, s, r) => {
    c.fillStyle = '#b9b6ae';
    c.fillRect(0, 0, s, s);
    noise(c, s, r, 0.1, true, 2);
  },
  artdeco: (c, s, r) => {
    c.fillStyle = '#d6cfbf';
    c.fillRect(0, 0, s, s);
    const n = 6, cw = s / n;
    for (let x = 0; x < n; x++) {
      c.fillStyle = '#c4bba8';
      c.fillRect(x * cw, 0, cw * 0.22, s);
      for (let y = 0; y < 8; y++) { c.fillStyle = r() < 0.08 ? '#c9a868' : '#3c4650'; c.fillRect(x * cw + cw * 0.34, y * (s / 8) + 4, cw * 0.5, s / 8 - 10); }
    }
  },
  gothic: (c, s, r) => {
    c.fillStyle = '#d8c79c';
    c.fillRect(0, 0, s, s);
    const n = 8, cw = s / n;
    for (let x = 0; x < n; x++) {
      c.fillStyle = '#c3b083';
      c.fillRect(x * cw, 0, 3, s);
      for (let y = 0; y < 4; y++) {
        const px = x * cw + cw * 0.25, py = y * (s / 4) + 10, w = cw * 0.5, h = s / 4 - 22;
        c.fillStyle = '#4a4f55';
        c.beginPath(); c.moveTo(px, py + h); c.lineTo(px, py + w / 2); c.quadraticCurveTo(px + w / 2, py - w / 3, px + w, py + w / 2); c.lineTo(px + w, py + h); c.closePath(); c.fill();
      }
    }
    noise(c, s, r, 0.08);
  },
  gold: (c, s, r) => {
    const g = c.createLinearGradient(0, 0, s, s);
    g.addColorStop(0, '#f6d77a'); g.addColorStop(0.5, '#c9962e'); g.addColorStop(1, '#f2cc63');
    c.fillStyle = g; c.fillRect(0, 0, s, s);
    noise(c, s, r, 0.08, false, 2);
  },
  etfe: (c, s) => {
    c.fillStyle = '#e8e2d0';
    c.fillRect(0, 0, s, s);
    c.strokeStyle = 'rgba(120,110,90,0.5)';
    c.lineWidth = 2;
    for (let i = -s; i < s * 2; i += s / 8) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i + s / 2, s); c.stroke(); c.beginPath(); c.moveTo(i, 0); c.lineTo(i - s / 2, s); c.stroke(); }
  },
  dome: (c, s) => {
    c.fillStyle = '#27a6c4';
    c.fillRect(0, 0, s, s);
    for (let x = 0; x < 16; x++) { c.fillStyle = x % 2 ? '#1f8fb4' : '#33b9d2'; c.fillRect(x * (s / 16), 0, s / 16 - 2, s); }
    for (let i = 0; i < 6; i++) { c.fillStyle = 'rgba(255,255,255,0.18)'; c.fillRect(0, i * (s / 6), s, 2); }
  },
  // Chorsu Bazaar dome (ref. TAS01): pale turquoise mosaic, white ribs, a deep-blue scalloped band near the rim.
  // Canvas bottom = dome rim (textures are flipped on upload); 24 rib segments once around.
  chorsuDome: (c, s, r) => {
    const g = c.createLinearGradient(0, 0, 0, s);
    g.addColorStop(0, '#d2ece4'); g.addColorStop(0.5, '#a6dacd'); g.addColorStop(1, '#6fb9c4');
    c.fillStyle = g; c.fillRect(0, 0, s, s);
    for (let i = 0; i < 2600; i++) { c.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.18)' : 'rgba(20,80,110,0.14)'; c.fillRect(r() * s, r() * s, 2, 2); }
    const n = 24, w = s / n;
    for (let k = 0; k < n; k++) {
      const x0 = k * w;
      // scalloped blue band, hanging toward the rim
      c.fillStyle = 'rgba(52,104,178,0.78)';
      c.beginPath(); c.moveTo(x0, s * 0.6); c.quadraticCurveTo(x0 + w * 0.5, s * 0.58, x0 + w, s * 0.6); c.lineTo(x0 + w, s * 0.74); c.quadraticCurveTo(x0 + w * 0.55, s * 0.8, x0 + w * 0.5, s * 0.93); c.quadraticCurveTo(x0 + w * 0.45, s * 0.8, x0, s * 0.74); c.closePath(); c.fill();
      c.fillStyle = 'rgba(150,205,225,0.8)';
      c.beginPath(); c.arc(x0 + w / 2, s * 0.7, w * 0.14, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#e8f4f2';
      c.beginPath(); c.arc(x0 + w / 2, s * 0.7, w * 0.06, 0, Math.PI * 2); c.fill();
      // white rib on the seam
      c.fillStyle = '#f4f6f2'; c.fillRect(x0 - 1.5, 0, 3, s);
    }
    c.fillStyle = '#f4f6f2'; c.fillRect(0, s * 0.965, s, s * 0.035);
  },
  // Glazed ceramic wall courses of Tashkent metro stations (ref. TAS03, TAS05 — colours and glaze only):
  // horizontal tiles shading from deep blue to almost white.
  metroTile: (c, s, r) => {
    const rows = 16, h = s / rows;
    for (let y = 0; y < rows; y++) {
      const t = y / (rows - 1);
      const base = t < 0.5 ? mix('#163f8f', '#4f8fd6', t * 2) : mix('#4f8fd6', '#e8f1fa', (t - 0.5) * 2);
      for (let x = 0; x < 4; x++) {
        c.fillStyle = shade(base, (r() - 0.5) * 0.08);
        c.fillRect(x * (s / 4) + (y % 2 ? s / 8 : 0) - s / 8, y * h, s / 4 - 1.5, h - 1.5);
      }
      c.fillStyle = 'rgba(255,255,255,0.35)'; c.fillRect(0, y * h + 1, s, 1.5);
    }
  },
  // Dressed granite blocks without windows (bridge towers, embankments).
  granite: (c, s, r) => {
    c.fillStyle = '#c9bea6'; c.fillRect(0, 0, s, s);
    const rows = 8, h = s / rows;
    for (let y = 0; y < rows; y++) for (let x = -1; x < 4; x++) {
      c.fillStyle = shade('#c9bea6', (r() - 0.5) * 0.14);
      c.fillRect(x * (s / 3) + (y % 2 ? s / 6 : 0) + 1.5, y * h + 1.5, s / 3 - 3, h - 3);
    }
    noise(c, s, r, 0.1);
  },
  // Gold-tinted glass with a mullion grid (Bayterek sphere, ref. AST01).
  goldGlass: (c, s, r) => {
    const g = c.createLinearGradient(0, 0, s, s);
    g.addColorStop(0, '#f2cf72'); g.addColorStop(0.5, '#c8922c'); g.addColorStop(1, '#e9bd56');
    c.fillStyle = g; c.fillRect(0, 0, s, s);
    noise(c, s, r, 0.06, false);
    c.strokeStyle = 'rgba(255,248,225,0.75)'; c.lineWidth = 2;
    for (let i = 0; i <= 8; i++) { c.beginPath(); c.moveTo(i * s / 8, 0); c.lineTo(i * s / 8, s); c.stroke(); c.beginPath(); c.moveTo(0, i * s / 8); c.lineTo(s, i * s / 8); c.stroke(); }
  },
  // Weathered teak planks (Dubai Creek abras, ref. DXB03, DXB04).
  wood: (c, s, r) => {
    c.fillStyle = '#6e4a2c'; c.fillRect(0, 0, s, s);
    const n = 10, h = s / n;
    for (let y = 0; y < n; y++) { c.fillStyle = shade('#6e4a2c', (r() - 0.5) * 0.18); c.fillRect(0, y * h + 1, s, h - 2); }
    noise(c, s, r, 0.12);
  },
  // Painted riveted steel plate (Westminster Bridge green, NYC elevated lines).
  steelPlate: (c, s, r) => {
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, s, s);
    c.fillStyle = 'rgba(0,0,0,0.12)';
    for (let i = 0; i < 4; i++) { c.fillRect(0, i * s / 4, s, 2); c.fillRect(i * s / 4, 0, 2, s); }
    for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) { c.beginPath(); c.arc(i * s / 16 + 4, j * s / 4 + 6, 1.6, 0, Math.PI * 2); c.fill(); }
    noise(c, s, r, 0.05);
  },
  clockFace: (c, s) => {
    c.fillStyle = '#c8a24a';
    c.fillRect(0, 0, s, s);
    c.fillStyle = '#f4efe3';
    c.beginPath(); c.arc(s / 2, s / 2, s * 0.43, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#2b2b2b'; c.lineWidth = s / 42;
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; c.beginPath(); c.moveTo(s / 2 + Math.cos(a) * s * 0.36, s / 2 + Math.sin(a) * s * 0.36); c.lineTo(s / 2 + Math.cos(a) * s * 0.41, s / 2 + Math.sin(a) * s * 0.41); c.stroke(); }
    c.beginPath(); c.moveTo(s / 2, s / 2); c.lineTo(s / 2, s * 0.24); c.stroke();
    c.beginPath(); c.moveTo(s / 2, s / 2); c.lineTo(s * 0.7, s * 0.55); c.stroke();
  },
  roof: (c, s, r) => {
    c.fillStyle = '#8a8f93';
    c.fillRect(0, 0, s, s);
    noise(c, s, r, 0.2);
  },
};

function star(c: CanvasRenderingContext2D, cx: number, cy: number, R: number, r: number, n: number, fill: string) {
  c.fillStyle = fill;
  c.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2;
    const rr = i % 2 ? r : R;
    c.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  c.closePath();
  c.fill();
}

export function paintTexture(name: string, size = 256): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const c = cv.getContext('2d')!;
  const p = PAINTERS[name];
  if (p) p(c, size, rng(name.length * 977 + size));
  else { c.fillStyle = '#ff00ff'; c.fillRect(0, 0, size, size); }
  return cv;
}

/** Text panels for signs, billboards and clock faces. */
export function paintSign(text: string, o: { bg: string; fg: string; w?: number; h?: number; font?: string; sub?: string; border?: string }): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = o.w ?? 512;
  cv.height = o.h ?? 128;
  const c = cv.getContext('2d')!;
  c.fillStyle = o.bg;
  c.fillRect(0, 0, cv.width, cv.height);
  if (o.border) { c.strokeStyle = o.border; c.lineWidth = 8; c.strokeRect(4, 4, cv.width - 8, cv.height - 8); }
  c.fillStyle = o.fg;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = o.font ?? `700 ${Math.round(cv.height * 0.5)}px system-ui, sans-serif`;
  c.fillText(text, cv.width / 2, o.sub ? cv.height * 0.4 : cv.height / 2, cv.width * 0.92);
  if (o.sub) { c.font = `500 ${Math.round(cv.height * 0.2)}px system-ui, sans-serif`; c.fillText(o.sub, cv.width / 2, cv.height * 0.78, cv.width * 0.92); }
  return cv;
}
