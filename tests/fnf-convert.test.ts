// F&F SAT → Ilm 1600 converter: math, rich text, tables, pictures and the import pipeline.
import test from 'node:test';
import assert from 'node:assert/strict';
import { convertFnf, isFnfExport, latexAnswerToAscii, latexToUnicode, richToText, FNF_EXPORT_FORMAT } from '../src/engine/fnf-convert';
import { validateImport } from '../src/engine/importer';

const u = (s: string) => latexToUnicode(s).text;

test('LaTeX math becomes readable Unicode', () => {
  assert.equal(u('\\frac{3}{4}'), '3/4');
  assert.equal(u('x^2 + 2x - 3 = 0'), 'x² + 2x − 3 = 0');
  assert.equal(u('\\sqrt{x+1}'), '√(x + 1)');
  assert.equal(u('\\frac{x+1}{x-2}'), '(x + 1)/(x − 2)');
  assert.equal(u('\\frac{1}{2}x + 3'), '(1/2)x + 3');
  assert.equal(u('y = 2^{x}'), 'y = 2ˣ');
  assert.equal(u('a_{n} = a_1 + (n-1)d'), 'aₙ = a₁ + (n − 1)d');
  assert.equal(u('10^{-3} + (-2) - x^{n-1}'), '10⁻³ + (−2) − xⁿ⁻¹');
  assert.equal(u('(2,5)'), '(2, 5)');
  assert.equal(u('10^{-3} + (-2) - x^{n-1}'), '10⁻³ + (−2) − xⁿ⁻¹');
  assert.equal(u('(2,5)'), '(2, 5)');
  assert.equal(u('m\\angle ABC = 40^\\circ'), 'm∠ABC = 40°');
  assert.equal(u('1{,}200 \\le x \\le 3\\pi'), '1,200 ≤ x ≤ 3π');
  assert.equal(u('\\left( \\frac{2}{3} \\right)^{2}'), '(2/3)²');
  assert.equal(u('\\text{ cm}^2'), 'cm²');
  assert.equal(u('f(x) = x^{10}'), 'f(x) = x¹⁰');
  assert.equal(u('x^{2y}'), 'x²ʸ');
  assert.equal(u('x^{2q}'), 'x^(2q)');
  assert.equal(u('\\overline{AB}'), 'A̅B̅');
  assert.equal(u('\\sqrt[3]{27}'), '³√27');
  assert.ok(latexToUnicode('\\begin{cases} x+y=3 \\\\ x-y=1 \\end{cases}').complex, 'systems laid out with cases are flagged for a human check');
  assert.equal(latexAnswerToAscii('\\(\\frac{3}{4}\\)'), '3/4');
  assert.equal(latexAnswerToAscii('−2.5'), '-2.5');
});

test('F&F rich text becomes plain text with tables and pictures pulled out', () => {
  const r = richToText('<p>The <strong>table</strong> shows sales.</p><p><strong>Monthly sales</strong></p><table><thead><tr><th>Month</th><th>Units</th></tr></thead><tbody><tr><td>May</td><td>1,200</td></tr></tbody></table><p>Solve \\(3x &lt; 12\\) and <u>underline</u> &amp; more.</p><img src="/api/question-media/abc" alt="Graph of f">');
  assert.equal(r.text, 'The table shows sales.\n\nSolve 3x < 12 and [[underline]] & more.');
  assert.deepEqual(r.tables[0], { kind: 'table', caption: 'Monthly sales', columns: ['Month', 'Units'], rows: [['May', '1,200']] });
  assert.deepEqual(r.images, [{ src: '/api/question-media/abc', alt: 'Graph of f' }]);
  assert.equal(richToText('If 3x − 7 = 11, what is 6x + 1?').text, 'If 3x − 7 = 11, what is 6x + 1?', 'plain text passes through');
});

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const row = (over: Record<string, unknown>) => ({
  id: 1, section: 'math', category: 'Algebra', subcategory: 'Linear equations in one variable', difficulty: 3, type: 'mcq', passage: null,
  prompt: 'If \\(3x - 7 = 11\\), what is \\(6x + 1\\)?', choices: { A: '13', B: '25', C: '37', D: '43' }, answer: 'C',
  explanation: '<p>\\(3x = 18\\), so \\(x = 6\\) and \\(6x + 1 = 37\\). Check by substituting back into the equation.</p>', scope: 'BANK', ...over,
});

