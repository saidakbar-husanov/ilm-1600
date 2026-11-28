import type { Question } from '../engine/types';

// Original Ilm 1600 starter items. Every passage, number and scenario was written
// for this game; nothing is copied from released SAT forms.
const SRC = { origin: 'ilm1600-starter', version: 1 };
type Q = Omit<Question, 'section' | 'pool' | 'source'>;
const m = (q: Q): Question => ({ ...q, section: 'math', pool: 'practice', source: SRC });
const ABCD = (a: string, b: string, c: string, d: string) => [
  { id: 'A' as const, text: a }, { id: 'B' as const, text: b }, { id: 'C' as const, text: c }, { id: 'D' as const, text: d },
];

export const MATH_PRACTICE: Question[] = [
  // ---------------- Algebra ----------------
  m({
    id: 'tk-m-01', domain: 'algebra', skill: 'linear-models', difficulty: 'easy', type: 'mc', city: 'tashkent',
    stem: "Tashkent Metro is testing a group pass for school trips. Plan A charges 2,000 so'm per passenger. Plan B charges a fixed 36,000 so'm for the group plus 800 so'm per passenger. Which equation gives the total cost C, in so'm, of Plan B for p passengers?",
    choices: ABCD('C = 36,000p + 800', 'C = 800p + 36,000', 'C = 36,800p', 'C = 2,000p + 36,000'),
    answer: { kind: 'choice', correct: 'B' },
    explanation: {
      en: "The 36,000 so'm fee is paid once, so it is the constant term. Each passenger adds 800 so'm, so the variable term is 800p. Together: C = 800p + 36,000.",
      uz: "36 000 soʻmlik toʻlov bir marta toʻlanadi — bu ozod had. Har bir yoʻlovchi 800 soʻm qoʻshadi, shuning uchun C = 800p + 36 000.",
      ru: "Сбор 36 000 сумов платится один раз — это свободный член. Каждый пассажир добавляет 800 сумов, поэтому C = 800p + 36 000.",
      whyWrong: {
        A: 'This swaps the roles: it charges 36,000 per passenger and 800 once.',
        C: 'This adds the fee to the per-passenger price, as if every passenger paid the fee.',
        D: "This uses Plan A's per-passenger price inside Plan B.",
      },
    },
  }),
  m({
    id: 'tk-m-02', domain: 'algebra', skill: 'linear-systems', difficulty: 'medium', type: 'spr', city: 'tashkent', explainer: 'break-even',
    stem: "Plan A costs 2,000p so'm and Plan B costs 800p + 36,000 so'm for a group of p passengers. For how many passengers do the two plans cost the same amount?",
    answer: { kind: 'numeric', accepted: ['30'] },
    explanation: {
      en: "Set the costs equal: 2,000p = 800p + 36,000. Subtract 800p from both sides: 1,200p = 36,000, so p = 30. Check: at 30 passengers both plans cost 60,000 so'm.",
      uz: "Narxlarni tenglang: 2 000p = 800p + 36 000 → 1 200p = 36 000 → p = 30. 30 yoʻlovchida ikkala reja ham 60 000 soʻm turadi.",
      ru: "Приравняйте стоимости: 2 000p = 800p + 36 000 → 1 200p = 36 000 → p = 30. При 30 пассажирах оба плана стоят 60 000 сумов.",
    },
  }),
  m({
    id: 'tk-m-03', domain: 'algebra', skill: 'linear-inequalities', difficulty: 'medium', type: 'mc', city: 'tashkent',
    stem: "For which numbers of passengers p is Plan B (800p + 36,000 so'm) cheaper than Plan A (2,000p so'm)?",
    choices: ABCD('For every value of p, because 800 is less than 2,000', 'Only when p < 30', 'Only when p > 30', 'Only when p = 30'),
    answer: { kind: 'choice', correct: 'C' },
    explanation: {
      en: "Plan B is cheaper when 800p + 36,000 < 2,000p. Subtract 800p: 36,000 < 1,200p, so p > 30. The lower per-passenger price only pays off after it has covered the 36,000 so'm fee.",
      uz: "800p + 36 000 < 2 000p → 36 000 < 1 200p → p > 30. Arzon narx avval 36 000 soʻmlik toʻlovni qoplashi kerak.",
      ru: "800p + 36 000 < 2 000p → 36 000 < 1 200p → p > 30. Низкая цена за пассажира окупается только после покрытия сбора 36 000 сумов.",
      whyWrong: {
        A: "It compares only the per-passenger prices and ignores the fee. For 10 passengers, Plan B costs 44,000 so'm but Plan A costs 20,000.",
        B: 'This reverses the inequality: below 30 passengers, Plan A is cheaper.',
        D: 'At exactly 30 passengers the plans cost the same, so neither is cheaper.',
      },
    },
  }),
  m({
    id: 'alg-04', domain: 'algebra', skill: 'linear-equations', difficulty: 'easy', type: 'spr', city: 'tashkent',
    stem: 'If 3(x − 4) = 2x + 5, what is the value of x?',
    answer: { kind: 'numeric', accepted: ['17'] },
    explanation: {
      en: 'Distribute: 3x − 12 = 2x + 5. Subtract 2x from both sides and add 12: x = 17. Check: 3(17 − 4) = 39 and 2(17) + 5 = 39.',
      uz: 'Qavsni oching: 3x − 12 = 2x + 5. Ikkala tomondan 2x ni ayiring va 12 qoʻshing: x = 17.',
      ru: 'Раскройте скобки: 3x − 12 = 2x + 5. Вычтите 2x и прибавьте 12 к обеим частям: x = 17.',
    },
  }),
  m({
    id: 'alg-05', domain: 'algebra', skill: 'linear-systems', difficulty: 'medium', type: 'spr', city: 'astana',
    stem: '2x + y = 11\nx − y = 1\nIf (x, y) is the solution to the system of equations above, what is the value of xy?',
    answer: { kind: 'numeric', accepted: ['12'] },
    explanation: {
      en: 'Add the equations to eliminate y: 3x = 12, so x = 4. Then y = x − 1 = 3, and xy = 4 × 3 = 12.',
      uz: 'Tenglamalarni qoʻshing: 3x = 12, x = 4. Keyin y = 3, demak xy = 12.',
      ru: 'Сложите уравнения: 3x = 12, x = 4. Тогда y = 3, и xy = 12.',
    },
  }),
  m({
    id: 'alg-06', domain: 'algebra', skill: 'linear-functions', difficulty: 'medium', type: 'mc', city: 'tashkent', vocab: ['y-intercept'],
    stem: 'In the xy-plane, line ℓ has a slope of −3 and passes through the point (2, 5). What is the y-intercept of line ℓ?',
    choices: ABCD('(0, −1)', '(0, 5)', '(0, 11)', '(11/3, 0)'),
    answer: { kind: 'choice', correct: 'C' },
    explanation: {
      en: 'Use y = mx + b with m = −3 and the point (2, 5): 5 = −3(2) + b, so b = 11. The line crosses the y-axis at (0, 11).',
      uz: 'y = mx + b ga m = −3 va (2, 5) nuqtani qoʻying: 5 = −6 + b, b = 11. Toʻgʻri chiziq y oʻqini (0, 11) da kesadi.',
      ru: 'Подставьте m = −3 и точку (2, 5) в y = mx + b: 5 = −6 + b, b = 11. Прямая пересекает ось y в точке (0, 11).',
      whyWrong: {
        A: 'This comes from 5 + (−3)(2): the slope term was added instead of subtracted when solving for b.',
        B: 'That is the y-coordinate of the given point, not where the line crosses the y-axis.',
        D: '(11/3, 0) is the x-intercept, where the line crosses the x-axis.',
      },
    },
  }),
  m({
    id: 'alg-07', domain: 'algebra', skill: 'linear-systems', difficulty: 'hard', type: 'spr', city: 'london',
    stem: '4x − 6y = 10\nkx − 9y = 15\nIn the system above, k is a constant. For what value of k does the system have infinitely many solutions?',
    answer: { kind: 'numeric', accepted: ['6'] },
    explanation: {
      en: 'Infinitely many solutions means both equations describe the same line, so one is a multiple of the other. The y-coefficients give the factor: −9 ÷ (−6) = 1.5. The constants agree (10 × 1.5 = 15), so k = 4 × 1.5 = 6.',
      uz: 'Cheksiz koʻp yechim — ikkala tenglama bitta chiziq. Koeffitsiyent: −9 ÷ (−6) = 1,5; demak k = 4 × 1,5 = 6.',
      ru: 'Бесконечно много решений — уравнения задают одну прямую. Множитель: −9 ÷ (−6) = 1,5, поэтому k = 4 × 1,5 = 6.',
    },
  }),

  // ---------------- Advanced Math ----------------
  m({
    id: 'adv-01', domain: 'advanced-math', skill: 'quadratic-equations', difficulty: 'medium', type: 'mc', city: 'tashkent',
    stem: 'What are all the solutions to the equation x² = 2x?',
    choices: ABCD('2 only', '0 only', '0 and 2', '−2 and 2'),
    answer: { kind: 'choice', correct: 'C' },
    explanation: {
      en: 'Move every term to one side: x² − 2x = 0. Factor: x(x − 2) = 0, so x = 0 or x = 2. Dividing both sides by x is only allowed when x ≠ 0 — and that division is exactly what loses the solution x = 0.',
      uz: 'x² − 2x = 0 → x(x − 2) = 0 → x = 0 yoki x = 2. x ga boʻlish x ≠ 0 deb faraz qiladi va x = 0 yechimini yoʻqotadi.',
      ru: 'x² − 2x = 0 → x(x − 2) = 0 → x = 0 или x = 2. Деление на x предполагает x ≠ 0 и теряет решение x = 0.',
      whyWrong: {
        A: 'Dividing both sides by x silently assumes x ≠ 0, which throws away x = 0.',
        B: 'This uses one factor but drops x − 2 = 0.',
        D: 'x = −2 gives 4 = −4, which is false.',
      },
    },
  }),
  m({
    id: 'adv-02', domain: 'advanced-math', skill: 'quadratic-equations', difficulty: 'medium', type: 'spr', city: 'tashkent',
    stem: 'What is the product of all solutions to the equation 5x² = 15x?',
    answer: { kind: 'numeric', accepted: ['0'] },
    explanation: {
      en: 'Rewrite as 5x² − 15x = 0 and factor: 5x(x − 3) = 0. The solutions are 0 and 3, so their product is 0. Dividing by x first would leave only x = 3 and the wrong product, 3.',
      uz: '5x² − 15x = 0 → 5x(x − 3) = 0 → yechimlar 0 va 3, koʻpaytmasi 0.',
      ru: '5x² − 15x = 0 → 5x(x − 3) = 0 → корни 0 и 3, их произведение 0.',
    },
  }),
  m({
    id: 'adv-03', domain: 'advanced-math', skill: 'quadratic-vertex', difficulty: 'easy', type: 'mc', city: 'london', explainer: 'bridge-parabola', vocab: ['vertex'],
    stem: 'The height h, in meters, of a footbridge arch above the river is modeled by h(x) = −0.02(x − 40)² + 32, where x is the horizontal distance, in meters, from the left bank. What is the maximum height of the arch?',
    choices: ABCD('0.02 meters', '32 meters', '40 meters', '80 meters'),
    answer: { kind: 'choice', correct: 'B' },
    explanation: {
      en: 'The function is in vertex form a(x − h)² + k. Because a = −0.02 is negative, the parabola opens downward, so its vertex (40, 32) is the highest point. The maximum height is 32 meters, reached 40 meters from the left bank.',
      uz: 'Funksiya uch shaklida: a < 0, parabola pastga ochiladi, eng yuqori nuqta — uchi (40, 32). Maksimal balandlik 32 metr.',
      ru: 'Функция записана через вершину: a < 0, ветви вниз, наивысшая точка — вершина (40, 32). Максимальная высота 32 метра.',
      whyWrong: {
        A: '−0.02 controls how wide the arch is, not how high it is.',
        C: '40 meters is the horizontal position of the highest point, not its height.',
        D: '80 meters is the span of the arch from bank to bank.',
      },
    },
  }),
  m({
    id: 'adv-04', domain: 'advanced-math', skill: 'quadratic-zeros', difficulty: 'medium', type: 'spr', city: 'london',
    stem: 'The arch is modeled by h(x) = −0.02(x − 40)² + 32. It meets the water where h(x) = 0. What is the distance, in meters, between the two points where the arch meets the water?',
    answer: { kind: 'numeric', accepted: ['80'] },
    explanation: {
      en: 'Set h(x) = 0: 0.02(x − 40)² = 32, so (x − 40)² = 1,600 and x − 40 = ±40. The arch meets the water at x = 0 and x = 80, which are 80 meters apart and symmetric about the vertex at x = 40.',
      uz: 'h(x) = 0: (x − 40)² = 1 600, x − 40 = ±40, x = 0 va x = 80. Oraliq 80 metr.',
      ru: 'h(x) = 0: (x − 40)² = 1 600, x − 40 = ±40, x = 0 и x = 80. Пролёт 80 метров.',
    },
  }),
  m({
    id: 'adv-05', domain: 'advanced-math', skill: 'exponential-models', difficulty: 'easy', type: 'mc', city: 'dubai',
    stem: 'A desalination plant produced 1,200 megaliters of water in its first year. Its output increases by 5% each year. Which function gives the output P, in megaliters, t years after the first year?',
    choices: ABCD('P(t) = 1,200(0.05)ᵗ', 'P(t) = 1,200(1.05)ᵗ', 'P(t) = 1,200 + 0.05t', 'P(t) = 1,200(1.5)ᵗ'),
    answer: { kind: 'choice', correct: 'B' },
    explanation: {
      en: 'A 5% increase multiplies the output by 1 + 0.05 = 1.05 each year, so after t years P(t) = 1,200(1.05)ᵗ.',
      uz: '5% oʻsish har yili 1,05 ga koʻpaytirish demak: P(t) = 1 200(1,05)ᵗ.',
      ru: 'Рост на 5% означает умножение на 1,05 каждый год: P(t) = 1 200(1,05)ᵗ.',
      whyWrong: {
        A: 'Multiplying by 0.05 would keep only 5% of the output each year.',
        C: 'This adds 0.05 megaliters per year — linear growth, and far too small.',
        D: '1.5 represents 50% growth per year.',
      },
    },
  }),
  m({
    id: 'adv-06', domain: 'advanced-math', skill: 'quadratic-vertex', difficulty: 'medium', type: 'spr', city: 'tashkent',
    stem: 'f(x) = x² − 6x + 5\nWhat is the minimum value of the function f defined above?',
    answer: { kind: 'numeric', accepted: ['-4'] },
    explanation: {
      en: 'Complete the square: x² − 6x + 5 = (x − 3)² − 4. Because (x − 3)² is never negative, the smallest value of f(x) is −4, reached at x = 3.',
      uz: 'Toʻliq kvadrat: (x − 3)² − 4. Eng kichik qiymat −4, x = 3 da.',
      ru: 'Выделите полный квадрат: (x − 3)² − 4. Наименьшее значение −4 при x = 3.',
    },
  }),
  m({
    id: 'adv-07', domain: 'advanced-math', skill: 'polynomial-factors', difficulty: 'hard', type: 'spr', city: 'newyork',
    stem: 'p(x) = x³ − 2x² + kx − 6\nIn the polynomial above, k is a constant. If x − 3 is a factor of p(x), what is the value of k?',
    answer: { kind: 'numeric', accepted: ['-1'] },
    explanation: {
      en: 'If x − 3 is a factor, then p(3) = 0. Substitute: 27 − 18 + 3k − 6 = 0, so 3 + 3k = 0 and k = −1.',
      uz: 'x − 3 koʻpaytuvchi boʻlsa, p(3) = 0: 27 − 18 + 3k − 6 = 0 → k = −1.',
      ru: 'Если x − 3 — множитель, то p(3) = 0: 27 − 18 + 3k − 6 = 0 → k = −1.',
    },
  }),

  // ---------------- Problem-Solving and Data Analysis ----------------
  m({
    id: 'ny-m-01', domain: 'psda', skill: 'percentages', difficulty: 'medium', type: 'spr', city: 'newyork', explainer: 'subway-data',
    stem: "A city's average weekday subway ridership rose from 3.2 million riders to 3.6 million riders. By what percent did ridership increase? (Enter your answer without the % sign.)",
    answer: { kind: 'numeric', accepted: ['12.5'] },
    explanation: {
      en: 'Percent increase = (new − original) ÷ original × 100 = (3.6 − 3.2) ÷ 3.2 × 100 = 12.5%. Divide by the original value; dividing by the new value would give about 11.1%.',
      uz: 'Foiz oʻsish = (yangi − eski) ÷ eski × 100 = 0,4 ÷ 3,2 × 100 = 12,5%.',
      ru: 'Процент роста = (новое − исходное) ÷ исходное × 100 = 0,4 ÷ 3,2 × 100 = 12,5%.',
    },
  }),
  m({
    id: 'ny-m-02', domain: 'psda', skill: 'inference-margin-of-error', difficulty: 'medium', type: 'mc', city: 'newyork', vocab: ['margin-of-error'],
    stem: 'A random sample of 1,000 subway riders was surveyed, and 62% said they support adding late-night express trains. The margin of error for the estimate is 3 percentage points. Which conclusion is most appropriate?',
    choices: ABCD(
      'Exactly 62% of all riders support the trains.',
      'It is plausible that between 59% and 65% of all riders support the trains.',
      'Between 59% and 65% of the 1,000 surveyed riders support the trains.',
      'At least 65% of all riders support the trains.',
    ),
    answer: { kind: 'choice', correct: 'B' },
    explanation: {
      en: 'A sample estimate with a margin of error gives a plausible range for the whole population: 62% ± 3 points, or 59% to 65% of all riders. It does not make the population value exact.',
      uz: 'Xatolik chegarasi butun aholi uchun ehtimoliy oraliq beradi: 62% ± 3, yaʼni 59%–65%.',
      ru: 'Погрешность задаёт правдоподобный диапазон для всей совокупности: 62% ± 3, то есть 59%–65%.',
      whyWrong: {
        A: 'A sample estimate is not exact; the margin of error exists because samples vary.',
        C: 'We already know exactly what the sample said (62%); the interval describes the population.',
        D: '65% is the top of the plausible range, not a minimum.',
      },
    },
  }),
  m({
    id: 'ny-m-03', domain: 'psda', skill: 'rates-units', difficulty: 'easy', type: 'spr', city: 'newyork',
    stem: 'An express train travels 18 kilometers in 24 minutes. What is its average speed, in kilometers per hour?',
    answer: { kind: 'numeric', accepted: ['45'] },
    explanation: {
      en: 'Convert the time to hours: 24 minutes = 24 ÷ 60 = 0.4 hour. Speed = distance ÷ time = 18 ÷ 0.4 = 45 kilometers per hour.',
      uz: '24 daqiqa = 0,4 soat. Tezlik = 18 ÷ 0,4 = 45 km/soat.',
      ru: '24 минуты = 0,4 часа. Скорость = 18 ÷ 0,4 = 45 км/ч.',
    },
  }),
  m({
    id: 'db-m-03', domain: 'psda', skill: 'center-spread', difficulty: 'easy', type: 'spr', city: 'dubai',
    stem: 'A household recorded its daily water use, in liters, for five days: 410, 380, 450, 400, 360. What was the mean daily water use, in liters?',
    answer: { kind: 'numeric', accepted: ['400'] },
    explanation: {
      en: 'Mean = total ÷ number of days = (410 + 380 + 450 + 400 + 360) ÷ 5 = 2,000 ÷ 5 = 400 liters.',
      uz: 'Oʻrtacha = yigʻindi ÷ kunlar soni = 2 000 ÷ 5 = 400 litr.',
      ru: 'Среднее = сумма ÷ число дней = 2 000 ÷ 5 = 400 литров.',
    },
  }),
  m({
    id: 'ds-05', domain: 'psda', skill: 'probability-conditional', difficulty: 'medium', type: 'mc', city: 'astana',
    stem: 'A survey of 200 visitors near an observation tower is summarized in the table. If a student from the survey is selected at random, what is the probability that the student visited the observation deck?',
    figure: { kind: 'table', caption: 'Visitors surveyed near the tower', columns: ['', 'Visited the deck', 'Did not visit', 'Total'], rows: [['Students', 48, 32, 80], ['Adults', 66, 54, 120], ['Total', 114, 86, 200]] },
    choices: ABCD('48/200', '48/114', '3/5', '57/100'),
    answer: { kind: 'choice', correct: 'C' },
    explanation: {
      en: "The condition 'a student' limits the group to the 80 students. Of them, 48 visited the deck, so the probability is 48/80 = 3/5.",
      uz: 'Shart faqat 80 nafar talabani oladi; ulardan 48 tasi kuzatuv maydonchasiga chiqqan: 48/80 = 3/5.',
      ru: 'Условие оставляет только 80 студентов; из них 48 поднялись на площадку: 48/80 = 3/5.',
      whyWrong: {
        A: 'This divides by all 200 visitors instead of only the 80 students.',
        B: 'That is the probability a deck visitor is a student — the condition is reversed.',
        D: '114/200 is the share of all visitors who visited the deck.',
      },
    },
  }),
  m({
    id: 'ds-06', domain: 'psda', skill: 'scatterplots-linear-models', difficulty: 'medium', type: 'mc', city: 'dubai', vocab: ['rate-of-change'],
    stem: 'For a set of summer days, a line of best fit models the daily water use W, in thousands of liters, at a city park as W = 0.8T + 12, where T is the high temperature in degrees Celsius. Which statement is the best interpretation of 0.8 in this context?',
    choices: ABCD(
      'The predicted water use is 0.8 thousand liters when the high temperature is 0°C.',
      'For each increase of 1°C in the high temperature, the predicted water use increases by 0.8 thousand liters.',
      'For each increase of 0.8°C in the high temperature, the predicted water use increases by 1 thousand liters.',
      'The park uses 0.8 thousand liters more water each day than the day before.',
    ),
    answer: { kind: 'choice', correct: 'B' },
    explanation: {
      en: 'In a linear model the coefficient of T is the rate of change (slope): predicted W rises by 0.8 thousand liters for every 1°C increase in T. The 12 is the predicted value when T = 0.',
      uz: 'T oldidagi koeffitsiyent — oʻzgarish tezligi: harorat 1°C oshsa, W 0,8 ming litrga oshadi.',
      ru: 'Коэффициент при T — скорость изменения: при росте температуры на 1°C W растёт на 0,8 тыс. литров.',
      whyWrong: {
        A: 'That describes the y-intercept, and the intercept is 12, not 0.8.',
        C: 'This reverses the rate.',
        D: 'The model links water use to temperature, not to the passage of days.',
      },
    },
  }),
  m({
    id: 'ds-07', domain: 'psda', skill: 'weighted-averages', difficulty: 'hard', type: 'spr', city: 'london',
    stem: 'In one survey, 30% of 400 London commuters said they cycle to work. In a second survey, 45% of 600 different commuters said they cycle to work. What percent of all 1,000 commuters surveyed said they cycle to work? (Enter your answer without the % sign.)',
    answer: { kind: 'numeric', accepted: ['39'] },
    explanation: {
      en: 'Convert each percent to a count: 0.30 × 400 = 120 and 0.45 × 600 = 270. Together 390 of 1,000 commuters cycle, which is 39%. Averaging 30% and 45% (37.5%) ignores that the second survey is larger.',
      uz: '0,30 × 400 = 120, 0,45 × 600 = 270; jami 390/1 000 = 39%.',
      ru: '0,30 × 400 = 120, 0,45 × 600 = 270; всего 390 из 1 000 = 39%.',
    },
  }),

  // ---------------- Geometry and Trigonometry ----------------
  m({
    id: 'as-m-01', domain: 'geometry-trig', skill: 'right-triangle-trig', difficulty: 'medium', type: 'spr', city: 'astana', explainer: 'tower-trig',
    stem: 'A surveyor stands on level ground 75 meters from the base of an observation tower. The angle of elevation from that point to the top of the tower is θ, where tan θ = 1.4. What is the height of the tower, in meters?',
    figure: { kind: 'right-triangle', opposite: 'h (tower)', adjacent: '75 m', hypotenuse: 'line of sight', angle: 'θ' },
    answer: { kind: 'numeric', accepted: ['105'] },
    explanation: {
      en: 'The tower is the side opposite θ, and the 75-meter distance is the adjacent side. tan θ = opposite ÷ adjacent, so h = 75 × tan θ = 75 × 1.4 = 105 meters.',
      uz: 'Minora θ ga qarama-qarshi katet, 75 m — yopishgan katet. tg θ = qarama-qarshi ÷ yopishgan, h = 75 × 1,4 = 105 m.',
      ru: 'Башня — противолежащий катет, 75 м — прилежащий. tg θ = противолежащий ÷ прилежащий, h = 75 × 1,4 = 105 м.',
    },
  }),
  // Braking test: stem and key are generated on the server from the students' own measurements.
  { ...m({
    id: 'tk-brake-01', domain: 'psda', skill: 'rates-units', difficulty: 'medium', type: 'spr', city: 'tashkent',
    stem: 'Measurements from the game simulation: your braking test (generated from your recorded run).',
    answer: { kind: 'numeric', accepted: ['0'] },
    explanation: {
      en: 'Convert the speed to meters per second (divide by 3.6), then use v² = 2ad: a = v² ÷ (2d). Round at the end.',
      uz: 'Tezlikni m/s ga oʻtkazing (3,6 ga boʻling), keyin v² = 2ad dan a = v² ÷ (2d). Oxirida yaxlitlang.',
      ru: 'Переведите скорость в м/с (разделите на 3,6), затем из v² = 2ad получите a = v² ÷ (2d). Округлите в конце.',
    },
  }), pool: 'generated' },
  { ...m({
    id: 'tk-brake-02', domain: 'advanced-math', skill: 'quadratic-equations', difficulty: 'medium', type: 'spr', city: 'tashkent',
    stem: 'Measurements from the game simulation: comparing your two braking runs (generated from your recorded runs).',
    answer: { kind: 'numeric', accepted: ['0'] },
    explanation: {
      en: 'If distance is proportional to speed squared, d₂ = d₁ × (v₂ ÷ v₁)². Doubling the speed makes the stopping distance four times as long.',
      uz: 'Masofa tezlik kvadratiga proporsional boʻlsa, d₂ = d₁ × (v₂ ÷ v₁)². Tezlik ikki barobar → masofa toʻrt barobar.',
      ru: 'Если путь пропорционален квадрату скорости, d₂ = d₁ × (v₂ ÷ v₁)². Вдвое большая скорость — вчетверо больший путь.',
    },
  }), pool: 'generated' },
  m({
    id: 'as-m-05', domain: 'psda', skill: 'rates-units', difficulty: 'easy', type: 'spr', city: 'astana',
    stem: 'The river road from Bayterek to Khan Shatyr is 12 kilometers long. A car keeps an average speed of 40 kilometers per hour on it. How many minutes does the trip take?',
    answer: { kind: 'numeric', accepted: ['18'] },
    explanation: {
      en: 'Time = distance ÷ speed = 12 ÷ 40 = 0.3 hour. Convert to minutes: 0.3 × 60 = 18 minutes.',
      uz: 'Vaqt = masofa ÷ tezlik = 12 ÷ 40 = 0,3 soat = 0,3 × 60 = 18 daqiqa.',
      ru: 'Время = расстояние ÷ скорость = 12 ÷ 40 = 0,3 часа = 0,3 × 60 = 18 минут.',
    },
  }),
  m({
    id: 'as-m-06', domain: 'algebra', skill: 'linear-inequalities', difficulty: 'medium', type: 'mc', city: 'astana',
    stem: 'The ring road route to Khan Shatyr is 15 kilometers long. The river road route takes 18 minutes. If a car averages s kilometers per hour on the ring road, which inequality gives the values of s for which the ring road route is faster than the river road route?',
    choices: ABCD('s > 40', 's > 50', 's < 50', 's > 60'),
    answer: { kind: 'choice', correct: 'B' },
    explanation: {
      en: '18 minutes is 0.3 hour. The ring road takes 15 ÷ s hours, so it is faster when 15 ÷ s < 0.3. Multiply both sides by s (a positive speed): 15 < 0.3s, so s > 50.',
      uz: '18 daqiqa = 0,3 soat. Halqa yoʻl 15 ÷ s soat oladi: 15 ÷ s < 0,3 ⇒ 15 < 0,3s ⇒ s > 50.',
      ru: '18 минут = 0,3 часа. По кольцевой 15 ÷ s часа: 15 ÷ s < 0,3 ⇒ 15 < 0,3s ⇒ s > 50.',
      whyWrong: {
        A: 's > 40 compares speeds instead of times. At 45 km/h the 15-kilometer ring road takes 20 minutes, which is slower than the river road.',
        C: 's < 50 reverses the inequality: lower speeds make the ring road slower, not faster.',
        D: 's > 60 is the speed limit, not the break-even speed; at 55 km/h the ring road is already faster.',
      },
    },
  }),
  m({
    id: 'as-m-07', domain: 'psda', skill: 'percentages', difficulty: 'medium', type: 'spr', city: 'astana',
    stem: 'At 60 kilometers per hour, the 15-kilometer ring road route takes 15 minutes. During rush hour, the average speed on the ring road is 25 percent lower. How many more minutes does the route take during rush hour?',
    answer: { kind: 'numeric', accepted: ['5'] },
    explanation: {
      en: 'A 25 percent drop from 60 km/h leaves 0.75 × 60 = 45 km/h. The trip then takes 15 ÷ 45 = 1/3 hour = 20 minutes, which is 20 − 15 = 5 minutes more. (The time does not rise by 25 percent: it rises by a third.)',
      uz: '60 km/soatdan 25 foiz kam: 0,75 × 60 = 45 km/soat. 15 ÷ 45 = 1/3 soat = 20 daqiqa, ya’ni 5 daqiqa koʻproq.',
      ru: 'На 25 процентов ниже 60 км/ч — это 0,75 × 60 = 45 км/ч. 15 ÷ 45 = 1/3 часа = 20 минут, то есть на 5 минут дольше.',
    },
  }),
  m({
    id: 'as-m-02', domain: 'geometry-trig', skill: 'trig-ratios', difficulty: 'easy', type: 'mc', city: 'astana', vocab: ['opposite-side', 'adjacent-side', 'hypotenuse'],
    stem: 'A right triangle is formed by the tower (height h), the level ground from the observer to the base (distance d), and the line of sight to the top (length s). Which expression equals tan θ, where θ is the angle of elevation at the observer?',
    figure: { kind: 'right-triangle', opposite: 'h', adjacent: 'd', hypotenuse: 's', angle: 'θ' },
    choices: ABCD('h/s', 'd/h', 'h/d', 's/d'),
    answer: { kind: 'choice', correct: 'C' },
    explanation: {
      en: "tan θ = opposite ÷ adjacent. The side opposite θ is the tower's height h, and the side next to θ that is not the hypotenuse is the ground distance d. So tan θ = h/d.",
      uz: 'tg θ = qarama-qarshi katet ÷ yopishgan katet = h/d.',
      ru: 'tg θ = противолежащий катет ÷ прилежащий катет = h/d.',
      whyWrong: {
        A: 'h/s is opposite ÷ hypotenuse, which is sin θ.',
        B: 'd/h is adjacent ÷ opposite, the reciprocal of tan θ.',
        D: 's/d is hypotenuse ÷ adjacent, the reciprocal of cos θ.',
      },
    },
  }),
  m({
    id: 'as-m-03', domain: 'geometry-trig', skill: 'similar-triangles', difficulty: 'medium', type: 'spr', city: 'astana',
    stem: "At the same moment, a 1.8-meter post casts a 1.2-meter shadow and the observation tower casts a 70-meter shadow on the same level ground. What is the height of the tower, in meters?",
    answer: { kind: 'numeric', accepted: ['105'] },
    explanation: {
      en: "The post and its shadow form a triangle similar to the tower and its shadow, because the sun's rays meet the ground at the same angle and both objects are vertical. Corresponding sides are proportional: h/70 = 1.8/1.2 = 1.5, so h = 105 meters — matching the trigonometry result.",
      uz: "Ustun va minora uchburchaklari oʻxshash: h/70 = 1,8/1,2 = 1,5, demak h = 105 m.",
      ru: 'Треугольники столба и башни подобны: h/70 = 1,8/1,2 = 1,5, значит h = 105 м.',
    },
  }),
  m({
    id: 'db-m-01', domain: 'geometry-trig', skill: 'volume', difficulty: 'easy', type: 'spr', city: 'dubai', explainer: 'cylinder-volume', vocab: ['capacity'],
    stem: 'A cylindrical reservoir has a radius of 10 meters and a height of 6 meters. Its volume is kπ cubic meters. What is the value of k?',
    answer: { kind: 'numeric', accepted: ['600'] },
    explanation: {
      en: 'V = πr²h = π(10²)(6) = 600π cubic meters, so k = 600.',
      uz: 'V = πr²h = π · 100 · 6 = 600π, k = 600.',
      ru: 'V = πr²h = π · 100 · 6 = 600π, k = 600.',
    },
  }),
  m({
    id: 'db-m-02', domain: 'geometry-trig', skill: 'volume-scaling', difficulty: 'medium', type: 'mc', city: 'dubai', explainer: 'cylinder-volume',
    stem: 'Engineers enlarge the reservoir by doubling its radius while keeping its height the same. How does the new volume compare with the original volume?',
    choices: ABCD('It is 2 times as large.', 'It is 4 times as large.', 'It is 6 times as large.', 'It is 8 times as large.'),
    answer: { kind: 'choice', correct: 'B' },
    explanation: {
      en: 'Volume depends on r²: V = πr²h. Doubling r multiplies r² by 2² = 4, so the volume becomes 4 times as large. Doubling the height instead would only double the volume.',
      uz: 'Hajm r² ga bogʻliq: radius 2 marta oshsa, r² 4 marta oshadi, hajm ham 4 marta.',
      ru: 'Объём зависит от r²: при удвоении радиуса r² растёт в 4 раза, и объём тоже.',
      whyWrong: {
        A: 'That is what happens when you double the height, not the radius.',
        C: 'There is no factor of 6; the height stays 6 meters.',
        D: 'Eight times would require doubling all three dimensions, as with a cube.',
      },
    },
  }),
  m({
    id: 'geo-06', domain: 'geometry-trig', skill: 'circles', difficulty: 'easy', type: 'mc', city: 'london',
    stem: 'In the xy-plane, the graph of (x − 3)² + (y + 2)² = 49 is a circle. What is the radius of the circle?',
    choices: ABCD('7', '49', '3', '24.5'),
    answer: { kind: 'choice', correct: 'A' },
    explanation: {
      en: 'The standard form is (x − h)² + (y − k)² = r². Here r² = 49, so r = 7. The center is (3, −2).',
      uz: 'Standart shakl: r² = 49, demak r = 7; markaz (3, −2).',
      ru: 'Стандартный вид: r² = 49, значит r = 7; центр (3, −2).',
      whyWrong: { B: '49 is r², not r.', C: '3 is the x-coordinate of the center.', D: 'Halving 49 does not undo squaring.' },
    },
  }),
  m({
    id: 'geo-07', domain: 'geometry-trig', skill: 'trig-complementary', difficulty: 'hard', type: 'spr', city: 'newyork',
    stem: 'sin(2a + 10)° = cos(3a − 5)°\nIn the equation above, both angle measures are between 0° and 90°. What is the value of a?',
    answer: { kind: 'numeric', accepted: ['17'] },
    explanation: {
      en: 'For acute angles, sin A = cos B exactly when A + B = 90°. So (2a + 10) + (3a − 5) = 90, which gives 5a + 5 = 90 and a = 17. The two angles are 44° and 46°.',
      uz: 'Oʻtkir burchaklar uchun sin A = cos B ⇔ A + B = 90°: 5a + 5 = 90, a = 17.',
      ru: 'Для острых углов sin A = cos B ⇔ A + B = 90°: 5a + 5 = 90, a = 17.',
    },
  }),
];
