# Ilm 1600

An open-world SAT game. A student picks a character and walks, runs and takes taxis through five cities — Tashkent, Astana, Dubai, London and New York — doing missions along the way. The goal is **English 800 + Math 800 = 1600**: two separate levels, each built from at least 60 active study days and at least 2,000 distinct correct answers in that section, then confirmed in a final trial.

Ilm 1600 is its own product. It has its own server, database and accounts, and does not depend on the F&F SAT platform.

## Run it

```bash
npm install
npm run build      # game for the server → dist/ilm1600, server → dist/server.mjs
npm start          # http://localhost:8080 — sign up, choose a character, play
```

Needs Node.js 22.13 or newer. The database uses Node's built-in SQLite, so there's nothing else to install or host. The `.node-version` file pins hosts to Node 22, the version this was tested on.

| Setting | Default | What it does |
|---|---|---|
| `PORT` | `8080` | Port to listen on |
| `DB_FILE` | `data/ilm1600.db` | Database file (created on first start; back this file up) |
| `STATIC_DIR` | `dist/ilm1600` | The built game |
| `SECURE_COOKIES` | off | Set to `1` behind HTTPS (adds `Secure` to the sign-in cookie) |
| `DEFAULT_TZ` | `Asia/Tashkent` | Time zone for students whose browser doesn't report one |

Other commands:

```bash
npm run dev            # demo with live rebuilds: http://localhost:5173 (developer preview: /#dev)
npm run build:demo     # → dist/demo — standalone demo, progress saved on the device only
npm run build:single   # → dist/single/index.html — the demo as one self-contained file
npm test               # engine, content, server and account tests
npm run test:e2e       # Playwright: full journey on laptop, tablet and phone
npm run simulate       # easy-only / mixed / hard-heavy learner simulations
```

## Put it online

The server needs three things from a host:
* Node 22
* a **persistent disk** for the database file — without one, every restart or update wipes all student accounts
* HTTPS

**Render (recommended; `render.yaml` is included)**
1. Put this folder in a GitHub repository.
2. On render.com: *New → Blueprint*, then pick the repository.
3. Render reads `render.yaml` and creates:
   * a Starter web service in Frankfurt
   * a 1 GB disk at `/var/data`
   * `DB_FILE=/var/data/ilm1600.db`
   * `SECURE_COOKIES=1`
   * a health check on `/api/health`
4. Click *Apply*. The first deploy builds the game and starts it at `https://ilm-1600.onrender.com` (or similar).
5. Optional: *Settings → Custom Domains* to use your own domain; HTTPS is automatic.

Render snapshots the disk every day, which doubles as a backup of student progress. Don't use Render's free instance for the real game: it can't attach a disk, so accounts would disappear.

**Railway (alternative)**
1. *New project → Deploy from GitHub repo*.
2. Add a **Volume** to the service, mounted at `/data`.
3. Set variables `DB_FILE=/data/ilm1600.db` and `SECURE_COOKIES=1`.
4. Railway runs `npm install`, `npm run build` and `npm start` automatically.
5. *Settings → Networking → Generate domain*.

**Your own server (VPS)**
1. Install Node 22.
2. Copy the folder and run `npm install && npm run build`.
3. Start `PORT=8080 SECURE_COOKIES=1 npm start` under a process manager such as systemd or pm2.
4. Put Caddy or nginx in front for HTTPS.
5. Back up `data/ilm1600.db`.

Run one instance only: the database is a single file on one disk.

## Accounts and security

* **Sign up / sign in** with a username (or email) and password. Passwords are hashed with scrypt and per-user salts. Sign-in runs in constant time and never reveals whether a username exists.
* **Sessions:** random 256-bit tokens, stored only as SHA-256 hashes. They live in an `HttpOnly`, `SameSite=Lax` cookie for 30 days, and signing out deletes the session on the server.
* **Scoring happens on the server.** The game sent to the browser contains no answer keys or explanations. Every answer goes to the server, which checks it with the same engine the tests use. An explanation is sent only after the answer is submitted.
* **Guards:**
  * every write needs an `x-ilm: 1` header
  * sign-in is limited per device and per username; a faked forwarded address can't get around the username limit
  * sign-ups are limited per network, set high enough for a whole classroom on one school connection
  * actions are rate-limited
  * settings are checked against an allow-list
  * each student's actions run one at a time, so double-clicks and retries can't double-reward
  * pages carry a strict Content-Security-Policy
