# ALLEN 1.5 · private study library

`public/` is the single student UI and owner panel. `server.js` serves it as a PWA with a Node 22 SQLite backend. The Android Gradle project packages those same files and `lib/schema.sql`, and runs completely independently using a private WebView, loopback server and on-device SQLite. These installations do **not** synchronize with one another. There are no external dependencies at runtime for the standalone Node server.

## Before upgrading

- **Do not uninstall your old app to get around an Android signing error.** Android clears its private database and files on uninstall. For an in-place update you must build with the original signing certificate and keep `com.allenc.study`. Back up first.
- Every workspace signs with its own debug certificate. The 1.5.1 APKs in `apk/` were built with a new one, so Android will not install `apk/ALLEN-1.5-debug.apk` over any earlier copy. `apk/ALLEN-1.5-preview.apk` uses **`com.allenc.study.preview`** and installs separately for safe testing. It starts with its own fresh database; it cannot read your old app’s files.
- `apk/ALLEN-1.5-debug.apk` uses the normal **`com.allenc.study`** package. Use it for a fresh installation or a matching signing identity only. Keep one signing key for future builds. Neither package includes private signing keys.
- On the server, stop the old process, copy `data/` and `uploads/` to a safe place, and replace only the source files. The SQLite upgrade adds class types and per-student watch positions transactionally. It retains the existing library; it does not insert demo lessons into an existing database. Already-lost WebView data from an unreachable origin is not retrievable by a new install.

## Start the standalone web app

From `allenc/` with Node 22.13+:

```sh
npm start
```

Go to `http://localhost:3000/` for the app or `/admin` for owner sign-in. Both `/admin` and `/admin.html` use the same panel and Back to app control. The standalone starter code is `ALNC-2026` and the initial owner password is `allen2026`. **Change both** in Admin → Settings before sharing. You can set `ALLENC_ADMIN_PASSWORD` before first start and supply `SESSION_SECRET` via the environment. Otherwise a server session key is generated under `data/`. Never publish these files. The optional `ALLENC_DB` variable changes the database file location.

The hosted sandbox previews this same `server.js`: a small Next.js pass-through outside `allenc/` starts it and forwards every request. There is no second student UI, API or database. As before, the hosted demo initially has open student access so it opens on Home: the pass-through switches the access code off once, on a brand-new library. Owner routes still require login, and Admin → Settings turns the code back on. Neither Next.js nor a remote database is needed for the PWA in this folder or the APK.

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
| **Tests** | Date, start time, duration, mode, status (Done, Missed, Upcoming), marks, class average, ranks, percentile, subject reports, topics and sub-topics, leaderboard, syllabus, solution and answer key. Quick edit in the list, or **Edit all details**. **Add several** takes one line per test: `27 Sep 2026, 45/300, 160/219`. **PYQ papers** names the previous-year papers and **PYQ files** attaches the question paper and answer key to each (PDF upload or web address). |
| **Schedule** | Classes by day in the planner layout. **Fill from timetable** adds the blueprint day (Physics 8:00, Maths 9:45, Chemistry 11:30) to any date range. The timetable itself is editable. |
| **Lectures, Subjects, Chapters** | Videos, PDFs, pictures, faculty, order, visibility and chapter status. The thumbnail of a lecture opens **Lecture image**, which changes only its picture. |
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
- **Announcements** feeds What’s New, Notifications and Noticeboard. **Settings** manages the app name, support note, access code, owner password and backups.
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

The tests run the native JS against real SQLite databases, exercise a port change with blocked localStorage, and start a real isolated `server.js` for partial PUT/PATCH checks. They do not modify your library. For the additional headless checks install Playwright and its Chromium dependencies in a development environment:

```sh
npm install --no-save playwright
npx playwright install --with-deps chromium
node tools/verify-flows.js
node tools/verify-apk.js apk/ALLEN-1.5-debug.apk
PREVIEW_BASE=http://localhost:3000 node tools/verify-admin.js   # edits in Admin, checks the student app
PREVIEW_BASE=http://localhost:3000 node tools/verify-keyboard-pyq.js   # keyboard and bottom bar, PYQ papers, lecture image
```

With a **fresh** server running, run `node tools/capture-screens.js` or `REFERENCE_SCALE=1 SCREEN_DIR=../screenshots/scale node tools/capture-screens.js`. A fresh library seeds classes on the day of the first run. The tests expect those classes. Set `PREVIEW_BASE` and, if applicable, `STUDENT_CODE` to test a different server. See [UI-PARITY.md](UI-PARITY.md) for asset provenance, browser measurements and device-only checks. `tools/build-lesson.js` regenerates the sample recording and handout with Playwright and ffmpeg.

The ALLEN wordmark and original icon artwork belong to their respective owners. This project is for private testing with your own educational content, not an official service. It never contacts an ALLEN account backend.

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
