# Content report — starter campaign

Your production question banks were not available to this build, so the game ships an original starter campaign. Nothing was padded with cloned or number-swapped variants.

## Available now

| | Math | English |
|---|---:|---:|
| Practice items | 28 | 28 |
| — per domain | 7 each (Algebra, Advanced Math, PSDA, Geometry & Trig) | 7 each (Information & Ideas, Craft & Structure, Expression of Ideas, Conventions) |
| — difficulty (easy / medium / hard) | 9 / 15 / 4 | 6 / 16 / 6 |
| Final-trial reserve (kept out of practice) | 20 (5 per domain) | 20 (5 per domain) |

* Every item has an English explanation, an Uzbek and a Russian key idea, and a note for each wrong choice. The importer validates the starter bank with zero errors and zero warnings.
* 27 practice items are woven into seven scripted missions: five signature missions (one per city, each using both sections), *Bilol’s Shortcut* (with a later transfer check), and *Two Histories*. The rest feed generated quests, duels, reviews, boss and timed missions.
* Vocabulary: 31 sense-specific entries (16 academic, 15 Math), each with Uzbek (Latin), Russian (Cyrillic), an example sentence and plausible distractors in all three languages. *qualify (a claim)* and *qualify (for a competition)* are separate entries; *x-intercept* and *y-intercept* come with a graph and the axis named.
* 48 missions across five cities: 7 scripted and 41 generated (8 per city, plus targeted practice).

## Missing for the full 60-day journey

| | Math | English |
|---|---:|---:|
| Eligible practice items needed | 2,000 | 2,000 |
| Available | 28 | 28 |
| **Missing** | **1,972** | **1,972** |
| Trial reserve target (one attempt + one fresh retry) | 40 (10 per domain) | 40 (10 per domain) |
| Available | 20 | 20 |
| **Missing** | **20** (5 per domain) | **20** (5 per domain) |

With the starter bank a student can play every Tashkent mission for real and accumulate genuine progress, but cannot reach Astana (Journey 410) without imported questions. The developer preview (`#dev`) loads synthetic progress states so every city, both trials and both gate checks can be inspected without touching student saves.

Run `npm run import -- <export.json>` to load your banks; the same report is printed with the new totals.