* **Database tables:**
  * `server/db.ts`: `users` (now with role, status and test-account flags), `sessions`, `progress` (one row per student).
  * `server/content.ts`: versioned content — `questions`, `question_versions`, `missions`, `mission_versions`, `vocab`, `vocab_versions`, `releases`, `import_batches`, `reports`, `events` and `audit`.
  * `server/rules.ts`: `rules_versions`.
  * `server/admin-more.ts`: `question_reviews`, `key_corrections`.

  All migrations run automatically at start. They only add tables and columns, so existing saves keep working.

## Admin panel

`/admin` runs on the same server, with the same accounts and database. The **[admin guide](docs/ADMIN_GUIDE.md)** covers:
* first-Owner setup (a one-time code in the server log, or `ILM_SETUP_CODE`)
* roles
* importing, reviewing, publishing and rolling back
* game rules
* vocabulary
* player support
* multiplayer: feature switches, chat reports, coins, the shop, cars and the arena

Templates: `templates/question-import-template.json` and `templates/vocab-import-template.json`.

## Playing

* **Characters.** Students choose who to play as — **Ruxshona, Madina, Sanjar or Muhammadamin** — and an outfit colour. The other three appear in each city as classmates. You can change character any time from *Progress → Settings*.
* **Mentors.** **Ustoz Saidakbar** (calm guide), **Bilol** (enthusiastic, makes the mistakes you must catch) and **Muxlisa** (sharp questioner) wait at each city's story mission.
* **Open world.** Streets with traffic that stops for you, pedestrians on the pavements, street lamps, shopfronts, crossings, bridges and rivers you can't walk into. You'll also find:
  * a GTA-style minimap with a waypoint arrow
  * a column of light over your next stop
  * name tags over people and places
* **Moving around.** Walk anywhere. When a mission continues somewhere else, the mission panel offers **Walk there** (sets a waypoint) or **Take a taxi**. The map can also taxi you to any landmark.
* **Controls:**

| | Laptop / desktop | Tablet | Phone |
|---|---|---|---|
| Move | W A S D / arrow keys | on-screen joystick | on-screen joystick |
| Run | hold Shift | Run button | Run button |
| Jump | Space | Jump button | Jump button |
| Talk / enter | E or Enter, or click the prompt | tap the prompt | tap the prompt |
| Look | drag; scroll to zoom | drag | drag |

The layout is chosen automatically:
* **Phone:** short side under 600 px.
* **Tablet:** touch screen.
* **Laptop:** mouse and keyboard.

Students can override it in *Settings → Screen layout*. Phones use lighter graphics; with no WebGL, or in *Light map mode*, every mission is still playable from a 2D city list.

## Playing together

* **Character.** The first time a student opens **Friends**, they make a character: a preset, face, skin tone, hairstyle and colour, outfit and up to four accessories, previewed in 3D. The name tag shows their display name or username — never an email or account ID — the same way in the lobby, chat, the city and results.
* **Private groups.** The host creates a group and shares a six-letter code or an invite link (`/?join=CODE`). 2–4 students by default. The lobby shows each member's avatar, whether they are online, ready and eligible, and the chat. The host picks the mission and the team style, can remove someone, and hands over to another member automatically after a disconnect.
* **Chat.** In the lobby, the city, missions and results: a side panel on laptops, a drawer with an unread badge on phones and tablets. Opening it keeps the student's draft answer, camera and step. Quick messages are translated (UZ / RU / EN). Students can mute or report a message.
* **Team missions.** *Solve together*: everyone locks in an answer privately; answers are revealed only when everyone has answered (or the host continues after a timeout); the team discusses and agrees. *Split roles*: in **Metro Fare Showdown**, the fare modeller and the news fact checker work on different steps and meet at the newsroom; roles rotate next time. Credit is always individual (see the admin guide).
* **Ilm Coins and the shop.** Earned from new correct answers, finishing missions, teamwork and recovering missed skills, with a breakdown on the results screen. Spent on car rentals and arena blasters. The shop has a full history.
* **Cars, the driving course and blaster tag** (each switched on by the Owner) are described in the next section.

## Driving, the course and the arena

Everything here is optional and never changes SAT progress, XP or levels. Each part has its own switch in the admin panel and starts **off**.

