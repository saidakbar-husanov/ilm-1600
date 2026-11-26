import { useEffect, useRef, useState } from 'react';

/**
 * Built-in scientific calculator. If the host platform exposes Desmos
 * (window.Desmos), the graphing calculator is mounted instead.
 */
export function Calculator({ onClose }: { onClose: () => void }) {
  const desmosRef = useRef<HTMLDivElement>(null);
  const desmos = (globalThis as { Desmos?: { GraphingCalculator: (el: HTMLElement, o?: object) => { destroy(): void } } }).Desmos;
  useEffect(() => {
    if (!desmos || !desmosRef.current) return;
    const calc = desmos.GraphingCalculator(desmosRef.current, { keypad: true, expressions: true });
    return () => calc.destroy();
  }, [desmos]);
  const [expr, setExpr] = useState('');
  const [out, setOut] = useState('');
  const run = (e: string) => {
    try { const v = evaluate(e); setOut(Number.isFinite(v) ? String(Math.round(v * 1e10) / 1e10) : 'Error'); } catch { setOut('Error'); }
  };
  const keys = ['7', '8', '9', '÷', '(', '4', '5', '6', '×', ')', '1', '2', '3', '−', '^', '0', '.', 'π', '+', '√', 'sin', 'cos', 'tan', 'C', '='];
  const press = (k: string) => {
    if (k === 'C') { setExpr(''); setOut(''); return; }
    if (k === '=') { run(expr); return; }
    setExpr((x) => x + (['sin', 'cos', 'tan', '√'].includes(k) ? `${k}(` : k));
  };
  return (
    <div className="calc" role="dialog" aria-label="Calculator">
      <div className="calc-head"><strong>Calculator</strong><button className="link" onClick={onClose}>Close</button></div>
      {desmos ? <div ref={desmosRef} className="desmos" /> : (
        <>
          <input className="calc-input" value={expr} onChange={(e) => setExpr(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') run(expr); }} aria-label="Expression" inputMode="decimal" />
          <output className="calc-out" aria-live="polite">{out || ' '}</output>
          <div className="calc-keys">{keys.map((k) => <button key={k} onClick={() => press(k)} className={k === '=' ? 'eq' : ''}>{k}</button>)}</div>
          <p className="fine">Trig uses degrees.</p>
        </>
      )}
    </div>
  );
}

/** Small recursive-descent evaluator: + − × ÷ ^ ( ) √ sin cos tan π, degrees. */
export function evaluate(src: string): number {
  const s = src.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/π/g, 'p').replace(/√/g, 'r').replace(/\s+/g, '');
  let i = 0;
  const peek = () => s[i];
  const eat = (c: string) => { if (s[i] === c) { i++; return true; } return false; };
  const num = (): number => {
    const m = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i));
    if (!m) throw new Error('num');
    i += m[0].length;
    return parseFloat(m[0]);
  };
  const atom = (): number => {
    if (eat('-')) return -atom();
    if (eat('(')) { const v = expr(); eat(')'); return v; }
    if (eat('p')) return Math.PI;
    if (eat('r')) { eat('('); const v = expr(); eat(')'); return Math.sqrt(v); }
    for (const f of ['sin', 'cos', 'tan'] as const) {
      if (s.startsWith(f, i)) { i += 3; eat('('); const v = expr(); eat(')'); return Math[f]((v * Math.PI) / 180); }
    }
    return num();
  };
  const pow = (): number => { const b = atom(); return eat('^') ? Math.pow(b, pow()) : b; };
  const term = (): number => { let v = pow(); for (;;) { if (eat('*')) v *= pow(); else if (eat('/')) v /= pow(); else if (peek() === '(' || peek() === 'p') v *= pow(); else return v; } };
  const expr = (): number => { let v = term(); for (;;) { if (eat('+')) v += term(); else if (eat('-')) v -= term(); else return v; } };
  const v = expr();
  if (i < s.length) throw new Error('trailing');
  return v;
}
