# ALLEN 1.7 · private study library

`public/` is the single student UI and owner panel. `server.js` serves it as a PWA with a Node 22 SQLite backend. The Android Gradle project packages those same files and `lib/schema.sql`, and runs using a private WebView, loopback server and on-device SQLite. With Supabase set up, people sign in and their library follows them to every device; without it, each installation keeps to itself. There are no npm dependencies at runtime for the standalone Node server.

## Accounts and sync: Supabase Setup Guide

Since 1.6 everyone signs in to an account of their own. The web app and every APK keep a full copy in SQLite, so screens open instantly and work offline, and a small sync client (`public/js/cloud.js`) keeps those copies and Supabase the same. Do these steps once.

**1. Create the tables.** Supabase → **SQL Editor** → New query → paste all of [`supabase/schema.sql`](supabase/schema.sql) → **Run**. If Supabase warns about “destructive operations”, that is the file replacing its own policies; choose Run. It ends with three rows that say `true`. The file is safe to run again and never deletes data.

**2. Connect the app.** Put your two public values in `public/js/supabase-config.js`:

| Value | Where to find it |
| --- | --- |
| `url` | Project Settings → Data API → Project URL |
| `publishableKey` | Project Settings → API Keys → **Publishable key** (`sb_publishable_…`; the older `anon` key also works) |

Rebuild the APK after changing this file. On the Node server, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and `ALLENC_OWNER_EMAIL` override it. Never use an `sb_secret_…` or `service_role` key: the app refuses to start accounts with one.

**3. Decide how new people confirm their email.** With **Confirm email** on (the default), nobody gets in before opening a link, and Supabase’s built-in sender only delivers to members of your own Supabase organisation, two emails an hour. So choose one:

- Authentication → Sign In / Providers → Email → turn **Confirm email** off. Accounts open at once. Addresses are not checked.
- Keep it on and add your own SMTP under Authentication → Emails → SMTP Settings. If you host the web app, also set Authentication → URL Configuration → Site URL to its address.

**4. Create the `ALNC-2026` account.** Authentication → Users → **Add user** → Create new user: your email, a strong password, and **Auto Confirm User** ticked. Then run this in the SQL Editor with that email:

```sql
select public.claim_default_account('you@example.com');
```

Now sign in with that email, or with the code `ALNC-2026`, and the password. **Use the phone that has your latest edits first**: the first sign-in uploads the library that is on that device (or the original Sujal Chobe library on a new install), and every later device downloads it. Claiming replaces whatever that account held before. The code asks for the email once per device; put it in `defaultAccount.email` in the config to skip that.

*Moving from an older APK:* Android only installs a new version over the old one when both were signed with the same key, and the APKs in `apk/` usually are not (see *Before upgrading*). In that case open the old app first, use Admin → Settings → **Export JSON**, install 1.6, sign in, and bring the file in with Admin → Setup / Import. Uploaded pictures and files are not part of the JSON.

**5. Everyone else** taps **Create Account**. They get an empty library with their own name, email and class.

To run without accounts, leave `url` and `publishableKey` empty (or start the server with `SUPABASE_URL=`). The app then works as it did in 1.5.

### Good to know

- **Who can see what.** Row Level Security limits every row and file to its owner, and signed-out visitors get nothing. It does not hide anything from you: whoever can open the Supabase dashboard can read every account, including saved Allie API keys, which sync so that Allie works on all of a person’s devices.
- **Forgotten password.** There is no reset link in the app. Set a new one in the SQL Editor:
  `update auth.users set encrypted_password = extensions.crypt('new-password', extensions.gen_salt('bf')) where email = 'person@example.com';`
- **No shared teacher.** Everyone is the admin of their own library, so nobody receives anyone else’s requests. *Ask teacher* keeps the doubt in the person’s own Admin → Allie AI and says so. *Professional help* and *Help a friend* show who to call (the mentor’s number and Tele-MANAS 14416) instead of sending a request.
- **Conflicts.** Edits made on two devices at once are combined, down to single fields. If both changed the very same field, the one saved last stays.
- **How fast.** A save is sent within a second. Another open device shows it within 20 seconds, or at once when you pull down, reopen the app or tap the sync status.
- **Files** are copied to a private bucket and to each device, up to 50 MB each. Larger ones stay on the device they were added on.
- **Deleting an account** in Settings removes it from Supabase and from that device.

