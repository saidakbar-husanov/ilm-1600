// Prints the simulated journey for easy-only, mixed and hard-heavy learners.
//   npm run simulate
import { firstDayInCity, simulateLearner, type LearnerProfile } from '../src/engine/simulate';

const days = [1, 5, 10, 11, 15, 20, 23, 24, 30, 38, 39, 45, 49, 50, 55, 60];
console.log('34 distinct correct per section per active day, 85% accuracy, misses reviewed next day.\n');
for (const p of ['easy-only', 'mixed', 'hard-heavy'] as LearnerProfile[]) {
  const rows = simulateLearner(p, { days: 62 });
  const f = firstDayInCity(rows);
  console.log(`${p}: Astana day ${f.astana}, Dubai day ${f.dubai}, London day ${f.london}, New York day ${f.newyork}`);
  console.log('  day   math   r&w   journey  city       math#  r&w#  bonus(m/r)');
  for (const d of days) {
    const r = rows[d - 1];
    console.log(`  ${String(d).padStart(3)}  ${String(r.math).padStart(5)} ${String(r.rw).padStart(5)} ${String(r.overall).padStart(8)}  ${r.city.padEnd(9)} ${String(r.mathDistinct).padStart(6)} ${String(r.rwDistinct).padStart(5)}  ${r.mathBonus.toFixed(0)}/${r.rwBonus.toFixed(0)}`);
  }
  console.log('');
}
