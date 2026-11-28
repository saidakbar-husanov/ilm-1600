# Ilm 1600 — Admin guide

The admin panel lives at **`/admin`** on the same server as the game (for example `https://ilm1600.onrender.com/admin`). It uses the game's own accounts, database and releases. It does not depend on F&F.

## 1. First start and the first Owner

1. Deploy or start the server (`npm run build && npm start`). Database migrations run by themselves on every start. They are additive, so existing players, saves, URLs and storage keys keep working.
2. Until an Owner exists, the server prints a one-time code in its log:
   `Open /admin and enter this one-time setup code: XXXX-XXXX-XXXX`
   On Render, find it under **Logs**. To choose the code yourself, set the environment variable `ILM_SETUP_CODE` before the first start.
3. Open `/admin`, enter the code, then either create a new account or name an existing one. For an existing account you also enter its password. That account becomes the **Owner**, and the code stops working.
4. Remove `ILM_SETUP_CODE` from the environment once setup is done. It is ignored after the first Owner exists, but it shouldn't sit there.

## 2. Roles

The server enforces every role. Hiding a button is only a convenience.

| | Content Editor | Admin | Owner |
|---|---|---|---|
| Edit drafts, import, handle reports, preview | ✓ | ✓ | ✓ |
| Publish releases, players (view, suspend, sign-in help, restart a mission) | | ✓ | ✓ |
| Roll back releases, staff and roles, game rules, sensitive corrections, full reset | | | ✓ |

**Settings → Staff & roles** changes roles. The last Owner can't be removed or demoted.

**Sign-in help** gives the player a temporary password. It works once, expires after 24 hours, and forces a new password at the next sign-in. Give it to the player in person; it never appears in any log.

## 3. Importing questions

**Content → Import questions.**

1. Upload a `.json` file or paste JSON. Two formats are accepted:
   - Ilm format: download the template from the page or use `templates/question-import-template.json`.
   - The F&F bank export: it is converted automatically.
2. Press **Validate**. Nothing is written yet. Every row is listed as one of:
   - **New**
   - **Unchanged**: identical to what's already stored.
   - **Conflict**: same ID, different content. The changed fields are named.
   - **Invalid**: the row number, ID, field and a plain explanation.

   Likely duplicates (the same question under another ID) are flagged too.
3. Optionally apply shared metadata (section, domain, skill, difficulty, pool, tags) to the selected rows.
4. For each conflict, choose **skip** or **update**. Then **Import as drafts**. Download the rejected rows, fix them and import again; re-importing never creates duplicates.
5. Every import is recorded under **Import batches**: file, uploader, date, IDs, outcomes and counts.

Imported questions are **drafts**. Students see nothing until you publish.

## 4. Reviewing questions

- **Questions** shows the full bank. You can filter by section, domain, skill, difficulty, type, pool, language, batch, status and tag. Open any question to:
  - see which missions and trials use it, its answer statistics and its version history;
  - preview it exactly as students see it (desktop or phone, EN–UZ or EN–RU).
- **Reports → Student reports** collects the students' "Report an issue" flags. Reports about the same question version and issue are grouped. Assign them, add notes, set a status, link the fix release, and replay exactly what the student saw.
- **Reports → Teacher review queue** combines student reports with answer patterns. It flags questions where most students pick the same wrong answer, or where very few answer correctly. It uses first attempts only, from at least 10 students; retries are shown separately. Mark each question **Verified**, **Needs revision** or **Recommend withdrawal**. A key is never changed automatically.
- **Wording or translation fix**: edit and publish. Nobody is rescored, and nobody gets a second credit.
- **Wrong answer key**: in the question, choose **Correct the answer key…** (Admin or Owner).
  1. You see how many attempts change and how many students gain or lose credit.
  2. You give a reason.
  3. On apply, the fix is published, and earlier practice attempts are regraded with the old and new outcome recorded.
  - XP already earned and final-trial results are not changed.

## 5. Missions, cities and vocabulary