## Set up a new library

**Admin → Setup / Import** (also offered right after creating an account):

- **Quick fill**: name, phone, class, batch, mentor, daily timetable and tests in one form. The timetable can be put on the calendar for the next 7 to 60 days.
- **Import JSON**: **Download Sample JSON Template**, fill it in or give it to an AI with your details, and choose the file. It is checked first and shows what it found and what it skipped; nothing changes until **Import now**. Sections that are not in the file stay as they are. Subjects can be named instead of using their ids. Any Allenclone export also works.

## Before upgrading

- **Do not uninstall your old app to get around an Android signing error.** Android clears its private database and files on uninstall. For an in-place update you must build with the original signing certificate and keep `com.allenc.study`. Back up first.
- Every workspace signs with its own debug certificate. The 1.6 APKs in `apk/` were built with a new one, so Android will not install `apk/ALLEN-1.6-debug.apk` over any earlier copy. `apk/ALLEN-1.6-preview.apk` uses **`com.allenc.study.preview`** and installs separately for safe testing. It starts with its own fresh database; it cannot read your old app’s files.
- `apk/ALLEN-1.6-debug.apk` uses the normal **`com.allenc.study`** package. Use it for a fresh installation or a matching signing identity only. Keep one signing key for future builds. Neither package includes private signing keys.
- On the server, stop the old process, copy `data/` and `uploads/` to a safe place, and replace only the source files. The SQLite upgrade adds class types and per-student watch positions transactionally. It retains the existing library; it does not insert demo lessons into an existing database. Already-lost WebView data from an unreachable origin is not retrievable by a new install.

## Start the standalone web app

From `allenc/` with Node 22.13+:

```sh
npm start
```

Go to `http://localhost:3000/` for the app or `/admin` for the admin panel. Both `/admin` and `/admin.html` use the same panel and Back to app control. With accounts on, one sign-in opens both, and each account has its own database in `data/accounts/` and files in `uploads/accounts/`. The rest of this paragraph is about running without accounts. The standalone starter code is `ALNC-2026` and the initial owner password is `allen2026`. **Change both** in Admin → Settings before sharing. You can set `ALLENC_ADMIN_PASSWORD` before first start and supply `SESSION_SECRET` via the environment. Otherwise a server session key is generated under `data/`. Never publish these files. The optional `ALLENC_DB` variable changes the database file location.

The hosted sandbox mounts this same shipped UI with a browser-local SQLite bridge. Its optional sample library is labeled local-only; it does not simulate cloud authentication or ALLEN connectivity. Run this folder with Node 22 for the real web backend; Next.js is not required.

```sh
docker build -t allen-study .
docker run --rm -p 3000:3000 -v allen-data:/app/data -v allen-uploads:/app/uploads allen-study
```

The image creates both directories. It never copies a database, uploads or session keys into the image.

## Using the app

- Home shows the current course, new announcements, seven configurable tools and a practice goal. The calendar or **Study** opens the planner. Use the chevrons, swipe the week, or tap the month to select an arbitrary date. Schedule tabs show only published, visible classes on the selected day.
- An offline session shows just the class header and date. Adding a source or notes in Admin adds actual controls. MP4 and HLS use the player; the packaged HLS library loads only when needed. A local introductory H.264 recap and PDF are included for testing. The web player embeds valid YouTube IDs. Android opens third-party content outside the privileged SQLite WebView.
- Course subjects, chapter groups, all lectures, search, saved notes, completed classes, practice, missed questions, flashcards, quizzes and timers work against the configured content. PYQ zone lists previous-year papers and opens each one as its file; a question with the same exam and year is offered on that paper’s page as practice. The Study buddy button searches local material; it does not invoke a remote AI or teacher. Personal leave records are local drafts, not attendance approvals.
- Profile has the persisted theme switch, settings, admin access, export, and logout. The browser PWA caches the public shell; explicitly saved text notes are available offline to the current signed-in device. No authenticated API response or owner page is cached by the service worker.