**Renting the sedan (city driving).** In Tashkent, the rental point is a kiosk with three parking bays across the avenue from the metro.
* Walk up and press **E** (or tap the prompt). The kiosk shows the price (15 Ilm Coins), the seats (4) and the time (10 minutes) before anything is charged.
* The car waits in a bay with the renter in the driver's seat. Group members choose **Friends → Ride along** and each takes a separate seat (seat 2, 3, 4). Only the renter pays.
* Everyone in the car sees the same position, brake lights and seats. The passengers travel with it.
* When the rental ends, or the driver presses **Return car**, everyone steps out together at a safe spot. **Get out** (E) lets one person step out.
* In the city, cars ghost through each other (no collisions between students), and the station plazas are protected: a car can't drive onto them.
* Curbs give a thump and a small bump. Walls and barriers scrape and stop the car without launching it, and the car doesn't keep re-hitting a wall it is resting against. If a car is stuck, **Return to road** (on the dashboard) puts it back on the nearest lane.
* The district is modelled on the reference photos: a signalised junction on Gazeta ko'chasi, a pedestrian crossing at the metro, painted rental bays, the Herald car park, bollard-protected plazas and a Chorsu-style market arcade. Photo credits stay in the photo viewer.

**The driving course.** A closed course next to the district: a braking strip, a slalom and a parking box. Course cars are free (15 minutes; an abandoned car returns itself after 20 seconds). On the course, cars **do** collide with each other: both drivers see the same hit, and dents show on the side that was hit. Course tasks: a timed slalom (2 s added per cone knocked), precision parking (under 0.6 m from the centre and 10° off), and the braking strip.

**Traffic police** (separate switch). Officers signal a driver to stop, warn about red lights and speeding, and guide a stuck car back to the road. Warnings never touch progress.

**The Tashkent Braking Test** (a team mission at the course; needs the course switch). Two students take turns:
1. One drives down the braking strip and brakes; the other records. The game measures from the first brake input until the car stops and writes the speed and stopping distance into a shared table.
2. The roles swap for run 2, at a different speed.
3. Each student then answers questions built from the two runs exactly as shown in the table, labelled as game-simulation data. The server grades them; the answer key never reaches the browser. Credit is individual.

**Blaster tag arena** (separate switch). Buy a blaster in the shop (price shown first; every blaster plays the same, only the colour and trail differ) and choose **Go to the blaster arena**.
* First time in: a warm-up with training targets. When a second player joins, a round starts: two teams (Orange ▲ and Teal ●), first to 10 tags wins, 2-second respawns.
* The reticle shows where you aim, and the energy meter limits how fast you can fire.
* Your pulse appears immediately; a tag counts only when the server confirms it, and a resent pulse never counts twice.
* Walls, crates and energy shields block shots for everyone. Each kind of hit has its own sound and shape: square dust chips on concrete, spark streaks on metal, a hexagon ripple on shields, an expanding ring on targets, and a six-point star burst with a rising “+1” for a confirmed tag.
* **Leave the arena** returns you to the city at once, at no cost.

**Controls**

| | Laptop / desktop | Phone and tablet | Gamepad |
|---|---|---|---|
| Accelerate | W / ↑ | Gas pedal (right) | Right trigger |
| Brake; hold after stopping to reverse | S / ↓ | Brake pedal (right) | Left trigger |
| Steer | A D / ← → | Steering pad (left) | Left stick |
| Chase / hood camera | C | ⋯ → Hood view / Chase view | Y |
| Headlights | L | ⋯ → Lights | X |
| Reset camera | R | ⋯ → Reset view | B |
| Get out of the car | E | Get out | A |
| Fire (arena) | F or click | Fire button | Right trigger or A |

The dashboard shows speed in km/h and an **R** when reversing. Opening chat, or any text box, releases every key and pedal. A phone keyboard can never leave the accelerator pressed, and chat never drives the car.

**Settings** (*Progress → Settings*):
* **Graphics:** Automatic, Low or High.
* **Steady driving camera:** no shake or speed zoom.
* **Reduce flashes in the arena.**
* **Show frame rate.**
* **Volume:** four sliders (vehicles, arena effects, city ambience, interface).
* The device's reduced-motion setting is followed automatically.

## Progression, exactly as specified

* **English** is the SAT Reading and Writing section; **Math** is SAT Math. Each has its own level from 0 to 800, and Journey Level = English + Math (up to 1600).
* **Section level:**
  * Linear interpolation between (0,0), (330,200), (760,400), (1260,600), (1630,700) and (2000,790), rounded down to a multiple of 10.
  * Effective progress = distinct correct answers + min(50, 0.05 × medium + 0.10 × hard).
  * The 2,000-answer gate always uses the real distinct count.
* **Cities** unlock at Journey Level 0, 410, 810, 1210 and 1410.
* **XP** = round(base × min(1.15^(streak−1), 4)), with base 10 / 20 / 35. A miss resets the streak. A comeback adds +15 XP, once per resolved review.
* **An active day** is a completed mission with at least 5 scored questions and every mistake reviewed. It counts once per date, in the student's saved time zone.
* **Final trial**, one per section:
  * unlocks at 60 active days **and** 2,000 distinct correct answers in that section
  * 20 fresh trial-pool questions (5 per domain); pass at 80%
  * a failed attempt assigns targeted practice in the missed domains before a fresh attempt
  * each pass awards 800 for that section only

