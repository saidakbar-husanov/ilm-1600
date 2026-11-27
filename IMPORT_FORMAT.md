# Question import format — `ilm1600-question-import@1`

The game reads your existing banks through one JSON file per export. A full example with three items is in [`templates/question-import-template.json`](templates/question-import-template.json).

```json
{ "format": "ilm1600-question-import@1", "source": "…", "questions": [ { … }, { … } ] }
```

## Fields

| Field | Required | Accepted values | Notes |
|---|---|---|---|
| `id` | yes | any stable string | **Preserved exactly.** Student records, attempts and credits key on it. Never reuse an ID for a different item. |
| `section` | yes | `math` · `english` · `rw` · `Math` · `English` · `Reading and Writing` · `EBRW` | English means the SAT Reading and Writing section. |
| `domain` | yes | official SAT names or ids: `Algebra`, `Advanced Math`, `Problem-Solving and Data Analysis`, `Geometry and Trigonometry`, `Information and Ideas`, `Craft and Structure`, `Expression of Ideas`, `Standard English Conventions` | Must belong to the section. |
| `skill` | yes | free text | Drives spaced review and comeback bonuses; keep names consistent. |
| `difficulty` | yes | `easy`/`medium`/`hard` or `1`/`2`/`3` | Medium and hard items add the capped map bonus. |
| `type` | yes | `mc` or `spr` (`grid-in` also accepted) | |
| `passage` | R&W | text; `______` marks a blank; `[[text]]` underlines; `\n` line breaks | Keep passages self-contained and in English. |
| `stem` | yes | text | |
| `choices` | `mc` | four `{ "id": "A", "text": "…" }` objects or four strings | |
| `answer` | yes | `"B"` for `mc`; `{ "accepted": ["3/2", "1.5"] }` or `"12"` for `spr` | SPR answers are compared numerically, so `3/2`, `1.5` and `1.50` all match. Non-terminating values (e.g. `2/3`) also accept SAT-style decimals such as `.6666` and `.6667`. |
| `explanation.en` | yes | text | Shown after submission. Under 40 characters is flagged as too short. |
| `explanation.uz` / `.ru` | recommended | Uzbek (Latin) / Russian (Cyrillic) | Shown as the bilingual key idea; missing translations are warnings. |
| `explanation.whyWrong` | recommended (mc) | `{ "A": "…" }` per wrong choice | Powers “why your choice fails” and the evidence duels. |
| `figure` | optional | `{ "kind": "image", "src": "figures/x.svg", "alt": "…" }` or the built-in `table` / `right-triangle` / `line-graph` objects | Images: SVG, PNG or JPG. Pass `--figures <dir>` (the folder the `src` paths are relative to): broken paths are reported and the files are copied into `public/`, so the game serves them. Missing `alt` is a warning. |
| `pool` | optional | `practice` (default) or `trial` | Trial items are kept out of practice so final attempts stay fresh. |
| `city` | optional | `tashkent` `astana` `dubai` `london` `newyork` | Themes the item into that city’s quests. |
| `presentation` | optional | see `Presentation` in `src/engine/types.ts` | Escaping-word clue, evidence-duel spans, grammar sides, newsroom desk, mentor debate. Strings must be exact substrings of the passage. |
| `source` | optional | `{ "origin", "ref", "version" }` | Kept with the item. |

## Running an import

```bash
npm run import -- exports/bank-2026-11.json --figures exports/ --report import-report.json
npm run build
```

The importer writes the accepted items to `src/content/imported-bank.json`, copies image figures into `public/`, and prints:

* counts per section, domain, difficulty and pool;
* **errors** (item rejected): missing id, unknown section or domain, missing or invalid answer, answer not among the choices, wrong choice count, missing English explanation, broken figure path, duplicate id, **duplicate content** (same passage, stem and choices as another item, even with a new id);
* **warnings** (item kept): short explanations, missing Uzbek/Russian, missing distractor notes, missing alt text, a stem that mentions a figure without one;
* exactly how many eligible practice items each section still needs to reach 2,000, and how many trial items the reserve still needs (target: 40 per section — one attempt plus one fresh retry — with at least 10 per domain).

`--dry-run` validates without writing. `--replace-starter` drops the built-in starter items from the totals (imported items win on an ID clash either way).

The developer preview (`#dev`) has the same validator in the browser: paste or choose a file and play the imported items in the sandbox before committing them.
