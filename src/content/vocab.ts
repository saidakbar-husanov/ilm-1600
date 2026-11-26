import type { CityId } from '../engine/types';

/**
 * Bilingual vocabulary. Each entry is one specific sense of a word, so
 * "qualify a claim" and "qualify for a competition" are separate items.
 * Uzbek uses the official Latin script (oʻ, gʻ, ʼ); Russian uses Cyrillic.
 */
export interface VocabItem {
  id: string;
  term: string;
  sense: string;
  kind: 'academic' | 'math';
  uz: string;
  ru: string;
  example: string;
  /** Plausible wrong translations, same register. */
  wrongUz: string[];
  wrongRu: string[];
  /** Plausible wrong English terms for reverse translation. */
  wrongEn: string[];
  city: CityId;
  /** Ambiguous math terms carry a graph so the axis is explicit. */
  graph?: { axis: 'x' | 'y'; slope: number; intercept: number };
  /** Another sense of the same word, asked in a separate context. */
  contrast?: string;
}

export const VOCAB: VocabItem[] = [
  {
    id: 'qualify-claim', term: 'qualify (a claim)', sense: 'to limit a statement by adding conditions', kind: 'academic', city: 'tashkent',
    uz: 'fikrni cheklab aniqlashtirmoq', ru: 'уточнять утверждение оговоркой',
    example: 'The editor qualified the claim: the pass saves money only for groups larger than 30.',
    wrongUz: ['musobaqaga saralanmoq', 'fikrni rad etmoq', 'fikrni kuchaytirmoq'], wrongRu: ['пройти отбор', 'опровергать утверждение', 'усиливать утверждение'],
    wrongEn: ['substantiate', 'concede', 'undermine'], contrast: 'qualify-competition',
  },
  {
    id: 'qualify-competition', term: 'qualify (for a competition)', sense: 'to earn the right to take part', kind: 'academic', city: 'tashkent',
    uz: 'saralashdan oʻtmoq', ru: 'пройти отбор',
    example: 'Our robotics team qualified for the national competition in Tashkent.',
    wrongUz: ['fikrni cheklab aniqlashtirmoq', 'gʻolib boʻlmoq', 'roʻyxatdan chiqmoq'], wrongRu: ['уточнять утверждение', 'одержать победу', 'выбыть из списка'],
    wrongEn: ['allocate', 'concede', 'sustain'], contrast: 'qualify-claim',
  },
  {
    id: 'substantiate', term: 'substantiate', sense: 'to support with evidence', kind: 'academic', city: 'astana',
    uz: 'dalil bilan asoslamoq', ru: 'обосновывать доказательствами',
    example: 'The rangefinder data substantiate the survey team’s figure of 97 meters.',
    wrongUz: ['taxmin qilmoq', 'boʻrttirmoq', 'rad etmoq'], wrongRu: ['предполагать', 'преувеличивать', 'отвергать'],
    wrongEn: ['speculate', 'exaggerate', 'dismiss'],
  },
  {
    id: 'undermine', term: 'undermine', sense: 'to weaken (an argument or claim)', kind: 'academic', city: 'astana',
    uz: 'zaiflashtirmoq, putur yetkazmoq', ru: 'подрывать, ослаблять',
    example: 'A viewing floor at 97 meters undermines the guide’s claim of “well over 100 meters.”',
    wrongUz: ['mustahkamlamoq', 'tasdiqlamoq', 'tushuntirmoq'], wrongRu: ['укреплять', 'подтверждать', 'объяснять'],
    wrongEn: ['corroborate', 'substantiate', 'convey'],
  },
  {
    id: 'corroborate', term: 'corroborate', sense: 'to confirm with additional evidence', kind: 'academic', city: 'astana',
    uz: 'qoʻshimcha dalil bilan tasdiqlamoq', ru: 'подтверждать дополнительными данными',
    example: 'The official plaque corroborates the rangefinder reading.',
    wrongUz: ['inkor etmoq', 'yashirmoq', 'oʻzgartirmoq'], wrongRu: ['опровергать', 'скрывать', 'изменять'],
    wrongEn: ['undermine', 'mitigate', 'allocate'],
  },
  {
    id: 'ambiguous', term: 'ambiguous', sense: 'open to more than one interpretation', kind: 'academic', city: 'london',
    uz: 'noaniq, ikki maʼnoli', ru: 'двусмысленный, неоднозначный',
    example: 'In the draft, “it” was ambiguous: it could mean the cable, the tower, or the arch.',
    wrongUz: ['aniq', 'qisqa', 'notoʻgʻri'], wrongRu: ['ясный', 'краткий', 'ошибочный'],
    wrongEn: ['plausible', 'feasible', 'prevalent'],
  },
  {
    id: 'plausible', term: 'plausible', sense: 'reasonable and possibly true', kind: 'academic', city: 'newyork',
    uz: 'ishonarli, ehtimolga yaqin', ru: 'правдоподобный',
    example: 'It is plausible that between 59% and 65% of all riders support the trains.',
    wrongUz: ['isbotlangan', 'mumkin emas', 'aniq'], wrongRu: ['доказанный', 'невозможный', 'точный'],
    wrongEn: ['ambiguous', 'feasible', 'integral'],
  },
  {
    id: 'mitigate', term: 'mitigate', sense: 'to make less severe', kind: 'academic', city: 'dubai',
    uz: 'yumshatmoq, kamaytirmoq', ru: 'смягчать, уменьшать',
    example: 'Drip irrigation could mitigate the district’s water shortage.',
    wrongUz: ['kuchaytirmoq', 'oʻlchamoq', 'eʼlon qilmoq'], wrongRu: ['усиливать', 'измерять', 'объявлять'],
    wrongEn: ['allocate', 'undermine', 'scrutinize'],
  },
  {
    id: 'allocate', term: 'allocate', sense: 'to distribute for a purpose', kind: 'academic', city: 'dubai',
    uz: 'taqsimlamoq, ajratmoq', ru: 'распределять, выделять',
    example: 'The council will allocate funds to one conservation proposal.',
    wrongUz: ['yigʻmoq', 'tejamoq', 'rad etmoq'], wrongRu: ['собирать', 'экономить', 'отклонять'],
    wrongEn: ['mitigate', 'sustain', 'concede'],
  },
  {
    id: 'feasible', term: 'feasible', sense: 'possible to do in practice', kind: 'academic', city: 'dubai',
    uz: 'amalga oshirsa boʻladigan', ru: 'осуществимый',
    example: 'Switching 3,000 gardens to drip irrigation is feasible within two years.',
    wrongUz: ['qimmat', 'xavfli', 'eskirgan'], wrongRu: ['дорогой', 'опасный', 'устаревший'],
    wrongEn: ['plausible', 'ambiguous', 'prevalent'],
  },
  {
    id: 'concede', term: 'concede', sense: 'to admit, often reluctantly', kind: 'academic', city: 'london',
    uz: 'tan olmoq (istamay)', ru: 'признавать (неохотно)',
    example: 'Supporters concede that some of the cycling growth began before the lanes opened.',
    wrongUz: ['talab qilmoq', 'inkor etmoq', 'maqtamoq'], wrongRu: ['требовать', 'отрицать', 'хвалить'],
    wrongEn: ['qualify (a claim)', 'corroborate', 'allocate'],
  },
  {
    id: 'scrutinize', term: 'scrutinize', sense: 'to examine very carefully', kind: 'academic', city: 'newyork',
    uz: 'sinchkovlik bilan tekshirmoq', ru: 'тщательно изучать',
    example: 'Editors scrutinize every ridership figure before publication.',
    wrongUz: ['eʼtiborsiz qoldirmoq', 'tezda oʻqib chiqmoq', 'nashr qilmoq'], wrongRu: ['игнорировать', 'бегло просматривать', 'публиковать'],
    wrongEn: ['mitigate', 'concede', 'convey'],
  },
  {
    id: 'convey', term: 'convey', sense: 'to communicate (an idea or meaning)', kind: 'academic', city: 'newyork',
    uz: 'yetkazmoq, ifodalamoq', ru: 'передавать (смысл)',
    example: 'A concrete number of riders conveys the size of the increase.',
    wrongUz: ['yashirmoq', 'oʻlchamoq', 'qisqartirmoq'], wrongRu: ['скрывать', 'измерять', 'сокращать'],
    wrongEn: ['scrutinize', 'allocate', 'undermine'],
  },
  {
    id: 'integral', term: 'integral (to)', sense: 'essential to the whole', kind: 'academic', city: 'tashkent',
    uz: 'ajralmas, muhim qismi', ru: 'неотъемлемый',
    example: 'In Yusupov’s view, the tilework is integral to each station’s design.',
    wrongUz: ['ikkinchi darajali', 'zararli', 'tasodifiy'], wrongRu: ['второстепенный', 'вредный', 'случайный'],
    wrongEn: ['incidental', 'ambiguous', 'plausible'],
  },
  {
    id: 'prevalent', term: 'prevalent', sense: 'widespread, common', kind: 'academic', city: 'london',
    uz: 'keng tarqalgan', ru: 'распространённый',
    example: 'Cycling to work is more prevalent in the second survey group.',
    wrongUz: ['kam uchraydigan', 'yangi', 'taqiqlangan'], wrongRu: ['редкий', 'новый', 'запрещённый'],
    wrongEn: ['feasible', 'integral', 'ambiguous'],
  },
  {
    id: 'association', term: 'association (vs. causation)', sense: 'a link between two things that does not prove one causes the other', kind: 'academic', city: 'newyork',
    uz: 'bogʻliqlik (sabab-oqibat emas)', ru: 'связь (не причинность)',
    example: 'The data show an association between express trains and ridership, not causation.',
    wrongUz: ['sabab-oqibat', 'tasodif', 'qarama-qarshilik'], wrongRu: ['причинность', 'совпадение', 'противоречие'],
    wrongEn: ['causation', 'hypothesis', 'evidence'],
  },
  // ---------------- Math terminology ----------------
  {
    id: 'x-intercept', term: 'x-intercept', sense: 'the point where a graph crosses the x-axis (y = 0)', kind: 'math', city: 'tashkent',
    uz: 'x oʻqi bilan kesishish nuqtasi', ru: 'точка пересечения с осью x',
    example: 'The x-intercept of y = 2x − 6 is (3, 0).',
    wrongUz: ['y oʻqi bilan kesishish nuqtasi', 'qiyalik', 'parabola uchi'], wrongRu: ['точка пересечения с осью y', 'угловой коэффициент', 'вершина параболы'],
    wrongEn: ['y-intercept', 'slope', 'vertex'], graph: { axis: 'x', slope: 2, intercept: -6 }, contrast: 'y-intercept',
  },
  {
    id: 'y-intercept', term: 'y-intercept', sense: 'the point where a graph crosses the y-axis (x = 0)', kind: 'math', city: 'tashkent',
    uz: 'y oʻqi bilan kesishish nuqtasi', ru: 'точка пересечения с осью y',
    example: 'The y-intercept of y = −3x + 11 is (0, 11).',
    wrongUz: ['x oʻqi bilan kesishish nuqtasi', 'qiyalik', 'ildiz'], wrongRu: ['точка пересечения с осью x', 'угловой коэффициент', 'корень'],
    wrongEn: ['x-intercept', 'slope', 'vertex'], graph: { axis: 'y', slope: -3, intercept: 11 }, contrast: 'x-intercept',
  },
  {
    id: 'rate-of-change', term: 'rate of change', sense: 'how much the output changes per unit of input (slope)', kind: 'math', city: 'dubai',
    uz: 'oʻzgarish tezligi', ru: 'скорость изменения',
    example: 'In W = 0.8T + 12, the rate of change is 0.8 thousand liters per degree.',
    wrongUz: ['boshlangʻich qiymat', 'oʻrtacha qiymat', 'xatolik chegarasi'], wrongRu: ['начальное значение', 'среднее значение', 'погрешность'],
    wrongEn: ['y-intercept', 'median', 'margin of error'],
  },
  {
    id: 'margin-of-error', term: 'margin of error', sense: 'how far a sample estimate may plausibly be from the true value', kind: 'math', city: 'newyork',
    uz: 'xatolik chegarasi', ru: 'предел погрешности',
    example: '62% with a margin of error of 3 points gives a plausible range of 59% to 65%.',
    wrongUz: ['oʻzgarish tezligi', 'mediana', 'tanlanma hajmi'], wrongRu: ['скорость изменения', 'медиана', 'объём выборки'],
    wrongEn: ['rate of change', 'median', 'coefficient'],
  },
  {
    id: 'congruent', term: 'congruent', sense: 'having exactly the same size and shape', kind: 'math', city: 'astana',
    uz: 'kongruent, teng (shakllar)', ru: 'конгруэнтный, равный',
    example: 'The two triangular panels of the tower are congruent.',
    wrongUz: ['oʻxshash', 'perpendikulyar', 'parallel'], wrongRu: ['подобный', 'перпендикулярный', 'параллельный'],
    wrongEn: ['similar', 'perpendicular', 'parallel'],
  },
  {
    id: 'hypotenuse', term: 'hypotenuse', sense: 'the side opposite the right angle', kind: 'math', city: 'astana',
    uz: 'gipotenuza', ru: 'гипотенуза',
    example: 'The line of sight to the top of the tower is the hypotenuse.',
    wrongUz: ['katet', 'balandlik', 'mediana'], wrongRu: ['катет', 'высота', 'медиана'],
    wrongEn: ['adjacent side', 'opposite side', 'vertex'],
  },
  {
    id: 'opposite-side', term: 'opposite side (of θ)', sense: 'the leg across from the angle θ', kind: 'math', city: 'astana',
    uz: 'qarama-qarshi katet', ru: 'противолежащий катет',
    example: 'For the angle of elevation, the tower is the opposite side.',
    wrongUz: ['yopishgan katet', 'gipotenuza', 'asos'], wrongRu: ['прилежащий катет', 'гипотенуза', 'основание'],
    wrongEn: ['adjacent side', 'hypotenuse', 'diagonal'], contrast: 'adjacent-side',
  },
  {
    id: 'adjacent-side', term: 'adjacent side (of θ)', sense: 'the leg next to θ that is not the hypotenuse', kind: 'math', city: 'astana',
    uz: 'yopishgan katet', ru: 'прилежащий катет',
    example: 'The 75-meter distance along the ground is the adjacent side.',
    wrongUz: ['qarama-qarshi katet', 'gipotenuza', 'radius'], wrongRu: ['противолежащий катет', 'гипотенуза', 'радиус'],
    wrongEn: ['opposite side', 'hypotenuse', 'radius'], contrast: 'opposite-side',
  },
  {
    id: 'vertex', term: 'vertex (of a parabola)', sense: 'the highest or lowest point of a parabola', kind: 'math', city: 'london',
    uz: 'parabola uchi', ru: 'вершина параболы',
    example: 'The vertex (40, 32) is the highest point of the arch.',
    wrongUz: ['ildiz', 'simmetriya oʻqi', 'kesishish nuqtasi'], wrongRu: ['корень', 'ось симметрии', 'точка пересечения'],
    wrongEn: ['x-intercept', 'coefficient', 'span'],
  },
  {
    id: 'span', term: 'span (of a bridge)', sense: 'the distance between two supports', kind: 'math', city: 'london',
    uz: 'koʻprik oraligʻi', ru: 'пролёт моста',
    example: 'The arch has a span of 80 meters.',
    wrongUz: ['koʻprik balandligi', 'koʻprik ogʻirligi', 'koʻprik eni'], wrongRu: ['высота моста', 'вес моста', 'ширина моста'],
    wrongEn: ['vertex', 'capacity', 'rate of change'],
  },
  {
    id: 'capacity', term: 'capacity', sense: 'the amount a container can hold', kind: 'math', city: 'dubai',
    uz: 'sigʻim', ru: 'вместимость, ёмкость',
    example: 'Doubling the radius gives the reservoir four times the capacity.',
    wrongUz: ['balandlik', 'yuza', 'bosim'], wrongRu: ['высота', 'площадь', 'давление'],
    wrongEn: ['span', 'radius', 'median'],
  },
  {
    id: 'break-even', term: 'break-even point', sense: 'where two costs (or cost and income) are equal', kind: 'math', city: 'tashkent',
    uz: 'zararsizlik nuqtasi', ru: 'точка безубыточности',
    example: 'The break-even point is 30 passengers: both plans cost 60,000 so’m.',
    wrongUz: ['eng yuqori narx', 'chegirma', 'oʻrtacha narx'], wrongRu: ['максимальная цена', 'скидка', 'средняя цена'],
    wrongEn: ['vertex', 'margin of error', 'median'],
  },
  {
    id: 'inequality', term: 'inequality', sense: 'a statement that one quantity is greater or less than another', kind: 'math', city: 'tashkent',
    uz: 'tengsizlik', ru: 'неравенство',
    example: 'The inequality p > 30 shows when the group pass is cheaper.',
    wrongUz: ['tenglama', 'funksiya', 'nisbat'], wrongRu: ['уравнение', 'функция', 'отношение'],
    wrongEn: ['equation', 'function', 'ratio'],
  },
  {
    id: 'median', term: 'median', sense: 'the middle value of an ordered data set', kind: 'math', city: 'dubai',
    uz: 'mediana', ru: 'медиана',
    example: 'Replacing the largest value did not change the median.',
    wrongUz: ['oʻrtacha arifmetik', 'moda', 'diapazon'], wrongRu: ['среднее арифметическое', 'мода', 'размах'],
    wrongEn: ['mean', 'range', 'margin of error'],
  },
  {
    id: 'exponential-growth', term: 'exponential growth', sense: 'growth by the same factor in each time period', kind: 'math', city: 'dubai',
    uz: 'eksponensial oʻsish', ru: 'экспоненциальный рост',
    example: 'Output growing 5% a year is exponential growth: multiply by 1.05 each year.',
    wrongUz: ['chiziqli oʻsish', 'kamayish', 'doimiy qiymat'], wrongRu: ['линейный рост', 'убывание', 'постоянное значение'],
    wrongEn: ['linear growth', 'rate of change', 'median'],
  },
];

export const VOCAB_BY_ID = new Map(VOCAB.map((v) => [v.id, v]));