test('the F&F admin export converts and imports, with every gap reported', () => {
  const file = {
    format: FNF_EXPORT_FORMAT,
    questions: [
      row({}),
      row({ id: 2, section: 'ebrw', category: 'Craft and Structure', subcategory: 'Words in context', difficulty: 2, prompt: 'Which choice completes the text?', passage: '<p>The results were ______ .</p>', choices: { A: 'tentative', B: 'loud', C: 'green', D: 'square' }, answer: 'A', explanation: 'Tentative fits a cautious, early claim; the others do not describe results.' }),
      row({ id: 3, type: 'spr', choices: null, answer: '\\(\\frac{3}{4}\\)', acceptableAnswers: ['.75', '0.75'], prompt: 'What is the slope of the line shown?', questionImage: '/api/question-media/k1' }),
      row({ id: 4, choiceImages: { A: '/api/question-media/z' } }),
      row({ id: 5, questionImage: '/api/question-media/missing' }),
      row({ id: 6, scope: 'RETIRED' }),
      row({ id: 7, category: 'Problem Solving and Data Analysis', subcategory: 'Percentages', difficulty: 4, prompt: 'What percent of x is y?' }),
    ],
    media: { '/api/question-media/k1': PNG },
  };
  assert.ok(isFnfExport(file) && isFnfExport(file.questions) && !isFnfExport({ format: 'ilm1600-question-import@1', questions: [] }));
  const { questions, report } = validateImport(file);
  assert.deepEqual(questions.map((q) => q.id), ['fnf-1', 'fnf-2', 'fnf-3', 'fnf-7']);
  assert.equal(report.received, 7);
  assert.equal(report.rejected, 3);
  const [m, e, spr, psda] = questions;
  assert.equal(m.stem, 'If 3x − 7 = 11, what is 6x + 1?');
  assert.equal(m.difficulty, 'medium');
  assert.equal(e.section, 'rw');
  assert.equal(e.difficulty, 'easy');
  assert.equal(e.passage, 'The results were ______ .');
  assert.deepEqual(spr.answer, { kind: 'numeric', accepted: ['3/4', '.75', '0.75'] });
  assert.equal(spr.figure?.kind, 'image');
  assert.equal(psda.domain, 'psda');
  assert.equal(psda.difficulty, 'hard');
  const codes = report.issues.map((i) => `${i.id}:${i.code}`);
  assert.ok(codes.includes('fnf-4:fnf-choice-images'));
  assert.ok(codes.includes('fnf-5:fnf-image-missing'));
  assert.ok(codes.includes('fnf-6:fnf-retired'));
});

test('a fixed trial reserve can be set aside per domain, never more than half of it', () => {
  const rows = Array.from({ length: 30 }, (_, i) => row({ id: 100 + i, prompt: `Question ${i}: if \\(x + ${i} = ${i + 5}\\), what is x?`, difficulty: i % 3 === 0 ? 2 : 4 }));
  const a = convertFnf({ format: FNF_EXPORT_FORMAT, questions: rows, media: {} }, { trialPerDomain: 10 });
  const b = convertFnf({ format: FNF_EXPORT_FORMAT, questions: rows, media: {} }, { trialPerDomain: 10 });
  const trial = (c: typeof a) => c.items.filter((x) => x.pool === 'trial').map((x) => x.id);
  assert.equal(trial(a).length, 10);
  assert.deepEqual(trial(a), trial(b), 'the same questions every time');
  assert.ok(a.items.filter((x) => x.pool === 'trial').every((x) => x.difficulty !== 'easy'), 'medium and hard first');
  const few = convertFnf({ format: FNF_EXPORT_FORMAT, questions: rows.slice(0, 6), media: {} }, { trialPerDomain: 10 });
  assert.equal(trial(few).length, 3);
});

test('spacing follows LaTeX: none after symbol commands, around relations, after functions', () => {
  assert.equal(u('\\pi r^2 h'), 'πr²h');
  assert.equal(u('x\\le5'), 'x ≤ 5');
  assert.equal(u('2 \\cdot 3'), '2 · 3');
  assert.equal(u('\\sin x = \\cos(90^\\circ - x)'), 'sin x = cos(90° − x)');
  assert.equal(u('\\triangle ABC \\cong \\triangle DEF'), '△ABC ≅ △DEF');
});
