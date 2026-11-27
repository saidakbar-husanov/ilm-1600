/**
 * F&F SAT platform → Ilm 1600 question converter.
 *
 * Reads the question-bank export from the F&F admin panel
 * ({ format: "fnf-sat-bank-export@1", questions: <database rows>, media: { url: dataURI } })
 * or a bare array of F&F question rows, and produces items in the
 * ilm1600-question-import@1 shape for validateImport().
 *
 * F&F stores rich text as HTML with LaTeX math islands (\( … \), \[ … \]).
 * Ilm 1600 shows plain text, so HTML becomes text, LaTeX becomes readable
 * Unicode math (x², √(x + 1), ≤, π), the first table becomes a table figure and
 * the first picture an image figure. Anything that can't be shown faithfully is
 * reported, never silently dropped.
 */

export const FNF_EXPORT_FORMAT = 'fnf-sat-bank-export@1';

export interface FnfRow {
  id: number | string;
  section: string;
  category: string;
  subcategory?: string | null;
  difficulty?: number | string | null;
  type?: string | null;
  passage?: string | null;
  prompt: string;
  questionImage?: string | null;
  choices?: Record<string, string> | null;
  choiceImages?: Record<string, string> | null;
  answer: string;
  acceptableAnswers?: string[] | null;
  explanation?: string | null;
  scope?: string | null;
  externalId?: string | null;
  retiredAt?: string | null;
}

export interface FnfNote { id: string; level: 'error' | 'warning'; code: string; message: string }
export interface FnfConversion { items: Record<string, unknown>[]; notes: FnfNote[]; skipped: number }

type Raw = Record<string, unknown>;

export function isFnfExport(input: unknown): boolean {
  if (!input || typeof input !== 'object') return false;
  if (!Array.isArray(input)) return (input as Raw).format === FNF_EXPORT_FORMAT;
  const first = input[0] as Raw | undefined;
  // A bare array of database rows: numeric id, prompt and category, no Ilm "stem".
  return !!first && typeof first === 'object' && 'prompt' in first && 'category' in first && !('stem' in first);
}

// ───────────────────────────── LaTeX → readable math ─────────────────────────────