Rewards can't be gamed:
* Repeat submissions return the stored result.
* Revealing a solution or retrying after feedback is practice only.
* A missed question can still count later, but only in a later review session.

## Where things are

| Area | Where |
|---|---|
| Server, accounts, database | `server/server.ts`, `server/auth.ts`, `server/db.ts` |
| Content releases, admin API, rules | `server/content.ts`, `server/admin.ts`, `server/admin-more.ts`, `server/rules.ts` |
| Admin panel screens | `src/admin/` |
| Progression, XP, streaks, active days, trials | `src/engine/` |
| Questions, cities, missions, vocabulary | `src/content/` |
| Students and mentors | `src/content/characters.ts`, `src/content/mentors.ts` |
| Open world (movement, collisions, traffic, crowds, minimap) | `src/gfx/world.ts` |
| Renderer and city scenes | `src/gfx/renderer.ts`, `src/gfx/kit.ts`, `src/gfx/cities/` |
| Screens (sign-in, character choice, world, missions, sheets, trials) | `src/ui/` |
| Multiplayer server (groups, chat, team sessions, coins, cars, arena) | `server/mp.ts`, `server/ws.ts` |
| Multiplayer screens and live client | `src/mp/client.ts`, `src/ui/Friends.tsx`, `src/ui/Coop.tsx`, `src/ui/Creator.tsx`, `src/ui/Shop.tsx`, `src/ui/Arena.tsx` |
| Car physics (bicycle model, sprung body, surfaces, contacts) and the car model | `src/gfx/vehicle/sim.ts`, `src/gfx/vehicle/surface.ts`, `src/gfx/vehicle/model.ts` |
| Shared driving and arena layouts (used by the server and the scene) | `src/content/drive.ts`, `src/content/arena-layout.ts` |
| Tashkent metro district, driving course and arena scenes, hit effects | `src/gfx/cities/tashkent-district.ts`, `src/gfx/cities/arena.ts`, `src/gfx/arenaFx.ts` |
| Sound (synthesised, 3D, four volume groups) | `src/audio/sound.ts` |
| The Tashkent Braking Test screen | `src/ui/Braking.tsx` |

The 3D engine is a compact WebGL2 renderer written for this project. It has shadows, fog, sky, procedural textures, wall ambient occlusion and batching. All buildings, people and textures are generated in code, so the game downloads no model files and a city loads in one small chunk. The landmarks were modelled from reference photographs of the real places (see `public/photos/CREDITS.md`); those photos load only when a player opens a landmark's photo.

## Adding content

* **Your question banks:** on a running server, use **Admin → Import questions**. It checks the file before writing anything, imports as drafts and goes live when you publish. Offline, export to the format in [`IMPORT_FORMAT.md`](IMPORT_FORMAT.md) and run `npm run import -- export.json --figures <dir>`. Either way:
  * duplicates, broken figures, missing answers and incomplete explanations are reported;
  * trial items stay out of practice;
  * F&F bank exports are converted automatically.
* **Photos of the real places:** `public/photos` holds the credited photos shown on landmark cards. `public/photos/CREDITS.md` lists every photo's licence, the edits made, and which 3D scenes each one shaped; the same list is in the game under Settings → Photo credits. The photo data lives in `src/content/photos.ts`. To compare a 3D landmark with a photo, render it with `node tools/scene-shot/shoot.mjs shots.json outDir`.
* **Character packs:** set `window.ILM1600_CHARACTER_PACK` (same shape as `ORIGINAL_PACK` in `src/content/mentors.ts`) to replace mentor names, portraits and lines as one unit.
* **Calculator:** if the page loads Desmos (`window.Desmos`), it replaces the built-in calculator.

## Developer preview

Open `/#dev` on the demo build. It runs the full game on an in-memory sandbox, so nothing is saved. It has:
* presets that jump to any city, trial-ready states and the gate checks (59 days; 1,999 answers)
* the content report
* an import validator
* the learner simulations

## Mobile and desktop apps later

The game is already an installable web app: it has a manifest and an icon, so "Add to Home Screen" works on phones and tablets. The same build can be wrapped without changes:
* **iOS / Android:** Capacitor. Point `apiBase` at the hosted server via `window.ILM1600_CONFIG`. The server already returns a sign-in token to apps that send `x-ilm-client: app`. What remains is allowing the app's origin (CORS), because cookies don't cross origins.
* **Windows / macOS / Linux:** Tauri or Electron.