## Owner controls

Open `/admin`. Every tab saves only what it shows, so one tab never resets another.

| Tab | What you can change |
| --- | --- |
| **Setup / Import** | The whole library from one form or one JSON file. See *Set up a new library*. |
| **Tests** | Date, start time, duration, mode, status (Done, Missed, Upcoming), marks, class average, ranks, percentile, subject reports, topics and sub-topics, leaderboard, syllabus, solution and answer key. Quick edit in the list, or **Edit all details**. **Add several** takes one line per test: `27 Sep 2026, 45/300, 160/219`. **PYQ papers** names the previous-year papers and **PYQ files** attaches the question paper and answer key to each (PDF upload or web address). |
| **Schedule** | Classes by day in the planner layout. **Fill from timetable** adds the blueprint day (Physics 8:00, Maths 9:45, Chemistry 11:30) to any date range. The timetable itself is editable. |
| **Lectures, Subjects, Chapters** | Videos, PDFs, pictures, faculty, order, visibility and chapter status. **Upload image** on a lecture card (also in Schedule) saves a picture in one tap. The thumbnail opens **Lecture image** to paste an address or use one of the app’s pictures. |
| **Practice** | Custom Practice starting numbers, weekly progress, leaderboard, student counter, and the How to use stories. |
| **Text & images** | Every fixed sentence and picture in the student app, plus the list of uploaded files with a button to delete unused ones. |
| **Student app** | Profile, batches, courses, Home sections, navigation, banners, FAQs, mentor, notices and the question bank. |
| **Allie AI** | Provider, API address, model (with **Load models**), key, creativity, answer length, time limit, system prompt, landing text, module solutions and the doubt inbox. |

### Ranks

Each test has a **Rank display**: *Show ranks*, *Rank is being calculated*, or *Hide ranks*. While a rank is being calculated the student sees only that message. The real rank stays in Admin and is not sent to the student app. A single rank card can also be marked as being calculated. Turn off **Results are out** to hold back the marks as well.

With **Work out marks, accuracy and percentile** on, the editor uses +4 / −1 (editable), correct ÷ all questions, and (total − rank + 1) ÷ total. These rules reproduce every number in the reference result.

### More detail

- **Student app** → Enrollment: default profile and class/course chips, subject membership, order information, optional support email and Focus URL. The signed-in name takes priority. The demonstration contact fields are not the personal contact details in the reference screenshots. Profile defaults are shared by everyone with access to this installation.
- **Student app** → Home: rename and show/hide shortcuts and NEW ribbons, set the weekly target, headline and CTA. Questions: add, edit and remove subject questions with answer options and explanations. Save with **Save student app**.
- **Subjects, Chapters, Lectures**: edit titles, artwork, display order, faculty, local schedule, duration, class type, notes and sources. Choose an extracted subject icon, upload or pick an image, or use an HTTPS image URL. The native picker copies large files on a worker. Hiding a subject also hides its chapters and sessions. Partial visibility and publication updates preserve the other fields.
- **Announcements** feeds What’s New, Notifications and Noticeboard. **Settings** manages the app name, support note and backups. With accounts on it also holds the account code, password and an optional admin PIN (off by default, kept on that device); without accounts, the access code and owner password.
- **Backups**: authenticate in Admin. View JSON displays an in-app preview. The browser download contains the course catalog, access code and configuration, not admin credentials or video files. On Android, Export JSON writes `allen-backup.json` under app-specific storage and offers a second copy through the system document picker. Android’s private export includes all SQLite tables, **including sensitive session and owner records**. Keep it private. Uploaded media bytes are not embedded; copy `uploads/` separately. Do not treat a JSON download alone as a full installation backup.

## Build the APK

JDK 17, Gradle 8.7, Android SDK platform 34 and build tools 34.0.0 are required. Set `ANDROID_HOME` first. From `allenc/android`:

```sh
gradle assembleDebug
gradle -PsideBySide=true assembleDebug
```