const SUP: Record<string, string> = {
  0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '+': '⁺', '-': '⁻', '−': '⁻', '=': '⁼', '(': '⁽', ')': '⁾',
  n: 'ⁿ', i: 'ⁱ', x: 'ˣ', y: 'ʸ', a: 'ᵃ', b: 'ᵇ', c: 'ᶜ', d: 'ᵈ', e: 'ᵉ', f: 'ᶠ', g: 'ᵍ', h: 'ʰ', k: 'ᵏ', m: 'ᵐ', t: 'ᵗ', '°': '°',
};
const SUB: Record<string, string> = {
  0: '₀', 1: '₁', 2: '₂', 3: '₃', 4: '₄', 5: '₅', 6: '₆', 7: '₇', 8: '₈', 9: '₉', '+': '₊', '-': '₋', '−': '₋', '=': '₌', '(': '₍', ')': '₎',
  a: 'ₐ', e: 'ₑ', o: 'ₒ', x: 'ₓ', h: 'ₕ', k: 'ₖ', l: 'ₗ', m: 'ₘ', n: 'ₙ', p: 'ₚ', s: 'ₛ', t: 'ₜ', i: 'ᵢ', j: 'ⱼ', r: 'ᵣ', u: 'ᵤ', v: 'ᵥ',
};
const SYMBOLS: Record<string, string> = {
  le: '≤', leq: '≤', leqslant: '≤', ge: '≥', geq: '≥', geqslant: '≥', ne: '≠', neq: '≠', lt: '<', gt: '>', approx: '≈', sim: '~', cong: '≅', equiv: '≡', propto: '∝',
  pm: '±', mp: '∓', times: '×', cdot: '·', div: '÷', ast: '*', circ: '°', degree: '°', prime: '′', infty: '∞', angle: '∠', measuredangle: '∠', triangle: '△',
  parallel: '∥', perp: '⊥', in: '∈', notin: '∉', subset: '⊂', cup: '∪', cap: '∩', emptyset: '∅', varnothing: '∅', to: '→', rightarrow: '→', leftarrow: '←',
  Rightarrow: '⇒', Leftarrow: '⇐', leftrightarrow: '↔', Leftrightarrow: '⇔', therefore: '∴', ldots: '…', cdots: '⋯', dots: '…', ell: 'ℓ',
  pi: 'π', theta: 'θ', alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', Delta: 'Δ', epsilon: 'ε', lambda: 'λ', mu: 'μ', sigma: 'σ', Sigma: 'Σ', phi: 'φ', omega: 'ω', Omega: 'Ω', rho: 'ρ', tau: 'τ',
  sin: 'sin', cos: 'cos', tan: 'tan', cot: 'cot', sec: 'sec', csc: 'csc', log: 'log', ln: 'ln', exp: 'exp', min: 'min', max: 'max', lim: 'lim',
  '%': '%', $: '$', '&': '&', '#': '#', _: '_', '{': '{', '}': '}', ',': ' ', ';': ' ', ':': ' ', '>': ' ', ' ': ' ', '!': '', quad: ' ', qquad: '  ',
  lvert: '|', rvert: '|', vert: '|', mid: '|', lbrace: '{', rbrace: '}', langle: '⟨', rangle: '⟩', lfloor: '⌊', rfloor: '⌋', lceil: '⌈', rceil: '⌉', backslash: '\\',
};
/** Relations and operators read best with a space on each side: x ≤ 5, 2 · 3. */
const SPACED = new Set(['le', 'leq', 'leqslant', 'ge', 'geq', 'geqslant', 'ne', 'neq', 'lt', 'gt', 'approx', 'sim', 'cong', 'equiv', 'propto', 'pm', 'mp', 'times', 'cdot', 'div', 'to', 'rightarrow', 'leftarrow', 'Rightarrow', 'Leftarrow', 'leftrightarrow', 'Leftrightarrow', 'in', 'notin', 'subset', 'cup', 'cap', 'parallel', 'perp', 'mid', 'therefore']);
const FUNCS = new Set(['sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'log', 'ln', 'exp', 'min', 'max', 'lim']);
const IGNORE = new Set(['left', 'right', 'big', 'Big', 'bigg', 'Bigg', 'bigl', 'bigr', 'Bigl', 'Bigr', 'displaystyle', 'textstyle', 'scriptstyle', 'limits', 'nolimits', 'mathstrut', 'strut', 'phantom', 'hphantom', 'vphantom']);
const TEXT_CMDS = new Set(['text', 'textrm', 'textnormal', 'mathrm', 'textit', 'mathit', 'textbf', 'mathbf', 'boldsymbol', 'bm', 'mathsf', 'textsf', 'mbox', 'operatorname', 'mathbb', 'mathcal']);

/** True when the token is a single symbol or number, so a/b needs no brackets. */
const simple = (s: string) => /^[\p{L}\p{N}.′°²³]+$/u.test(s) || /^\(.*\)$/.test(s) && balanced(s.slice(1, -1));
function balanced(s: string) { let d = 0; for (const c of s) { if (c === '(') d++; else if (c === ')' && --d < 0) return false; } return d === 0; }
const wrap = (s: string) => (simple(s) ? s : `(${s})`);

function script(inner: string, map: Record<string, string>, mark: string) {
  const t = inner.trim();
  if (t === '°' || t === '\\circ') return '°';
  if (t === '′' || t === "'" ) return '′';
  if ([...t].every((c) => map[c] !== undefined || c === ' ')) return [...t].map((c) => (c === ' ' ? '' : map[c])).join('');
  return `${mark}(${t})`;
}

/** Converts one LaTeX math string to readable Unicode. `complex` flags constructs that need a human check. */
export function latexToUnicode(src: string): { text: string; complex: boolean } {
  let i = 0;
  let complex = false;
  // Last significant character written: decides whether a minus is "minus 3" or "x − 3".
  let last = '';
  const s = src;
  const THOUSANDS = '⁣';

  const readArg = (): string => {
    while (s[i] === ' ') i++;
    if (s[i] === '{') { i++; return group('}'); }
    if (s[i] === '\\') return token();
    return s[i++] ?? '';
  };
  const readOptional = (): string | null => {
    while (s[i] === ' ') i++;
    if (s[i] !== '[') return null;
    i++;
    const start = i;
    let depth = 0;
    while (i < s.length && !(s[i] === ']' && depth === 0)) { if (s[i] === '{') depth++; if (s[i] === '}') depth--; i++; }
    const inner = s.slice(start, i);
    i++;
    return latexToUnicode(inner).text;
  };
  const rawGroup = (): string => {
    while (s[i] === ' ') i++;
    if (s[i] !== '{') return s[i++] ?? '';
    i++;
    const start = i;
    let depth = 0;
    while (i < s.length && !(s[i] === '}' && depth === 0)) { if (s[i] === '{') depth++; if (s[i] === '}') depth--; if (s[i] === '\\') i++; i++; }
    const inner = s.slice(start, i);
    i++;
    return inner;
  };
  const unary = () => last === '' || '([{,=+−<>≤≥≠±×÷·^_|;:'.includes(last);

  function token(): string {
    const c = s[i];
    if (c === '\\') {
      i++;
      let name = '';
      if (/[a-zA-Z]/.test(s[i] ?? '')) {
        while (/[a-zA-Z]/.test(s[i] ?? '')) name += s[i++];
      } else name = s[i++] ?? '';
      if (name === '\\') return '; ';
      if (IGNORE.has(name)) {
        if ((name === 'left' || name === 'right') && s[i] === '.') i++;
        if (name.startsWith('phantom') || name.endsWith('phantom')) readArg();
        return '';
      }
      if (name === 'frac' || name === 'dfrac' || name === 'tfrac' || name === 'cfrac') {
        const a = readArg(); const b = readArg();
        const f = `${wrap(a.trim())}/${wrap(b.trim())}`;
        // "(1/2)x", never the ambiguous "1/2x"
        const rest = s.slice(i).trimStart();
        return /^[\p{L}\p{N}(\\]/u.test(rest) && !/^\\(right|cdot|times|div|le|ge|ne|pm|quad|,|;)/.test(rest) ? `(${f})` : f;
      }
      if (name === 'sqrt') { const n = readOptional(); const a = readArg().trim(); return `${n ? script(n, SUP, '^') : ''}√${wrap(a)}`; }
      if (TEXT_CMDS.has(name)) { const raw = rawGroup(); return name.startsWith('text') || name === 'mbox' ? raw.replace(/\\([%$&#_{}])/g, '$1') : latexToUnicode(raw).text; }
      if (name === 'overline' || name === 'bar') { const a = readArg(); return [...a].map((ch) => (ch === ' ' ? ch : `${ch}̅`)).join(''); }
      if (name === 'overleftrightarrow') return `line ${readArg()}`;
      if (name === 'overrightarrow') return `ray ${readArg()}`;
      if (name === 'vec') return `${readArg()}⃗`;
      if (name === 'hat') return `${readArg()}̂`;
      if (name === 'widehat' || name === 'overarc' || name === 'arc') return `arc ${readArg()}`;
      if (name === 'begin') {
        const env = rawGroup();
        complex = true;
        const end = s.indexOf(`\\end{${env}}`, i);
        const body = end >= 0 ? s.slice(i, end) : s.slice(i);
        i = end >= 0 ? end + `\\end{${env}}`.length : s.length;
        return latexToUnicode(body.replace(/^\s*\{[^}]*\}/, '').replace(/\\\\/g, ' ; ').replace(/&/g, ' ')).text;
      }
      if (name === 'not') { const next = token(); return next.trim() === '=' ? ' ≠ ' : `not ${next}`; }
      if (SPACED.has(name)) return ` ${SYMBOLS[name]} `;
      if (FUNCS.has(name)) { while (s[i] === ' ') i++; return /^[\p{L}\p{N}\\]/u.test(s.slice(i)) ? `${name} ` : name; }
      if (name === ',' ) return ' ';
      if (SYMBOLS[name] !== undefined) return SYMBOLS[name];
      complex = true;
      return name;
    }
    if (c === '{') { i++; const g = group('}'); return g.trim() === ',' ? THOUSANDS : g; }
    if (c === '^' || c === '_') {
      i++;
      while (s[i] === ' ') i++;
      let inner: string;
      if (s[i] === '{') { i++; inner = group('}'); }
      else if (s[i] === '\\') { const save = i; const t = token(); inner = s.slice(save, i) === '\\circ' ? '°' : t; }
      else inner = s[i++] ?? '';
      return c === '^' ? script(inner, SUP, '^') : script(inner, SUB, '_');
    }
    i++;
    if (c === ' ' || c === '\t' || c === '\n') return '';
    if (c === '-') return unary() ? '−' : ' − ';
    if (c === '+') return unary() ? '+' : ' + ';
    if (c === '=' || c === '<' || c === '>') return ` ${c} `;
    if (c === ',') return ', ';
    if (c === '*') return ' · ';
    if (c === '~') return ' ';
    if (c === "'") return '′';
    return c;
  }
  function group(close: string): string {
    let out = '';
    const outer = last;
    last = '';
    while (i < s.length && s[i] !== close) { const t = token(); out += t; const sig = t.trim(); if (sig) last = sig.slice(-1); }
    if (s[i] === close) i++;
    if (!out.trim()) last = outer;
    return out;
  }

  let out = '';
  while (i < s.length) { const t = token(); out += t; const sig = t.trim(); if (sig) last = sig.slice(-1); }
  out = out.replace(new RegExp(THOUSANDS, 'g'), ',').replace(/\s+/g, ' ').replace(/\s+([,;.)\]])/g, '$1').replace(/([(\[])\s+/g, '$1').trim();
  return { text: out, complex };
}

/** SPR answers stay ASCII so the numeric checker reads them: \frac{3}{4} → 3/4. */
export function latexAnswerToAscii(src: string): string {
  let t = String(src ?? '').trim();
  t = t.replace(/^\\\(|\\\)$/g, '').replace(/^\\\[|\\\]$/g, '').replace(/^\$+|\$+$/g, '');
  t = t.replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, '$1/$2').replace(/\\left|\\right/g, '').replace(/[{}\s]/g, '').replace(/[−–]/g, '-');
  return t;
}

// ───────────────────────────── HTML → text ─────────────────────────────

const ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', minus: '−', times: '×', divide: '÷', le: '≤', ge: '≥', ne: '≠',
  hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', deg: '°', plusmn: '±', middot: '·', sup2: '²', sup3: '³', frac12: '½', frac14: '¼', frac34: '¾', pi: 'π', theta: 'θ', thinsp: ' ', ensp: ' ', emsp: ' ',
};
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z0-9]+);/gi, (m, e: string) => {
    if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) ? String.fromCodePoint(n) : m; }
    return ENTITIES[e] ?? ENTITIES[e.toLowerCase()] ?? m;
  });
}

