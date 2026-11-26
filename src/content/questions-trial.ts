import type { Domain, Question } from '../engine/types';

// Final-trial reserve. These items never appear in ordinary practice.
const SRC = { origin: 'ilm1600-starter-trial', version: 1 };
const ABCD = (a: string, b: string, c: string, d: string) => [
  { id: 'A' as const, text: a }, { id: 'B' as const, text: b }, { id: 'C' as const, text: c }, { id: 'D' as const, text: d },
];
type T = Omit<Question, 'pool' | 'source' | 'section' | 'domain'>;
const tm = (domain: Domain) => (q: T): Question => ({ ...q, domain, section: 'math', pool: 'trial', source: SRC });
const tr = (domain: Domain) => (q: Omit<T, 'type'>): Question => ({ ...q, type: 'mc', domain, section: 'rw', pool: 'trial', source: SRC });

const alg = tm('algebra');
const adv = tm('advanced-math');
const ds = tm('psda');
const geo = tm('geometry-trig');
const ii = tr('information-ideas');
const cs = tr('craft-structure');
const ei = tr('expression-ideas');
const sec = tr('conventions');

export const TRIAL_QUESTIONS: Question[] = [
  // ---- Math: Algebra
  alg({ id: 't-alg-1', skill: 'linear-equations', difficulty: 'easy', type: 'spr', stem: 'If 5x + 7 = 42, what is the value of x?', answer: { kind: 'numeric', accepted: ['7'] },
    explanation: { en: 'Subtract 7 from both sides: 5x = 35. Divide by 5: x = 7.', uz: '5x = 35, x = 7.', ru: '5x = 35, x = 7.' } }),
  alg({ id: 't-alg-2', skill: 'linear-inequalities', difficulty: 'medium', type: 'mc',
    stem: "A taxi charges a base fare of 4,000 so'm plus 1,500 so'm per kilometer. Which inequality represents the distances d, in kilometers, for which the fare is at most 25,000 so'm?",
    choices: ABCD('4,000 + 1,500d ≤ 25,000', '1,500 + 4,000d ≤ 25,000', '4,000 + 1,500d ≥ 25,000', '5,500d ≤ 25,000'), answer: { kind: 'choice', correct: 'A' },
    explanation: { en: "The fare is the base plus 1,500 per kilometer, 4,000 + 1,500d, and 'at most' means ≤ 25,000.", uz: "Narx = 4 000 + 1 500d; “koʻpi bilan” — ≤.", ru: 'Стоимость = 4 000 + 1 500d; «не более» — ≤.',
      whyWrong: { B: 'Swaps the base fare and the per-kilometer rate.', C: "'At most' needs ≤, not ≥.", D: 'Adds the base fare to the rate, charging it every kilometer.' } } }),
  alg({ id: 't-alg-3', skill: 'linear-functions', difficulty: 'medium', type: 'spr', stem: 'The line y = mx + 4 passes through the point (3, 13). What is the value of m?', answer: { kind: 'numeric', accepted: ['3'] },
    explanation: { en: 'Substitute the point: 13 = 3m + 4, so 3m = 9 and m = 3.', uz: '13 = 3m + 4, m = 3.', ru: '13 = 3m + 4, m = 3.' } }),
  alg({ id: 't-alg-4', skill: 'linear-systems', difficulty: 'medium', type: 'mc', stem: 'Which of the following systems of equations has no solution?',
    choices: ABCD('y = 2x + 1 and y = 2x − 3', 'y = 2x + 1 and y = −2x + 1', 'y = x and y = 2x', 'y = 3x − 1 and 2y = 6x − 2'), answer: { kind: 'choice', correct: 'A' },
    explanation: { en: 'Lines with the same slope and different y-intercepts are parallel and never meet. Choice A has slope 2 twice with intercepts 1 and −3.', uz: 'Qiyaligi bir xil, kesishmasi har xil chiziqlar parallel — yechim yoʻq.', ru: 'Одинаковый наклон и разные пересечения с осью y — прямые параллельны, решений нет.',
      whyWrong: { B: 'Different slopes: the lines cross once, at (0, 1).', C: 'Different slopes: the lines cross at (0, 0).', D: 'The second equation simplifies to the first: infinitely many solutions.' } } }),
  alg({ id: 't-alg-5', skill: 'linear-systems', difficulty: 'hard', type: 'spr', stem: 'x + 2y = 7\n3x − y = 7\nIf (x, y) is the solution to the system above, what is the value of x + y?', answer: { kind: 'numeric', accepted: ['5'] },
    explanation: { en: 'From the second equation, y = 3x − 7. Substitute: x + 2(3x − 7) = 7, so 7x = 21 and x = 3. Then y = 2 and x + y = 5.', uz: 'y = 3x − 7; 7x = 21, x = 3, y = 2; x + y = 5.', ru: 'y = 3x − 7; 7x = 21, x = 3, y = 2; x + y = 5.' } }),

  // ---- Math: Advanced Math
  adv({ id: 't-adv-1', skill: 'equivalent-expressions', difficulty: 'easy', type: 'mc', stem: 'Which expression is equivalent to (x + 3)²?',
    choices: ABCD('x² + 9', 'x² + 6x + 9', 'x² + 3x + 9', '2x + 6'), answer: { kind: 'choice', correct: 'B' },
    explanation: { en: '(x + 3)² = (x + 3)(x + 3) = x² + 3x + 3x + 9 = x² + 6x + 9.', uz: '(x + 3)² = x² + 6x + 9.', ru: '(x + 3)² = x² + 6x + 9.',
      whyWrong: { A: 'Squares each term but forgets the middle term 6x.', C: 'The middle term is 2 · 3x = 6x, not 3x.', D: 'Doubles instead of squaring.' } } }),
  adv({ id: 't-adv-2', skill: 'quadratic-equations', difficulty: 'medium', type: 'spr', stem: 'What is the positive solution to x² − 5x − 14 = 0?', answer: { kind: 'numeric', accepted: ['7'] },
    explanation: { en: 'Factor: (x − 7)(x + 2) = 0, so x = 7 or x = −2. The positive solution is 7.', uz: '(x − 7)(x + 2) = 0, musbat yechim 7.', ru: '(x − 7)(x + 2) = 0, положительный корень 7.' } }),
  adv({ id: 't-adv-3', skill: 'exponential-functions', difficulty: 'medium', type: 'mc', stem: 'The function f is defined by f(x) = 3(2)ˣ. What is the value of f(4)?',
    choices: ABCD('24', '48', '96', '1,296'), answer: { kind: 'choice', correct: 'B' },
    explanation: { en: 'f(4) = 3 · 2⁴ = 3 · 16 = 48. The exponent applies only to 2, not to 3 · 2.', uz: 'f(4) = 3 · 16 = 48.', ru: 'f(4) = 3 · 16 = 48.',
      whyWrong: { A: 'Uses 3 · 2 · 4, multiplying instead of raising to a power.', C: 'Uses 2⁵ instead of 2⁴.', D: 'Raises 6 to the 4th power, applying the exponent to 3 · 2.' } } }),
  adv({ id: 't-adv-4', skill: 'function-notation', difficulty: 'medium', type: 'spr', stem: 'g(x) = 2x² − 3. If g(a) = 15 and a > 0, what is the value of a?', answer: { kind: 'numeric', accepted: ['3'] },
    explanation: { en: '2a² − 3 = 15, so 2a² = 18, a² = 9, and the positive value is a = 3.', uz: '2a² = 18, a² = 9, a = 3.', ru: '2a² = 18, a² = 9, a = 3.' } }),
  adv({ id: 't-adv-5', skill: 'quadratic-vertex', difficulty: 'hard', type: 'mc', stem: 'The function h(t) = −5t² + 20t + 1 gives the height, in meters, of a ball t seconds after it is thrown. At what time does the ball reach its maximum height?',
    choices: ABCD('1 second', '2 seconds', '4 seconds', '21 seconds'), answer: { kind: 'choice', correct: 'B' },
    explanation: { en: 'The vertex of at² + bt + c is at t = −b/(2a) = −20/(−10) = 2 seconds. (The maximum height itself is h(2) = 21 meters.)', uz: 't = −b/(2a) = 2 soniya.', ru: 't = −b/(2a) = 2 секунды.',
      whyWrong: { A: 'Half of the correct time; check −b/(2a).', C: 'That is when the ball is back at its starting height, 1 meter.', D: '21 is the maximum height in meters, not the time.' } } }),

  // ---- Math: Problem-Solving and Data Analysis
  ds({ id: 't-ds-1', skill: 'ratios', difficulty: 'easy', type: 'spr', stem: 'A recipe uses 3 cups of rice for every 5 cups of water. How many cups of water are needed for 12 cups of rice?', answer: { kind: 'numeric', accepted: ['20'] },
    explanation: { en: '12 cups of rice is 4 times 3 cups, so use 4 × 5 = 20 cups of water.', uz: '12 = 4 × 3, demak suv 4 × 5 = 20.', ru: '12 = 4 × 3, значит воды 4 × 5 = 20.' } }),
  ds({ id: 't-ds-2', skill: 'center-spread', difficulty: 'medium', type: 'mc', stem: 'A data set consists of the values 3, 8, 8, 10, 12, 15, and 40. If the value 40 is replaced with 20, which statement is true?',
    choices: ABCD('The mean and the median both decrease.', 'The mean decreases and the median stays the same.', 'The median decreases and the mean stays the same.', 'The mean and the median both stay the same.'), answer: { kind: 'choice', correct: 'B' },
    explanation: { en: 'The total drops by 20, so the mean decreases. The middle value is still 10 because 20 remains the largest value.', uz: "Yigʻindi kamayadi — oʻrtacha kamayadi; mediana 10 boʻlib qoladi.", ru: 'Сумма уменьшается — среднее падает; медиана остаётся 10.',
      whyWrong: { A: 'The middle value is still 10.', C: 'The median is unchanged; the mean changes.', D: 'The total falls by 20, so the mean must fall.' } } }),
  ds({ id: 't-ds-3', skill: 'percentages', difficulty: 'medium', type: 'spr', stem: "A jacket priced at 400,000 so'm is discounted by 15%. What is the sale price, in so'm?", answer: { kind: 'numeric', accepted: ['340000'] },
    explanation: { en: 'A 15% discount leaves 85% of the price: 0.85 × 400,000 = 340,000.', uz: '0,85 × 400 000 = 340 000.', ru: '0,85 × 400 000 = 340 000.' } }),
  ds({ id: 't-ds-4', skill: 'study-design', difficulty: 'medium', type: 'mc', stem: 'A researcher randomly selected 300 adult residents of a city. Residents who walked more than 30 minutes a day were more likely to report good sleep. Which conclusion is best supported?',
    choices: ABCD('Walking more than 30 minutes a day causes better sleep for all residents.', "There is an association between daily walking and reported sleep quality among the city's adult residents.", 'Walking causes better sleep for adults in every city.', "No conclusion can be drawn about the city's residents."), answer: { kind: 'choice', correct: 'B' },
    explanation: { en: 'Random sampling lets the result generalize to the city’s adults, but without random assignment it shows association, not causation.', uz: "Tasodifiy tanlov shahar aholisiga umumlashtirishga imkon beradi, lekin faqat bogʻliqlikni koʻrsatadi.", ru: 'Случайная выборка позволяет обобщить на жителей города, но показывает лишь связь, не причину.',
      whyWrong: { A: 'An observational study cannot establish causation.', C: 'The sample came from one city only.', D: 'A random sample does support conclusions about the city.' } } }),
  ds({ id: 't-ds-5', skill: 'ratios', difficulty: 'hard', type: 'spr', stem: 'A bag contains red and blue marbles in the ratio 3 : 5. After 6 red marbles are added, the ratio of red to blue marbles is 3 : 4. How many blue marbles are in the bag?', answer: { kind: 'numeric', accepted: ['40'] },
    explanation: { en: 'Let red = 3k and blue = 5k. Then (3k + 6) : 5k = 3 : 4, so 4(3k + 6) = 15k, giving k = 8 and 5k = 40 blue marbles.', uz: '4(3k + 6) = 15k, k = 8, koʻk = 40.', ru: '4(3k + 6) = 15k, k = 8, синих 40.' } }),

  // ---- Math: Geometry and Trigonometry
  geo({ id: 't-geo-1', skill: 'pythagorean-theorem', difficulty: 'easy', type: 'spr', stem: 'A rectangle has a length of 12 centimeters and a diagonal of 13 centimeters. What is the width of the rectangle, in centimeters?', answer: { kind: 'numeric', accepted: ['5'] },
    explanation: { en: 'The diagonal is the hypotenuse: 12² + w² = 13², so w² = 25 and w = 5.', uz: '12² + w² = 13², w = 5.', ru: '12² + w² = 13², w = 5.' } }),
  geo({ id: 't-geo-2', skill: 'trig-complementary', difficulty: 'medium', type: 'mc', stem: 'In right triangle ABC, angle C measures 90° and sin A = 3/5. What is the value of cos B?',
    choices: ABCD('3/5', '4/5', '3/4', '5/3'), answer: { kind: 'choice', correct: 'A' },
    explanation: { en: 'A and B are complementary, so cos B = sin A = 3/5.', uz: 'A va B toʻldiruvchi burchaklar: cos B = sin A = 3/5.', ru: 'A и B дополняют друг друга до 90°: cos B = sin A = 3/5.',
      whyWrong: { B: 'That is cos A (and sin B).', C: 'That is tan A.', D: 'A sine or cosine can never exceed 1.' } } }),
  geo({ id: 't-geo-3', skill: 'circles', difficulty: 'medium', type: 'spr', stem: 'A circle has a circumference of 18π. Its area is kπ. What is the value of k?', answer: { kind: 'numeric', accepted: ['81'] },
    explanation: { en: '2πr = 18π gives r = 9, so the area is π · 9² = 81π and k = 81.', uz: 'r = 9, yuza 81π.', ru: 'r = 9, площадь 81π.' } }),
  geo({ id: 't-geo-4', skill: 'angles', difficulty: 'medium', type: 'mc', stem: 'Two angles are supplementary. The measure of one angle is 40° more than the measure of the other. What is the measure of the larger angle?',
    choices: ABCD('70°', '90°', '110°', '140°'), answer: { kind: 'choice', correct: 'C' },
    explanation: { en: 'x + (x + 40) = 180, so x = 70 and the larger angle is 110°.', uz: 'x + x + 40 = 180, x = 70, kattasi 110°.', ru: 'x + x + 40 = 180, x = 70, больший 110°.',
      whyWrong: { A: 'That is the smaller angle.', B: 'Supplementary angles sum to 180°, not two right angles each.', D: 'This adds 40° twice.' } } }),
  geo({ id: 't-geo-5', skill: 'volume', difficulty: 'hard', type: 'spr', stem: 'A right circular cone has a radius of 3 and a volume of 24π. What is the height of the cone?', answer: { kind: 'numeric', accepted: ['8'] },
    explanation: { en: 'V = (1/3)πr²h, so 24π = (1/3)π · 9 · h = 3πh and h = 8.', uz: '24π = 3πh, h = 8.', ru: '24π = 3πh, h = 8.' } }),

  // ---- R&W: Information and Ideas
  ii({ id: 't-ii-1', skill: 'central-ideas', difficulty: 'easy', passage: 'Mosaic restorers in Samarkand often spend weeks matching the color of a single tile. Because glazes change as they are fired, a restorer may test dozens of samples before finding one that blends with tiles made centuries ago. The goal, restorers say, is a repair that visitors cannot see.',
    stem: 'Which choice best states the main idea of the text?', choices: ABCD('Restoring historic tilework requires patient testing so that new tiles match the old ones.', 'Samarkand has more mosaics than any other city.', 'Glazes no longer change color when they are fired.', 'Visitors prefer new tiles to old ones.'), answer: { kind: 'choice', correct: 'A' },
    explanation: { en: 'Every sentence supports the idea that restorers test carefully so repairs blend in.', uz: "Matn tiklovchilarning sabr bilan sinovlar oʻtkazishi haqida.", ru: 'Текст о терпеливом подборе плиток реставраторами.',
      whyWrong: { B: 'No comparison is made.', C: 'The text says glazes do change when fired.', D: 'The goal is that visitors cannot see the repair.' } } }),
  ii({ id: 't-ii-2', skill: 'command-of-evidence-quantitative', difficulty: 'medium', passage: 'A student claims that weekend visits to the city library rose every month from January to April.',
    figure: { kind: 'table', caption: 'Weekend library visits', columns: ['Month', 'Visits'], rows: [['January', '1,200'], ['February', '1,350'], ['March', '1,300'], ['April', '1,500']] },
    stem: "Which choice best describes the data in the table in relation to the student's claim?", choices: ABCD('The data weaken the claim because visits fell from February to March.', 'The data support the claim because April had the most visits.', 'The data support the claim because visits rose from January to April overall.', 'The data are unrelated to the claim.'), answer: { kind: 'choice', correct: 'A' },
    explanation: { en: "'Rose every month' fails as soon as one month falls, and visits dropped from 1,350 to 1,300 in March.", uz: "Mart oyida tashriflar kamaygan — daʼvo notoʻgʻri.", ru: 'В марте посещений стало меньше — утверждение неверно.',
      whyWrong: { B: 'A high April does not show a rise every month.', C: 'An overall rise is not a rise every month.', D: 'The table measures exactly what the claim describes.' } } }),
  ii({ id: 't-ii-3', skill: 'inferences', difficulty: 'medium', passage: 'Ecologists have noticed that some songbirds in busy cities sing at a higher pitch than birds of the same species in the countryside. In a recent study, birds of one species living in quiet parks within a city sang at lower pitches than birds of that species living near busy roads in the same city. This suggests that ______',
    stem: 'Which choice most logically completes the text?', choices: ABCD('the birds adjust their pitch to the level of noise around them.', 'city birds belong to a different species from country birds.', 'busy roads make birds sing less often.', 'birds in quiet parks cannot sing at high pitches.'), answer: { kind: 'choice', correct: 'A' },
    explanation: { en: 'Within the same species and city, pitch differed with nearby noise, suggesting the birds adjust to it.', uz: "Bir tur, bir shahar — farq faqat shovqinda; qushlar ovozini moslashtiradi.", ru: 'Один вид, один город — различается только шум; птицы подстраивают высоту звука.',
      whyWrong: { B: 'The study compared birds of the same species.', C: 'The study measured pitch, not how often birds sing.', D: 'Singing lower does not mean they cannot sing higher.' } } }),
  ii({ id: 't-ii-4', skill: 'command-of-evidence-textual', difficulty: 'hard', passage: 'Economist Rustam Aliev argues that the city’s new ring road shortened commutes mainly for people who live on the edges of the city, not for those who live near the center.',
    stem: "Which finding, if true, would most directly support Aliev's argument?", choices: ABCD('Average commute times fell by 18% in outer districts but by only 2% in central districts after the ring road opened.', 'More cars were sold in the city after the ring road opened.', 'The ring road took four years to build.', 'Central districts have more bus routes than outer districts.'), answer: { kind: 'choice', correct: 'A' },
    explanation: { en: 'Aliev compares outer and central residents; only A gives commute changes for both groups, and it shows the larger benefit at the edges.', uz: "Faqat A chekka va markaz aholisini solishtiradi.", ru: 'Только A сравнивает окраины и центр.',
      whyWrong: { B: 'Car sales do not measure commute times.', C: 'Construction time says nothing about who benefited.', D: 'Bus routes do not show a change in commutes.' } } }),
  ii({ id: 't-ii-5', skill: 'details', difficulty: 'medium', passage: 'When the city replaced its old streetlights with LED lamps, officials expected lower electricity bills. They did not expect the change to help astronomers, but because the new lamps direct light downward, the night sky above the observatory became noticeably darker.',
    stem: 'According to the text, why did the night sky above the observatory become darker?', choices: ABCD('The new lamps direct their light downward.', 'The city turned off its streetlights at night.', 'The observatory moved to a new location.', 'Electricity bills fell after the change.'), answer: { kind: 'choice', correct: 'A' },
    explanation: { en: "The text states the cause directly: 'because the new lamps direct light downward.'", uz: "Matnda sabab aniq aytilgan: yangi chiroqlar nurni pastga yoʻnaltiradi.", ru: 'Причина прямо названа: новые лампы направляют свет вниз.',
      whyWrong: { B: 'The lights were replaced, not turned off.', C: 'The observatory did not move.', D: 'Lower bills were the expected result, not the cause of the darker sky.' } } }),

  // ---- R&W: Craft and Structure
  cs({ id: 't-cs-1', skill: 'words-in-context', difficulty: 'easy', passage: "The architect's early sketches were rough, but the final plans were remarkably ______, specifying the exact size of every window.",
    stem: 'Which choice completes the text with the most logical and precise word?', choices: ABCD('precise', 'vague', 'careless', 'brief'), answer: { kind: 'choice', correct: 'A' },
    explanation: { en: "Specifying the exact size of every window shows the plans were precise, in contrast to the 'rough' sketches.", uz: "Har bir derazaning oʻlchami — aniqlik: precise.", ru: 'Точные размеры каждого окна — precise.',
      whyWrong: { B: 'Vague contradicts exact sizes.', C: 'Careless contradicts exact sizes.', D: 'Specifying every window is not brief.' } } }),
  cs({ id: 't-cs-2', skill: 'words-in-context', difficulty: 'medium', passage: 'Although the committee had expected only a ______ response, the proposal drew hundreds of enthusiastic comments within a week.',
    stem: 'Which choice completes the text with the most logical and precise word?', choices: ABCD('muted', 'rapturous', 'prompt', 'lengthy'), answer: { kind: 'choice', correct: 'A' },
    explanation: { en: "'Although' sets up a contrast with 'hundreds of enthusiastic comments,' so the expected response was muted (quiet, restrained).", uz: "“Although” qarama-qarshilik: kutilgan javob sust (muted) edi.", ru: '«Although» вводит контраст: ожидали сдержанной (muted) реакции.',
      whyWrong: { B: 'Rapturous matches the enthusiasm instead of contrasting with it.', C: 'Promptness is not contrasted with enthusiasm.', D: 'Length is not contrasted with enthusiasm.' } } }),
  cs({ id: 't-cs-3', skill: 'purpose', difficulty: 'medium', passage: 'Many travelers assume that deserts are silent. [[In fact, wind moving over certain dunes produces a low hum that can be heard more than a kilometer away.]] Scientists are still debating exactly how the sand creates the sound.',
    stem: 'Which choice best describes the function of the underlined sentence in the text as a whole?', choices: ABCD('It challenges a common assumption with a specific counterexample.', 'It explains how scientists measure sound in deserts.', 'It summarizes the scientific debate described later.', 'It gives the reason travelers visit deserts.'), answer: { kind: 'choice', correct: 'A' },
    explanation: { en: "'In fact' introduces a humming dune as evidence against the assumption that deserts are silent.", uz: "“In fact” umumiy taxminni aniq misol bilan inkor qiladi.", ru: '«In fact» опровергает распространённое мнение конкретным примером.',
      whyWrong: { B: 'No measurement method is described.', C: 'The debate comes after and is not summarized.', D: 'No reason for visiting is given.' } } }),
  cs({ id: 't-cs-4', skill: 'cross-text-connections', difficulty: 'hard', passage: 'Text 1\nSome historians argue that the Silk Road mattered mainly as a route for luxury goods such as silk and spices.\n\nText 2\nHistorian Nodira Saidova points out that ideas, technologies, and crops traveled the same routes, and that these exchanges often outlasted the trade in luxuries.',
    stem: 'Based on the texts, how would Saidova most likely respond to the historians in Text 1?', choices: ABCD('Their view overlooks lasting exchanges of ideas, technologies, and crops.', 'She would agree that luxury goods were the only important exchange.', 'She would argue that silk was never traded on the routes.', 'She would claim that the routes were rarely used.'), answer: { kind: 'choice', correct: 'A' },
    explanation: { en: 'Saidova adds what the luxury-goods view leaves out: exchanges that often lasted longer.', uz: "Saidova boshqa almashinuvlar eʼtibordan chetda qolganini aytadi.", ru: 'Саидова указывает на упущенные обмены идеями, технологиями, культурами.',
      whyWrong: { B: 'She argues that other exchanges mattered too.', C: 'She never denies the silk trade.', D: 'She describes the routes as busy with exchange.' } } }),
  cs({ id: 't-cs-5', skill: 'words-in-context', difficulty: 'medium', passage: 'Rather than follow the ______ approach of drawing every building by hand, the young architect built her models in software and printed them in 3D.',
    stem: 'Which choice completes the text with the most logical and precise word?', choices: ABCD('conventional', 'reckless', 'secretive', 'futuristic'), answer: { kind: 'choice', correct: 'A' },
    explanation: { en: "'Rather than' contrasts her new method with the usual, traditional one: conventional.", uz: "“Rather than” yangi usulni anʼanaviy (conventional) usulga qarshi qoʻyadi.", ru: '«Rather than» противопоставляет новый метод традиционному (conventional).',
      whyWrong: { B: 'Drawing by hand is not reckless.', C: 'Nothing suggests secrecy.', D: 'Hand drawing is the opposite of futuristic.' } } }),

  // ---- R&W: Expression of Ideas
  ei({ id: 't-ei-1', skill: 'transitions', difficulty: 'easy', passage: 'The first version of the app crashed often. ______ the second version, released a month later, ran smoothly on almost every phone.',
    stem: 'Which choice completes the text with the most logical transition?', choices: ABCD('However,', 'For example,', 'Likewise,', 'Therefore,'), answer: { kind: 'choice', correct: 'A' },
    explanation: { en: 'The second sentence contrasts with the first: crashing versus running smoothly.', uz: "Qarama-qarshilik: However.", ru: 'Противопоставление: However.',
      whyWrong: { B: 'Not an example.', C: 'Not a similarity.', D: 'The second version was not caused by the crashes in this sentence.' } } }),
  ei({ id: 't-ei-2', skill: 'transitions', difficulty: 'medium', passage: 'The new bus lanes cut average travel time on the route by twelve minutes. ______ more commuters began choosing the bus over driving.',
    stem: 'Which choice completes the text with the most logical transition?', choices: ABCD('As a result,', 'In contrast,', 'Nevertheless,', 'Similarly,'), answer: { kind: 'choice', correct: 'A' },
    explanation: { en: 'Commuters switched because travel time fell: cause and effect.', uz: "Sabab-natija: As a result.", ru: 'Причина и следствие: As a result.',
      whyWrong: { B: 'Nothing contrasts.', C: 'Nevertheless implies the opposite of what was expected.', D: 'Nothing is similar.' } } }),
  ei({ id: 't-ei-3', skill: 'rhetorical-synthesis', difficulty: 'medium', passage: "Student's notes:\n• The Amu Darya is one of Central Asia's longest rivers.\n• It flows about 2,400 kilometers.\n• Much of its water is diverted to irrigate cotton fields.\n• As a result, far less of its water reaches the Aral Sea than in the past.",
    stem: "The student wants to explain why less water reaches the Aral Sea. Which choice most effectively uses relevant information from the notes?", choices: ABCD('Because much of the Amu Darya’s water is diverted for irrigation, far less of it reaches the Aral Sea than in the past.', 'The Amu Darya flows about 2,400 kilometers.', "The Amu Darya is one of Central Asia's longest rivers.", 'Cotton fields are irrigated in Central Asia.'), answer: { kind: 'choice', correct: 'A' },
    explanation: { en: 'Only A states both the cause (diversion for irrigation) and the effect on the Aral Sea.', uz: "Faqat A sabab va oqibatni birga aytadi.", ru: 'Только A называет и причину, и следствие.',
      whyWrong: { B: 'Length does not explain the decline.', C: 'Size does not explain the decline.', D: 'This leaves out the effect on the sea.' } } }),
  ei({ id: 't-ei-4', skill: 'rhetorical-synthesis', difficulty: 'hard', passage: "Student's notes:\n• Two libraries offered free coding workshops.\n• Library A: 12 workshops, 180 total attendees.\n• Library B: 20 workshops, 200 total attendees.\n• Both libraries advertised on the same city website.",
    stem: 'The student wants to emphasize which library drew more people per workshop. Which choice most effectively uses relevant information from the notes?', choices: ABCD('Although Library B held more workshops, Library A drew more people per session: 15 on average, compared with 10 at Library B.', 'Library B held 20 workshops, more than Library A.', 'Both libraries advertised on the same city website.', 'Library B had 200 total attendees.'), answer: { kind: 'choice', correct: 'A' },
    explanation: { en: '180 ÷ 12 = 15 and 200 ÷ 20 = 10, so A drew more per workshop; only choice A makes that comparison.', uz: "180 ÷ 12 = 15, 200 ÷ 20 = 10 — A koʻproq.", ru: '180 ÷ 12 = 15, 200 ÷ 20 = 10 — в A больше.',
      whyWrong: { B: 'Number of workshops is not attendance per workshop.', C: 'Advertising does not compare attendance.', D: 'A total, not a per-workshop figure.' } } }),
  ei({ id: 't-ei-5', skill: 'transitions', difficulty: 'medium', passage: 'Many of the city’s parks now use recycled water. ______ the central park waters its lawns entirely with treated water from a nearby plant.',
    stem: 'Which choice completes the text with the most logical transition?', choices: ABCD('For example,', 'However,', 'Instead,', 'Finally,'), answer: { kind: 'choice', correct: 'A' },
    explanation: { en: 'The central park is one instance of the parks described in the first sentence.', uz: "Markaziy bogʻ — misol: For example.", ru: 'Центральный парк — пример: For example.',
      whyWrong: { B: 'No contrast.', C: 'Nothing is being replaced.', D: 'This is not the last item of a sequence.' } } }),

  // ---- R&W: Standard English Conventions
  sec({ id: 't-sec-1', skill: 'subject-verb-agreement', difficulty: 'easy', passage: 'The list of finalists for the science fair ______ posted outside the main office.',
    stem: 'Which choice completes the text so that it conforms to the conventions of Standard English?', choices: ABCD('is', 'are', 'were', 'have been'), answer: { kind: 'choice', correct: 'A' },
    explanation: { en: "The subject is 'list' (singular); 'finalists' is in a prepositional phrase.", uz: "Ega — “list” (birlik): is.", ru: 'Подлежащее — list (ед. ч.): is.',
      whyWrong: { B: "Agrees with 'finalists,' not the subject.", C: "Agrees with 'finalists,' not the subject.", D: "Agrees with 'finalists,' not the subject." } } }),
  sec({ id: 't-sec-2', skill: 'boundaries', difficulty: 'medium', passage: 'The museum extended its opening ______ visitors can now tour the galleries until 9 p.m. on Fridays.',
    stem: 'Which choice completes the text so that it conforms to the conventions of Standard English?', choices: ABCD('hours;', 'hours,', 'hours', 'hours, and;'), answer: { kind: 'choice', correct: 'A' },
    explanation: { en: 'Two independent clauses need a semicolon (or a comma plus a conjunction).', uz: "Ikki mustaqil gap — nuqtali vergul.", ru: 'Два независимых предложения — точка с запятой.',
      whyWrong: { B: 'Comma splice.', C: 'Run-on sentence.', D: 'A semicolon cannot follow a conjunction this way.' } } }),
  sec({ id: 't-sec-3', skill: 'verb-tense', difficulty: 'medium', passage: 'Last spring, the students ______ a garden behind the school, and by June it was supplying vegetables to the cafeteria.',
    stem: 'Which choice completes the text so that it conforms to the conventions of Standard English?', choices: ABCD('planted', 'plant', 'will plant', 'are planting'), answer: { kind: 'choice', correct: 'A' },
    explanation: { en: "'Last spring' and 'by June it was' place the action in the past: planted.", uz: "“Last spring” — oʻtgan zamon: planted.", ru: '«Last spring» — прошедшее время: planted.',
      whyWrong: { B: 'Present tense conflicts with last spring.', C: 'Future tense conflicts with last spring.', D: 'Present progressive conflicts with last spring.' } } }),
  sec({ id: 't-sec-4', skill: 'punctuation-nonessential', difficulty: 'hard', passage: 'Shahida Akhmedova______ designed the new reading room with movable shelves so that it can host concerts.',
    stem: 'Which choice completes the text so that it conforms to the conventions of Standard English?', choices: ABCD(', the library’s lead architect,', ', the library’s lead architect', 'the library’s lead architect,', '— the library’s lead architect,'), answer: { kind: 'choice', correct: 'A' },
    explanation: { en: "The appositive 'the library's lead architect' adds nonessential information, so it must be set off by a matching pair of commas.", uz: "Qoʻshimcha maʼlumot ikki tomondan vergul bilan ajratiladi.", ru: 'Приложение выделяется парными запятыми с обеих сторон.',
      whyWrong: { B: 'Missing the closing comma.', C: 'Missing the opening comma.', D: 'A dash and a comma do not match.' } } }),
  sec({ id: 't-sec-5', skill: 'possessives', difficulty: 'medium', passage: "Both ______ entries in the design contest featured solar panels on the roof.",
    stem: 'Which choice completes the text so that it conforms to the conventions of Standard English?', choices: ABCD("teams'", "team's", 'teams', "teams's"), answer: { kind: 'choice', correct: 'A' },
    explanation: { en: "'Both' signals two teams, and the entries belong to them: the plural possessive teams'.", uz: "Ikki jamoa — koʻplikdagi egalik: teams'.", ru: 'Две команды — притяжательный мн. ч.: teams’.',
      whyWrong: { B: 'Singular possessive, but there are two teams.', C: 'Plural without possession.', D: 'Not a standard form.' } } }),
];