Copy `app/build/outputs/apk/debug/app-debug.apk` **between** these commands if you need both builds. The workflow supports an optional repository secret `ALLENC_DEBUG_KEYSTORE_BASE64` for an existing Android debug keystore. A fresh machine without a supplied key will create a different certificate. No signing material belongs in Git.

## Tests and visual verification

For the separately checked `base.zip`, required configuration APKs, signature comparison and reproducible REA checks, see [REFERENCE-CHECK.md](REFERENCE-CHECK.md). These files are not part of the owner-managed installation.

```sh
npm ci
npm test
```

`npm test` includes accounts and sync (`tests/cloud-sync.js`): phones with their own SQLite files and the real `server.js`, all against an in-memory Supabase over HTTP (`tests/mock-supabase.js`). The older suites run with accounts off. The tests run the native JS against real SQLite databases, exercise a port change with blocked localStorage, and start a real isolated `server.js` for partial PUT/PATCH checks. They do not modify your library. For the additional headless checks install Playwright and its Chromium dependencies in a development environment:

```sh
npm install --no-save playwright
npx playwright install --with-deps chromium
node tools/verify-flows.js
node tools/verify-apk.js apk/ALLEN-1.6-debug.apk
node tools/verify-cloud.js        # accounts, setup, admin and sync at 390×844 in both themes; starts its own server
PREVIEW_BASE=http://localhost:3000 node tools/verify-admin.js   # edits in Admin, checks the student app
PREVIEW_BASE=http://localhost:3000 node tools/verify-keyboard-pyq.js   # keyboard and bottom bar, PYQ papers, lecture image
```

The checks that take `PREVIEW_BASE` use the local library, so start that server without accounts: `SUPABASE_URL= npm start`. With a **fresh** server running, run `node tools/capture-screens.js` or `REFERENCE_SCALE=1 SCREEN_DIR=../screenshots/scale node tools/capture-screens.js`. A fresh library seeds classes on the day of the first run. The tests expect those classes. Set `PREVIEW_BASE` and, if applicable, `STUDENT_CODE` to test a different server. See [UI-PARITY.md](UI-PARITY.md) for asset provenance, browser measurements and device-only checks. `tools/build-lesson.js` regenerates the sample recording and handout with Playwright and ffmpeg.

The ALLEN wordmark and original icon artwork belong to their respective owners. This project is for private testing with your own educational content, not an official service. It only contacts ALLEN account endpoints when you explicitly enable the optional Admin integration. The private API contract is not guaranteed; see API-COMPATIBILITY.md.

## 1.3 · Allie AI doubts and screens from ALLEN 6.27.2

The reference is `ALLEN.zip` from the `apk-here` release (SHA-256 `1248e4d0…c708d`, matches the GitHub digest). It contains `ALLEN-6.27.2.apk` and the `config.*` splits. The older `base.zip` and `digital.allen.study_aee-signed.zip` in `main` are not used. Tools: REA (`npx rea-agents`, which has `inspect-android-package`), Apktool 3.0.3 resources (`strings.xml`), Compose `.cvr` string tables, and DEX string tables. Full JADX ran out of memory on the 3 GB build host. Copy below is taken from those tables.