export interface TableFig { kind: 'table'; caption: string; columns: string[]; rows: string[][] }
export interface RichText { text: string; images: { src: string; alt: string }[]; tables: TableFig[]; complexMath: boolean }

const MATH_ISLANDS = /\\\(([\s\S]*?)\\\)|\\\[([\s\S]*?)\\\]|\$\$([\s\S]*?)\$\$/g;

function inlineText(html: string, state: { complex: boolean }): string {
  let t = html
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\s*li[^>]*>/gi, '• ')
    .replace(/<\s*\/\s*(p|div|li|h[1-6]|tr|blockquote|ul|ol)\s*>/gi, '\n')
    .replace(/<\s*u\b[^>]*>([\s\S]*?)<\s*\/\s*u\s*>/gi, '[[$1]]')
    .replace(/<\s*sup[^>]*>([\s\S]*?)<\s*\/\s*sup\s*>/gi, (_m, x: string) => script(decodeEntities(x.replace(/<[^>]+>/g, '')), SUP, '^'))
    .replace(/<\s*sub[^>]*>([\s\S]*?)<\s*\/\s*sub\s*>/gi, (_m, x: string) => script(decodeEntities(x.replace(/<[^>]+>/g, '')), SUB, '_'))
    .replace(/<[^>]+>/g, '');
  t = decodeEntities(t);
  t = t.replace(MATH_ISLANDS, (_m, a?: string, b?: string, c?: string) => {
    const r = latexToUnicode(a ?? b ?? c ?? '');
    if (r.complex) state.complex = true;
    return r.text;
  });
  return t
    .split('\n').map((l) => l.replace(/[ \t ]+/g, ' ').trim()).join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/\[\[\s*\]\]/g, '')
    .trim();
}

