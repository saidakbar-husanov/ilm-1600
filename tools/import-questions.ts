// Validate a question-bank export and merge it into the game.
//   npm run import -- path/to/export.json [--figures path/to/figures] [--dry-run] [--report report.json] [--trial-per-domain N]
// Also reads the F&F SAT admin export (fnf-sat-bank-export@1) directly.
// Writes src/content/imported-bank.json (accepted items only) and prints a report:
// counts by section/domain/difficulty, duplicates, broken figures, missing answers,
// incomplete explanations, and exactly how many items are still missing for the
// 2,000-per-section journey and the trial reserve.
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { MATH_PRACTICE } from '../src/content/questions-math';
import { RW_PRACTICE } from '../src/content/questions-rw';
import { TRIAL_QUESTIONS } from '../src/content/questions-trial';
import { validateImport } from '../src/engine/importer';
import type { Question } from '../src/engine/types';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
const flag = (n: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
if (!file) { console.error('Usage: npm run import -- <export.json> [--figures dir] [--dry-run] [--report out.json] [--replace-starter] [--trial-per-domain N]'); process.exit(2); }

const figures = flag('--figures');
const replaceStarter = args.includes('--replace-starter');
const starter: Question[] = replaceStarter ? [] : [...MATH_PRACTICE, ...RW_PRACTICE, ...TRIAL_QUESTIONS];
const input = JSON.parse(readFileSync(file, 'utf8'));
const trialPerDomain = Number(flag('--trial-per-domain') ?? 0) || 0;
const { questions, report } = validateImport(input, {
  existing: starter,
  figureExists: figures ? (src) => existsSync(join(figures, src)) : undefined,
  trialPerDomain,
});

const pad = (s: string | number, n: number) => String(s).padEnd(n);
console.log(`\nIlm 1600 import — ${file}`);
console.log(`Received ${report.received} · accepted ${report.accepted} · rejected ${report.rejected} · duplicates ${report.duplicates.length}\n`);
for (const sec of ['math', 'rw'] as const) {
  const b = report.bySection[sec], r = report.requirements[sec];
  console.log(`${sec === 'math' ? 'Math' : 'Reading and Writing'} (bank after import${replaceStarter ? '' : ', including starter items'})`);
  for (const [d, n] of Object.entries(b.byDomain)) console.log(`  ${pad(d, 22)} practice ${pad(n.practice, 6)} trial ${n.trial}`);
  console.log(`  difficulty (practice): easy ${b.byDifficulty.easy} · medium ${b.byDifficulty.medium} · hard ${b.byDifficulty.hard}`);
  console.log(`  eligible practice ${r.eligiblePractice} / ${r.neededPractice} → missing ${r.missingPractice}`);
  console.log(`  trial reserve ${r.trialReserve} / ${r.neededTrial} → missing ${r.missingTrial}${r.thinTrialDomains.length ? ` (thin: ${r.thinTrialDomains.join(', ')})` : ''}\n`);
}
const errs = report.issues.filter((i) => i.level === 'error');
const warns = report.issues.filter((i) => i.level === 'warning');
const byCode = (list: typeof errs) => Object.entries(list.reduce<Record<string, number>>((m, i) => ((m[i.code] = (m[i.code] ?? 0) + 1), m), {})).map(([k, v]) => `${k} ${v}`).join(', ');
console.log(`Errors (${errs.length}): ${byCode(errs) || 'none'}`);
console.log(`Warnings (${warns.length}): ${byCode(warns) || 'none'}`);
for (const i of [...errs, ...warns].slice(0, 40)) console.log(`  ${i.level === 'error' ? '✗' : '!'} ${i.id}: ${i.message}`);
if (report.issues.length > 40) console.log(`  … ${report.issues.length - 40} more (use --report)`);

const reportPath = flag('--report');
if (reportPath) { writeFileSync(reportPath, JSON.stringify(report, null, 2)); console.log(`\nFull report: ${reportPath}`); }
if (!args.includes('--dry-run')) {
  writeFileSync('src/content/imported-bank.json', JSON.stringify(questions, null, 1));
  console.log(`\nWrote ${questions.length} accepted questions to src/content/imported-bank.json. Rebuild to include them.`);
  // Image figures: copy each referenced file into public/, which every build ships next to the game.
  let copied = 0;
  for (const q of questions) {
    if (q.figure?.kind !== 'image' || /^(data:|https?:)/.test(q.figure.src) || !figures) continue;
    const rel = normalize(q.figure.src).replace(/^(\.\.[/\\])+/, '');
    const from = join(figures, q.figure.src), to = join('public', rel);
    if (!existsSync(from)) continue;
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(from, to);
    copied++;
  }
  if (copied) console.log(`Copied ${copied} figure file(s) into public/ (served at the same paths).`);
  // Pictures embedded in the file (the F&F export embeds them) become files too,
  // so the question bank stays small and the server sends each picture once.
  const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg' };
  let saved = 0;
  for (const q of questions) {
    const m = q.figure?.kind === 'image' ? /^data:(image\/[a-z0-9.+-]+)(;base64)?,(.*)$/is.exec(q.figure.src) : null;
    if (!m || q.figure?.kind !== 'image') continue;
    const ext = EXT[m[1].toLowerCase()];
    if (!ext) { console.log(`  ! ${q.id}: picture type ${m[1]} is not supported; kept inline.`); continue; }
    const bytes = m[2] ? Buffer.from(m[3], 'base64') : Buffer.from(decodeURIComponent(m[3]), 'utf8');
    const name = `figures/imported/${createHash('sha1').update(bytes).digest('hex').slice(0, 16)}.${ext}`;
    mkdirSync(join('public', 'figures', 'imported'), { recursive: true });
    if (!existsSync(join('public', name))) writeFileSync(join('public', name), bytes);
    q.figure.src = name;
    saved++;
  }
  if (saved) {
    writeFileSync('src/content/imported-bank.json', JSON.stringify(questions, null, 1));
    console.log(`Saved ${saved} embedded picture(s) into public/figures/imported/.`);
  }
}
