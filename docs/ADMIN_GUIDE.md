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