function parseTable(html: string, state: { complex: boolean }): TableFig | null {
  const caption = inlineText(/<\s*caption[^>]*>([\s\S]*?)<\s*\/\s*caption\s*>/i.exec(html)?.[1] ?? '', state);
  const rows = [...html.matchAll(/<\s*tr[^>]*>([\s\S]*?)<\s*\/\s*tr\s*>/gi)].map((m) =>
    [...m[1].matchAll(/<\s*(t[hd])[^>]*>([\s\S]*?)<\s*\/\s*t[hd]\s*>/gi)].map((c) => inlineText(c[2], state).replace(/\n+/g, ' ')),
  ).filter((r) => r.length);
  if (!rows.length) return null;
  const [columns, ...body] = rows;
  const width = Math.max(columns.length, ...body.map((r) => r.length));
  const pad = (r: string[]) => [...r, ...Array(width - r.length).fill('')];
  return { kind: 'table', caption, columns: pad(columns), rows: body.map(pad) };
}

/** HTML (or plain text) from F&F → plain text, with tables and pictures pulled out. */
export function richToText(html: string | null | undefined): RichText {
  const state = { complex: false };
  const tables: TableFig[] = [];
  const images: { src: string; alt: string }[] = [];
  let s = String(html ?? '');
  // A bold caption paragraph right before a table becomes the table's caption.
  s = s.replace(/(?:<p>\s*<strong>([^<]{1,120})<\/strong>\s*<\/p>\s*)?<\s*table[^>]*>([\s\S]*?)<\s*\/\s*table\s*>/gi, (_m, cap: string | undefined, inner: string) => {
    const t = parseTable(inner, state);
    if (t) { if (!t.caption && cap) t.caption = decodeEntities(cap).trim(); tables.push(t); }
    return '\n';
  });
  s = s.replace(/<\s*img\b([^>]*)>/gi, (_m, attrs: string) => {
    const src = /\bsrc\s*=\s*"([^"]*)"|\bsrc\s*=\s*'([^']*)'/i.exec(attrs);
    const alt = /\balt\s*=\s*"([^"]*)"|\balt\s*=\s*'([^']*)'/i.exec(attrs);
    const url = decodeEntities(src?.[1] ?? src?.[2] ?? '');
    if (url) images.push({ src: url, alt: decodeEntities(alt?.[1] ?? alt?.[2] ?? '').trim() });
    return '\n';
  });
  return { text: inlineText(s, state), images, tables, complexMath: state.complex };
}