- **World → Missions**: create or edit a mission. Set its city, landmark, prerequisites, objective, question pool (hand-picked or by rules), count and rewards.
  - The editor shows how many published questions are eligible, and flags shortages.
  - **Preview** plays the mission on a throw-away test player. It never touches real progress or analytics.
- **World → Cities & mentors** lists for each city:
  - its level range (Tashkent Start–400, Astana 410–800, Dubai 810–1200, London 1210–1400, New York 1410–1600);
  - its landmarks, mission order and travel links;
  - mentor dialogue.

  Gaps, overlaps, missing landmarks and unreachable or circular missions are flagged.
- **Content → Vocabulary**: one entry per word sense, with the English term and meaning, the Uzbek (Latin) and Russian (Cyrillic) translations, distractors in all three languages, a topic and a city.
  - Mark each translation **Approve** or **Needs a fix**. Editing a translation sends it back to "not reviewed".
  - **Bulk import** and **Export JSON** use `templates/vocab-import-template.json`.
  - A release with a missing translation, or a mission using an unpublished word, will not publish.
  - Vocabulary progress stays on the word's ID, so a translation fix never gives a second reward. Vocabulary points are separate from the 2,000-question requirement.

## 6. Publishing and rolling back

**Releases** lists every draft and change waiting: questions, missions and vocabulary.

1. Tick what goes in and press **Check this release**. You see what changes and any problems, for example a mission whose pool would be too small, a missing translation or a broken prerequisite. If there is any error, nothing is published.
2. Add a release note and press **Publish release** (Admin or Owner). The whole bundle goes live in one step. If anything fails, the old release stays live.
3. **Students mid-mission keep the version they started with.** Credit is tied to the question's stable ID, so nobody gets duplicate credit across releases.
4. **Roll back** (Owner): in History, choose **Roll back to this** on an earlier release and give a reason. Its content becomes live again as a new release. Nothing is deleted, and you can roll forward the same way.

## 7. Game rules (Owner)

**Settings → Game rules** shows the rules in effect: the anchors, 2,000 distinct answers, 60 active days, the trial size and pass mark, XP and streaks. The original specification is the default.

To change a rule:

1. Edit it and press **Simulate these rules**. The simulator runs the live game's own level and trial-eligibility functions. It shows:
   - how many existing players would see a different level or trial eligibility;
   - when three representative learners would reach each city.
2. Give a reason, choose an effective date (or leave it empty for now) and save. Each save is a new version in the history; to go back, load an old version and save it again.
3. From the effective date, levels and eligibility follow the new rules. XP, credit, counted days and passed trials are never taken away.

## 8. Player support

**Players**: search by username, ID or email. A player's page shows their progress, missions, trials, vocabulary and recent activity. Actions:

- **Why is this locked?** for a city, mission or final trial. It separates what the player still has to do (for example "needs 14 more active days") from what the game is missing (for example "not enough fresh trial questions in Geometry").
- **Restart a stuck mission**: only that mission's run is reset; other progress is untouched.
- **Correct progress**: grant or remove a credit, or add an active day. You give a reason, and the before and after values are recorded. Removing credit is Owner-only.
- **Suspend or reactivate**, **sign-in help** (a temporary password), and **mark as a test account** (excluded from analytics).
- **Full reset** (Owner): you type the username to confirm.

Every action above is recorded in **Settings → Audit history**, which is searchable.

## 9. Analytics

**Reports → Journey analytics** shows, per city and mission: entered → started → completed → unlocked next. The denominators are stated on the page.

- Drop-off is shown per step, with asset-loading errors.
- "No data yet" means tracking started after that period. It is not the same as zero.
- Admin previews and test accounts are never counted.

## 10. Multiplayer

**Players → Multiplayer** controls everything students do together. Staff with player access can view it; changing settings needs player-management rights.

**Features (Owner only).** Six switches, each enforced by the server — a switched-off feature disappears from the game and its requests are refused:

