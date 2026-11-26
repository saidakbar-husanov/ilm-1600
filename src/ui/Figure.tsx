import type { Figure as FigureT } from '../engine/types';

/** Precise flat figures: tables, labelled right triangles, line graphs, images. */
export function Figure({ f }: { f: FigureT }) {
  if (f.kind === 'table') {
    return (
      <figure className="fig-table">
        <figcaption>{f.caption}</figcaption>
        <div className="scroll">
          <table>
            <thead><tr>{f.columns.map((c, i) => <th key={i} scope="col">{c}</th>)}</tr></thead>
            <tbody>{f.rows.map((r, i) => <tr key={i}>{r.map((c, j) => (j === 0 ? <th key={j} scope="row">{c}</th> : <td key={j}>{c}</td>))}</tr>)}</tbody>
          </table>
        </div>
      </figure>
    );
  }
  if (f.kind === 'right-triangle') {
    return (
      <figure className="fig-svg">
        <svg viewBox="0 0 320 200" role="img" aria-label={`Right triangle: side opposite the angle ${f.angle} is ${f.opposite}, adjacent side is ${f.adjacent}, hypotenuse is ${f.hypotenuse}.`}>
          <path d="M30 170 L270 170 L270 30 Z" fill="var(--fig-fill)" stroke="var(--ink)" strokeWidth="2.5" />
          <path d="M256 170 v-14 h14" fill="none" stroke="var(--ink)" strokeWidth="2" />
          <path d="M70 170 A40 40 0 0 0 64 150" fill="none" stroke="var(--cobalt)" strokeWidth="2.5" />
          <text x="82" y="160" className="fig-label accent">{f.angle}</text>
          <text x="150" y="192" className="fig-label" textAnchor="middle">{f.adjacent}</text>
          <text x="280" y="104" className="fig-label">{f.opposite}</text>
          <text x="130" y="88" className="fig-label" textAnchor="middle" transform="rotate(-30 130 88)">{f.hypotenuse}</text>
        </svg>
      </figure>
    );
  }
  if (f.kind === 'line-graph') {
    const all = f.series.flatMap((s) => s.points);
    const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(0, ...ys), y1 = Math.max(...ys);
    const X = (x: number) => 40 + ((x - x0) / (x1 - x0 || 1)) * 260;
    const Y = (y: number) => 170 - ((y - y0) / (y1 - y0 || 1)) * 150;
    return (
      <figure className="fig-svg">
        <figcaption>{f.caption}</figcaption>
        <svg viewBox="0 0 320 200" role="img" aria-label={f.caption}>
          <path d={`M40 20 V170 H300`} fill="none" stroke="var(--muted)" />
          {f.series.map((s, i) => <polyline key={s.name} fill="none" stroke={i ? 'var(--turq)' : 'var(--cobalt)'} strokeWidth="2.5" points={s.points.map((p) => `${X(p[0])},${Y(p[1])}`).join(' ')} />)}
          <text x="170" y="196" textAnchor="middle" className="fig-label small">{f.xLabel}</text>
          <text x="12" y="100" className="fig-label small" transform="rotate(-90 12 100)" textAnchor="middle">{f.yLabel}</text>
        </svg>
      </figure>
    );
  }
  return <figure className="fig-img"><img src={f.src} alt={f.alt} /></figure>;
}