/** A table figure as text lines, for a second table that can't be the question's figure. */
const tableAsText = (t: TableFig) => [t.caption, t.columns.join(' | '), ...t.rows.map((r) => r.join(' | '))].filter(Boolean).join('\n');

// ───────────────────────────── rows → Ilm items ─────────────────────────────

const DIFF = (d: unknown): 'easy' | 'medium' | 'hard' => {
  const t = String(d ?? '').trim().toLowerCase();
  if (t === 'easy') return 'easy';
  if (t === 'hard') return 'hard';
  const n = Number(t);
  if (Number.isFinite(n)) return n <= 2 ? 'easy' : n >= 4 ? 'hard' : 'medium';
  return 'medium';
};
const hash = (s: string) => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };

export function convertFnf(input: unknown, opts: { trialPerDomain?: number } = {}): FnfConversion {
  const notes: FnfNote[] = [];
  const raw = input as Raw;
  const rows = (Array.isArray(input) ? input : Array.isArray(raw?.questions) ? raw.questions : []) as FnfRow[];
  const media = (!Array.isArray(input) && raw?.media && typeof raw.media === 'object' ? raw.media : {}) as Record<string, string>;
  const mediaFor = (url: string): string | null => {
    if (!url) return null;
    if (/^data:image\//.test(url)) return url;
    if (media[url]) return media[url];
    try { const p = new URL(url, 'https://x.invalid').pathname; for (const [k, v] of Object.entries(media)) if (k === p || k.endsWith(p)) return v; } catch { /* not a URL */ }
    return null;
  };

  const items: (Record<string, unknown> & { _key: string })[] = [];
  let skipped = 0;
  for (const r of rows) {
    const id = `fnf-${r.id}`;
    const scope = String(r.scope ?? 'BANK').toUpperCase();
    if (r.retiredAt || scope === 'RETIRED') { skipped++; notes.push({ id, level: 'warning', code: 'fnf-retired', message: 'Retired in F&F; not imported.' }); continue; }
    const err = (code: string, message: string) => notes.push({ id, level: 'error', code, message });
    const warn = (code: string, message: string) => notes.push({ id, level: 'warning', code, message });

    if (r.choiceImages && Object.keys(r.choiceImages).length) { skipped++; err('fnf-choice-images', 'Answer choices are pictures; Ilm 1600 shows text choices only.'); continue; }

    const passage = richToText(r.passage);
    const prompt = richToText(r.prompt);
    const expl = richToText(r.explanation);
    const tables = [...passage.tables, ...prompt.tables];
    const images = [...(r.questionImage ? [{ src: r.questionImage, alt: '' }] : []), ...passage.images, ...prompt.images];

    let figure: Record<string, unknown> | undefined;
    let extraText = '';
    if (images.length) {
      const data = mediaFor(images[0].src);
      if (!data) { skipped++; err('fnf-image-missing', `Picture ${images[0].src} isn't in the export file; export again from the F&F admin panel.`); continue; }
      figure = { kind: 'image', src: data, alt: images[0].alt || `Figure for ${r.category} question` };
      if (images.length > 1) warn('fnf-extra-images', `Has ${images.length} pictures; only the first is shown.`);
      if (tables.length) extraText = tables.map(tableAsText).join('\n\n');
    } else if (tables.length) {
      figure = { ...tables[0] };
      if (tables.length > 1) extraText = tables.slice(1).map(tableAsText).join('\n\n');
    }
    if (passage.complexMath || prompt.complexMath || expl.complexMath) warn('fnf-math-check', 'Contains advanced math layout (matrix, cases or an unknown symbol); check how it reads.');

    const type = /spr|grid/i.test(String(r.type ?? '')) || !r.choices ? 'spr' : 'mc';
    const choices = type === 'mc' ? Object.entries(r.choices ?? {}).sort(([a], [b]) => a.localeCompare(b)).map(([cid, html]) => {
      const c = richToText(html);
      if (c.images.length || c.tables.length) warn('fnf-choice-rich', `Choice ${cid} had a picture or table; only its text is kept.`);
      return { id: cid.toUpperCase(), text: c.text.replace(/\n+/g, ' ') };
    }) : undefined;
    const answer = type === 'mc'
      ? String(r.answer ?? '').trim().toUpperCase()
      : { accepted: [...new Set([r.answer, ...(r.acceptableAnswers ?? [])].map((a) => latexAnswerToAscii(String(a ?? ''))).filter(Boolean))] };

    let passageText = passage.text;
    let stem = prompt.text;
    if (extraText) { if (passageText) passageText += `\n\n${extraText}`; else stem = `${extraText}\n\n${stem}`; }
    if (!stem && (figure || passageText)) stem = 'Refer to the figure.';

    items.push({
      _key: `${hash(id)}`,
      id,
      section: r.section === 'ebrw' ? 'rw' : r.section,
      domain: r.category,
      skill: (r.subcategory || r.category || '').trim(),
      difficulty: DIFF(r.difficulty),
      type,
      passage: passageText,
      stem,
      ...(choices ? { choices } : {}),
      answer,
      explanation: { en: expl.text, uz: '', ru: '' },
      ...(figure ? { figure } : {}),
      pool: 'practice',
      source: { origin: 'fnf-sat', ref: r.externalId || String(r.id) },
    });
  }

  // Optional: set aside the same questions every time as the final-trial reserve,
  // N per domain, preferring medium and hard ones (trial items never appear in practice).
  const per = Math.max(0, Math.floor(opts.trialPerDomain ?? 0));
  if (per) {
    const byDomain = new Map<string, typeof items>();
    for (const it of items) { const k = `${it.section}|${String(it.domain).toLowerCase()}`; byDomain.set(k, [...(byDomain.get(k) ?? []), it]); }
    for (const list of byDomain.values()) {
      const rank = (it: (typeof items)[number]) => (it.difficulty === 'easy' ? 1 : 0);
      list.sort((a, b) => rank(a) - rank(b) || Number(a._key) - Number(b._key));
      for (const it of list.slice(0, Math.min(per, Math.floor(list.length / 2)))) it.pool = 'trial';
    }
  }
  return { items: items.map(({ _key, ...rest }) => rest), notes, skipped };
}