| Switch | Starts | What it does |
|---|---|---|
| Team missions | on | Groups play a mission together: *Solve together* (everyone answers privately, then the answers are revealed, discussed and agreed) or *Split roles* (each student does a different part; in the Tashkent metro mission, one is the fare modeller and one the fact checker). |
| Group chat | on | Text chat and quick messages inside private groups only. |
| City driving (car rentals) | off | Students spend coins at the Tashkent rental point to rent the sedan; friends ride free in separate seats. Cars ghost through each other in the city, and plazas are car-free. |
| Driving course | off | The closed course: free course cars, slalom, braking strip and parking box, with full car-to-car contact and shared damage. Needed for **The Tashkent Braking Test** mission. |
| Traffic police | off | Officers signal drivers to stop, warn about red lights and speeding, and guide stuck cars back to the road. Warnings never touch progress. |
| Blaster tag arena | off | An opt-in arena with training targets, and the blaster shop. Nothing in it affects SAT progress. |

Release team missions and chat first; switch on cars, police and the arena once you have tried them.

**Groups and chat.** Largest group (default 4), invite-code lifetime (24 h), messages a student may send per minute (12), how long the host waits before continuing without a missing teammate (60 s), and how long messages are kept (30 days, Owner only). Older messages are deleted automatically.

**Chat reports.** When a student reports a message, it appears here with the eight messages before it, four after, and the group's members. Staff do not see chats that nobody reported. Actions: **Dismiss**, **Hide the message** (it disappears for the whole group at once) or **Remove sender from group** (their live chat and history access end immediately, and the group gets a new invite code so they can't rejoin with the old one). Add a note; every action is in the audit history.

**Ilm Coins.** Coins are separate from XP, levels and credit and are only spent in the shop. Set how many a student earns per newly credited easy, medium or hard answer, for finishing a mission (with a minimum number of scored questions), the teamwork bonus, and recovering a missed skill. Each mission run pays once. Corrections in assisted (team-corrected) answers count as practice and earn nothing extra.

**Shop, cars and arena.** Edit blaster names, prices and colours (every blaster plays the same — price only changes the look), the cars (seats, price, colour, availability) and the rental length (default 10 minutes). If car rentals are switched off, or the server restarts (for example during an update) while cars are out, those rentals end and the coins are paid back once.

**Driving.**
* **Handling preset:** *gentle* (top speed about 50 km/h, softer steering), *standard* (about 60 km/h; the default) or *sporty* (about 80 km/h, quicker steering).
* **Collision intensity:** 0.5 (soft) to 1.5 (strong). Scales how much a car bounces and spins when it hits a wall, a barrier or another car (default 1). Dents are cosmetic and work the same at every setting.
* **Course car time:** 5–60 minutes (default 15). An empty course car goes back to the bays after 20 seconds.
* **Graphics default:** auto, low or high, for students who haven't chosen in their own settings.

**Arena.**
* **Score limit:** first team to this many tags wins, 3–50 (default 10).
* **Round length:** 30–900 seconds (default 120).
* **Respawn time:** 1–20 seconds (default 2).
* **Most players in one arena:** default 8.

**Preview these settings.** Before saving, an Admin or Owner can press **Preview these settings**. This opens the game in a new tab using the unsaved settings, for that staff member only:
* every feature in the draft is available, and rentals and blasters are free;
* nothing is charged, earned or saved (journey actions run on a throw-away copy);
* the preview can't join student groups, and students can't join a preview group.

A banner (“Staff preview — nothing is charged or saved”) shows while it is open. While a preview tab is open, the whole staff account is in preview, in every tab, so preview from a staff account rather than one that also plays as a student. Close the tab to end it; press **Save multiplayer settings** to apply them for everyone.

**Coin corrections.** Find a student, see their balance and full history, and add or remove coins with a required reason. Corrections are audited. The economy summary counts real students only (no staff or test accounts).

**Rules that do not change.** Core missions and travel are always free. Team-mission credit is individual: each student's own first answer decides their credit, the 60-day / 2,000-answer trial gates are unchanged, and final trials stay individual. Purchases and rewards are idempotent: a repeated request is never charged or paid twice.