- **Allie AI (centre button → Your doubts).** Filters, a subject sheet, New doubt (subject, photo, response language, anonymous) and the conversation. While Allie works it plays `in_class_allie_thinking` (Lottie). Students can answer *Did this clear it up?* with **Got it** (resolves the doubt) or **No, ask teacher**. Quick replies and the follow-up limit are included, and banned words are rejected. If no answer comes back, the app says *Couldn’t check for an answer.*, shows matching library lectures and sends the doubt to the teacher. Doubts live in the `doubts` table (SQLite, Android SQLite or hosted Postgres).
- **Admin → Allie AI.** Choose the provider. The **free AI wrapper** (Pollinations, no key) is a shared, rate-limited free tier. **Your API key** works with any OpenAI-compatible API, with presets for OpenAI, Groq, OpenRouter, Gemini and Ollama. **Offline library** makes no AI calls. You can also set the teacher name, follow-up limit, creativity, extra instructions, doubts hero title/subtitle, default language, photo/anonymous toggles, quick-reply chips and doubt guidelines, run **Test connection**, manage the teacher inbox (reply, close, delete) and moderate student ratings. The key is stored server-side only; it is masked in `/api/admin/data` and backups and never sent to students.
- **Full Student App & Catalog control in Admin.** **Student app** now has four panes (**Enrollment**, **Home & Nav**, **Profile & Support**, **Questions**) to customize and reorder courses, Home sections/headings, Quick Actions, bottom navigation labels/center button target & badge, Profile menu rows and system links, Help & Support FAQs, Focus/Break timer presets, Refer/Leave copy, and the Question Bank (search, filter, duplicate, bulk JSON import/export). **Subjects**, **Chapters** (including descriptions), and **Lectures** support 1-click reordering, duplication, bulk publish/unpublish/schedule shifts, direct browser upload of MP4/WEBM/MP3/PDF files, and per-lecture completion metrics. **Settings** includes JSON backup **Import / Restore** (`replace` or `merge`, compatible with both web and Android SQLite exports) and safe **Maintenance & reset** actions.
- **Also added:** the Pop Quiz result sheet (its two tones are made on the device), the *Connection lost! / Connected Again* banner, Rate the app, Delete Account, and player Speed/Quality sheets with long-press 2x.
- **Assets that were missing:** the real Plus Jakarta Sans fonts (`shell.css` and the service-worker precache referenced them), app icons from `ic_allen_logo_round`, and the sample lesson (rebuilt with `tools/build-lesson.js`).
- **Hosted preview:** since 1.5.1 the sandbox runs `server.js` itself behind a pass-through (see *Start the standalone web app*). The earlier Postgres store was never part of this repository.
- The `apk/` builds are replaced with each release. Rebuild with `gradle assembleDebug` (or the GitHub workflow) after any change.

## 1.4 · Screens rebuilt against the blueprint captures

- Sizes in `public/css/screens.css` are measured from the 720 px reference captures (16 px = 1rem). To compare, capture at 360×798 with scale 2; that is the same 720×1596 frame.
- `public/assets/art/` holds the mascot from the APK and illustrations cut from the reference captures by `tools/extract-blueprint-art.py` (coordinates in `tools/blueprint-crops.txt`). `tools/build-recaps.js` makes the two sample videos, and `tools/build-art.js` renders the artwork.
- Nothing on screen is invented. Watch times, chapter ticks, mistakes and mock scores come from the student or from Admin. Missing answer keys and notice files say so.
- **Admin:** Chapters → Edit sets *Ongoing* or *Completed*. Tests sets tests, answer keys and PYQ papers. Student app → Mentor & Notices sets notices and the mentor. Allie AI also lists counsellor requests and anonymous notes.
- *Log out of all devices* ends every session opened with that student name (web server; the phone app has one session).
- **Fixed on Android:** the saved Allie provider, key, limits and ratings were written to SQLite but never read back.
- Flow checks need a fresh server and Google Chrome (for H.264): `CHANNEL=chrome PREVIEW_BASE=http://localhost:3000 node tools/verify-blueprint.js`.

## 1.5.1 · Keyboard, PYQ papers as files, lecture images

- **Keyboard.** The floating bar hides while the soft keyboard is open, so it no longer sits on top of the Allie doubt box. `watchKeyboard()` in `public/js/shell.js` sets `data-keyboard` on `<html>`: at once when a text field takes focus on a touch device, and from then on by the height of the viewport. Closing the keyboard with Back therefore brings the bar back although the field still has focus. With a hardware keyboard nothing shrinks, and the bar returns after a second.
- **PYQ zone opens papers as files.** A previous-year paper is a document, so it is kept as one: the PDF published by the exam body, with the answer key beside it. That is the whole paper with every figure and formula as it was set, it cannot pick up a typing mistake, and it takes one upload or one address to add. A typed question bank is better for marked practice, but only as far as someone has typed it, and a few typed questions must not stand in for a paper. So the PDF is the paper, and typed questions with the same exam and year are offered below it as a counted practice set.
  - Admin → Tests → **PYQ papers** names the papers and **PYQ files** attaches files to them. Each file has a paper, a label, a type (question paper, answer key or solutions, official web page) and a PDF upload or a web address. Uploaded PDFs are served from `uploads/` and need no connection; web addresses do. On Android a file opens outside the app, the same way a notice attachment does.
  - A new library starts with the official JEE Advanced papers on `jeeadv.ac.in` for 2022, 2023, 2025 and 2026 (Paper 1 and 2, English and Hindi) and NTA’s JEE Main 2025 question-paper page. NTA publishes JEE Main papers shift by shift, so 2023 and 2024 start empty and say “Not added yet”. Add the shifts you want as PDFs.
  - The sample questions no longer carry exam labels. They are not from any exam paper.