## Frame rate

Measured with `node tests/e2e/perf.mjs` (28 Nov 2026) in the build container. This is a software renderer on 2 CPU cores, with no GPU: headless Chromium 158 on ANGLE → Mesa llvmpipe, an Intel Xeon at 2.30 GHz and 8 GB of RAM. Average frames per second over 8–10 s, after a 4 s settle:

| Scene | Phone size 390×844, Low | Phone size, High | Laptop size 1366×768, Low | Laptop size, High |
|---|---|---|---|---|
| Walking by the rental point | 15.7 | 10.9 | 5.1 | 3.7 |
| Driving on the avenue | 13.6 | 9.2 | 4.6 | 3.4 |
| Arena warm-up | 17.3 | 15.9 | 6.1 | 5.5 |

What this shows: Low is about 1.4–1.5× faster than High in the city, and the district, driving and arena all render without errors. It does **not** show the 30 FPS phone or 60 FPS laptop targets. Those depend on a real GPU and haven't been measured yet. To check on a device, turn on *Settings → Show frame rate* (or run `perf.mjs` against that browser) in the same three scenes.

## Tested

* `npm test`: 37 tests (engine, content, server, accounts, multiplayer and car physics). They cover:
  * the progression maths and XP rules
  * duplicate-submission safety and trial gates
  * sign-up validation, cookie flags, sign-in rate limits, write-header checks and settings allow-lists
  * account isolation and server-side scoring
  * group privacy and removal (the invite code changes), hidden answers before the reveal, forged team runs, coin-ledger idempotency, and refunds for rentals cut short by a restart
  * the staff preview: draft settings for that staff member only, free, unsaved, and closed to and from student groups
  * an update adding new built-in missions and questions to an existing database once, without touching staff edits
  * car physics: smooth acceleration, braking to a reliable stop, reverse only after stopping, speed-sensitive steering with lean that settles, curbs that bump without launching, walls that stop without tunnelling, no repeated impacts while resting against a wall, sideswipe scrapes, and two colliding cars both responding
  * braking-test questions built from the displayed (rounded) numbers
* `npm run test:e2e`: 256 Playwright checks in Chromium with software WebGL, on the real server.
  * **Accounts (39):** laptop 1366×860, tablet 1180×820 (touch) and phone 390×844 (touch). Sign up (and weak-password rejection), choose a character and outfit, walk with keys or joystick, taxi via the map, interact with E or tap, start a mission, check the server saved it, sign out and back in.
  * **Tashkent (35):** the full first-mission loop on laptop and phone, including walking or taxiing to the Herald mid-mission, refresh-and-resume, and double-click safety.
  * **Journey (25):** all city transitions, the 3D explainers, trial gates, a Math-only 800 and remediation after a failed trial.
  * **Gameplay (5):** grammar, debates, vocabulary and spaced review in light map mode.
  * **Photos (14):** landmark photos, credits and the photo viewer on laptop and phone.
  * **Admin (42):** first-Owner setup, roles, import, review, publish and rollback, rules and player support.
  * **Multiplayer (50):** two signed-in students (plus an outsider and a phone):
    * group, chat, join by code, avatars and name tags
    * the metro mission with split roles and a solve-together question; chatting without losing drafts; one team outcome and separate credit
    * disconnect and resume
    * renting the sedan with a passenger, where only the renter pays
    * blaster tag with an unaffected outsider
    * chat reports, hiding and removal
    * the admin Multiplayer page with all six switches
    * the join → chat → solve → resume flow on a phone
  * **Driving (19):** two students and a phone:
    * the rental kiosk (price, seats and time first), the car in a bay, separate seats
    * the passenger sees the brake lights before the car stops, in the same place as the driver
    * chat releases every pedal, and typing never drives
    * curb thumps versus a guard-rail scrape
    * two course cars colliding with the same confirmed hit and damage for everyone, and visible dents
    * Return to road, a driver dropping out, and two students racing for the driver's seat
    * phone pedals, and the phone keyboard never leaving the gas pressed
  * **Arena (14):** the warm-up target (one sound per hit), teams and the score limit, a wall that blocks a shot, one server-confirmed tag with its own sound, a resent pulse that doesn't count twice, an unaffected outsider, a reconnect mid-round and leaving.
  * **Braking Test (13):** two students record two runs at different speeds, swapping roles. The questions are built from the table's exact values and name the drivers. The key matches the displayed values, credit stays individual, and the browser never receives the answer key.
* Every suite also checks that the server logged no errors.