- **Lecture images.** In Admin → Lectures the thumbnail of each row opens *Lecture image*: upload a picture (or pick one from the phone), paste an address, choose one of the app’s pictures, or clear it to show the subject icon. Only the picture is saved. Admin → Schedule has the same **Image** button on each class, and timetable rows take an uploaded picture.
- **Sample recordings are H.264 again.** The three bundled MP4s had been stored as MPEG-4 Part 2 at 2 fps. Desktop Chrome and Chromium refuse that format (`DEMUXER_ERROR_NO_SUPPORTED_STREAMS`), and the Android WebView is the same engine. They are rebuilt with `tools/build-lesson.js` and `tools/build-recaps.js` as H.264 at 12 fps (42 s, 60 s and 60 s, the lengths the lesson text and the flow checks expect). The slides are the same, and the PDF handout and poster were left as they were. `npm test` fails if a bundled recording is not H.264.
- **APK.** `versionName` 1.5.1, `versionCode` 7.
- **Checks.** `npm test` covers the three changes on the Android code path. `tools/verify-keyboard-pyq.js` repeats them in Chromium at 390×844 in both themes against a fresh server. It stands in for the keyboard by shortening the viewport, which is how Android’s `adjustResize` reaches the WebView; the keyboard of a real phone remains a device-only check.

## 1.6 · Accounts, Supabase sync, setup and card pictures

- **One rule module.** `public/js/account-core.js` holds everything both backends and the tests must agree on: what a clean account contains, how a library becomes one JSON document and back, how two devices’ edits are combined (`merge3`), and how an imported file is checked. It has no storage or network code.
- **Clean accounts.** `catalog.read()` fills missing fields from the default library. That is right for `ALNC-2026` and would leak it into other accounts, so a clean library is marked `blank` and falls back to `blankDefaults`. The mark comes from the account, never from an imported file (`catalog.adopt()`). Cleared fields now stay empty in every library.
- **Sync client.** `public/js/cloud.js` talks to Auth, PostgREST and Storage with `fetch`, always as the signed-in user, and reaches the local copy through `/api/cloud/*`, which `server.js` and `native.js` both answer.
  - *Library:* one `workspaces` row with a `revision`. A save only succeeds on the revision it was based on; otherwise the newer copy is fetched and combined. A copy is only applied if nothing was saved locally in the meantime.
  - *Progress and doubts:* one row each, newest wins, deletions are kept as tombstones. Practice answers from several devices are joined.
  - *Files:* `/uploads/` files keep their address on every device and are stored privately under `<account id>/` in the `allenc-media` bucket.
  - *Switching accounts* waits until every running sync has stopped, so one person’s data can never finish under another person’s name.
- **Node server.** `lib/accounts.js` lets Supabase confirm the sign-in, then gives the browser a signed token for that account’s own store (`createStore()` in `lib/store.js`). The old shared owner password and access code do nothing while accounts are on. `/uploads/` only serves a file to its owner.
- **Android.** The content tables hold the signed-in library. Signing in or out swaps libraries in one SQLite transaction; other copies wait in `meta`. The session is kept in SQLite, so a cold launch stays signed in. New bridge calls: `writeUpload`, `saveDocument`, `hashSecret`. JSON exports leave out sign-in tokens and other accounts.
- **Lecture cards** in Admin → Lectures and Schedule have **Upload image**, **Change image** and **Remove**. In the APK the button opens the phone’s picker.
- **APK.** `versionName` 1.6.0, `versionCode` 8.

## 1.7 · Your Edits Stay Yours

Supabase is the primary account, private storage, and per-user Admin login. ALLEN is an optional read-only import source inside **Admin → ALLEN Sync**. Connecting ALLEN never replaces Supabase.

### Editable Overrides

Edit marks, ranks, title, subjects, status, or leaderboard in Admin and save. The test becomes protected from future API imports in your Supabase workspace, but **you can edit it again as many times as you want**. This is a sync override flag, not a database read-only lock. Protection survives reloads, device changes, and stale API writes. If two manual edits conflict, the newer timestamp wins atomically for that test. Resetting to the saved ALLEN snapshot is an explicit confirmed action.

### Rank and Percentile

Official rank cards returned by the API are imported without guessing. After a marks edit, automatic ranking requires a complete score distribution for the same test and cohort, including the original score when the distribution includes you. The app replaces that score rather than counting you twice.

- Position = 1 + number of other participants with strictly higher marks.
- Tied marks produce a range of possible positions. Official tie-break criteria can differ.
- Percentile = 100 × candidates with marks at or below your edited marks ÷ cohort size.
- This is a cohort what-if result, **not an official reissued ALLEN/NTA result**. It does not perform cross-shift NTA normalization.
- Partial/top-N leaderboards and marks alone are insufficient. In that case the rank is unavailable, not fabricated. You can still save the marks or choose manual ranks.

Admin's **Ranking source & options** explains provenance and lets you import an explicitly complete score histogram if the API does not supply one. It must have `testId`, `total`, `complete`, `includesSelf`, `originalScore`, and `buckets` containing numeric `score`/`count` values. The local preview sample uses an explicitly imported sample cohort, not live ALLEN data.

### Integration Safety and Coverage

Phone + OTP, Form ID + password, and a verified manual-token fallback are available only in Admin. Credentials remain device-local, per Supabase account, and outside cloud payloads and backups (including Android's `client.` KV prefix). Passwords/OTPs are never persisted. Each import records endpoint HTTP status, rows received, and rows parsed. API-provided next-page URLs are followed within limits; undocumented endpoint names are not invented. Chapters import only when the subject matches. Edited lecture writes are protected at the backend as well as in the editor.

**Live API limitation:** authentication and the entire private ALLEN API cannot be certified without a valid consenting account and real payloads. The unauthenticated tests endpoint returned HTTP 403 from CloudFront in this environment. See [API-COMPATIBILITY.md](API-COMPATIBILITY.md) and [VERIFICATION.md](VERIFICATION.md).

## 1.7.13 · Older results, syllabus PDFs, AI routes & screen extras

- **Fallback routes.** In **Admin → Allie AI**, add more keys (one per line) and up to five fallback routes. When a key is limited, rejected or the provider is down, Allie moves to the next one in the same answer. *Test connection* shows which route answered; *Check every route* asks each key one short question, which counts against its quota.
- **Limits are per organisation.** Several keys from one Groq organisation share its limit. Extra keys help only when they come from different organisations.
- **AI keys stay on each device.** They are no longer synced or backed up, so enter them once on every device that should use them. A key that an earlier version uploaded is removed from Supabase at the next sync. Because it was stored there, consider replacing it.
- **View Syllabus** opens the PDF from ALLEN while connected, and the saved text otherwise. If it asks you to sign in to ALLEN again, the saved connection has no session: reconnect once in **Admin → ALLEN sync**.
- **Older tests.** One sync looks up at most 30 reports, so a long history fills in over a few syncs.

## 1.7.11 · Allie tools and class times

- **Tools.** With an OpenAI-compatible provider, Allie can check calculations and read the library, tests and schedule of the signed-in student. Turn this on or off, and set the reasoning effort, in **Admin → Allie AI**. What a tool returns is sent to the AI provider you chose, as part of the question.
- **Class times.** The web server reads class times out in Indian time. Set `ALLENC_TIME_ZONE` (for example `Asia/Dubai`) if your classes follow another zone. The Android app uses the phone's own zone.
- **Retired models.** Providers switch models off. If Allie reports an unknown model, choose a preset again and save.
- **Checks that need a server.** `node tools/with-server.js verify-blueprint.js` starts a fresh one with a throwaway database and removes it afterwards.
