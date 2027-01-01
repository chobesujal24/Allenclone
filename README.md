# Allenclone (`ALLEN` 1.7 · Private Study App & Android APK with Supabase accounts & optional ALLEN Sync)

> **For AI coding agents:** Read this file completely before editing any code. Do **not** assume earlier blueprint prompts or refactors are unfinished—everything listed under **Completed Work** is already implemented and working in `allenc/`. Only modify what the current user prompt specifically asks for.

---

## 1. Architecture & Single-Codebase Rule

This repository uses a **single-codebase Web/PWA + zero-dependency Android WebView shell** architecture:

* **Web / PWA (`allenc/server.js` + `allenc/public/`):** Standalone Node 22+ server with built-in SQLite (`node:sqlite`, zero runtime npm dependencies) serving both the student app (`/`) and the Admin Panel (`/admin` and `/admin.html`).
* **Android APK (`allenc/android/`):** Pure Java Android `WebView` + local loopback server (`LocalServer.java`) + on-device SQLite (`Db.java`) + native file/permission bridge (`Bridge.java`, `MainActivity.java`).
  * `allenc/android/app/build.gradle` automatically copies `allenc/public/` → `assets/www` and `allenc/lib/schema.sql` → `assets/schema.sql` via the `syncWebApp` task.
  * Package ID: `com.allenc.study` (or `com.allenc.study.preview` with `-PsideBySide=true`), `versionName "1.7.13"`, `versionCode 22`, `compileSdk 34`, `minSdk 23`, `targetSdk 34`.
  * **Zero third-party Gradle dependencies** — compiles fast on GitHub Actions via `.github/workflows/build-apk.yml` into `ALLEN-1.7-debug.apk` and `ALLEN-1.7-preview.apk`.
* **Accounts and cloud sync (Supabase):** everyone signs in and owns one private library. SQLite stays the instant, offline copy on each device; `public/js/cloud.js` syncs it with Supabase using plain `fetch` (Auth, PostgREST, Storage) and the publishable key only. `supabase/schema.sql` holds the tables, Row Level Security and the private bucket. With an empty `public/js/supabase-config.js` (or `SUPABASE_URL=`) the app runs on its local library, exactly as in 1.5. Setup steps: `allenc/README.md` → *Supabase Setup Guide*.
* **Sandbox preview (not deployed, never committed):** A Next.js host in `src/` starts `allenc/server.js` from `src/instrumentation.ts` and passes every route except `/api/health` to it through a fallback rewrite, so the preview is the real Node app (runtime data in the OS temp folder). Production remains `allenc/server.js` and the Java Android shell.

---

## 2. Ground-Truth Repository Map

```text
Allenclone/
├── README.md                          # This file (AI & developer ground truth)
├── .github/workflows/build-apk.yml    # Builds ALLEN-1.7-debug.apk & ALLEN-1.7-preview.apk
└── allenc/
    ├── server.js                      # Node 22 HTTP + API server
    ├── package.json                   # npm start / npm test
    ├── Dockerfile                     # Creates data/ and uploads/ at runtime
    ├── README.md                      # Setup guide + detailed v1.2–v1.6 technical & admin docs
    ├── supabase/schema.sql            # Tables, RLS, storage bucket, claim_default_account()
    ├── UI-PARITY.md                   # Headless browser measurements & visual checks
    ├── REFERENCE-CHECK.md             # Reference APK inspection notes
    ├── lib/                           # schema.sql, db.js, store.js, accounts.js (one store per account), auth.js, seed.js
    ├── android/                       # Gradle project (MainActivity, Bridge, Db, LocalServer + mipmap icons)
    ├── public/
    │   ├── index.html                 # Student app shell
    │   ├── admin.html                 # Owner admin panel
    │   ├── manifest.webmanifest / sw.js
    │   ├── css/                       # shell.css, app.css, allie.css, screens.css, practice.css, motion.css, account.css, admin.css
    │   ├── js/                        # Both: catalog, seed-data, allie-core, account-core (rules), supabase-config, native, cloud (sync)
    │   │                              # Student: app, motion, study, allie, screens, practice, stories, account (sign in), allen-sync (optional), shell, hls, vendor/lottie.min.js
    │   │                              # Admin: workspace, admin-kit, admin-tests, admin-schedule, admin-screens, admin-setup, admin-allen-sync, admin, admin-allie
    │   └── assets/
    │       ├── art/                   # 34 real 3×-upscaled ALLEN crops + APK Allie PNGs (DO NOT REPLACE)
    │       ├── fonts/                 # 4 Plus Jakarta Sans TTF weights (regular, medium, semibold, bold)
    │       ├── img/                   # Brand SVGs + 5 PNG app icons (allen-round, icon-192/512, maskable, apple-touch)
    │       ├── lottie/                # 3 extracted Lottie JSONs (Allie thinking, new chat, upload loader)
    │       ├── extra/                 # 107 extracted UI vector SVGs
    │       ├── subjects/              # 33 filled + outline subject SVGs
    │       ├── ui/                    # 23 core nav/UI SVGs
    │       └── lessons/               # 5 sample lesson files (units.mp4/pdf/png, functions.mp4, backbonding.mp4)
    ├── tests/                         # native-backend.js, native-ui.js, native-admin.js, partial-put.js, owner-tools.js, cloud-sync.js (with phone.js, mock-supabase.js)
    └── tools/                         # verify-cloud.js, verify-flows.js, verify-apk.js, verify-admin.js, verify-blueprint.js, verify-keyboard-pyq.js, verify-result-flow.js, verify-v176-ui.js, with-server.js (starts a server for a check), capture-screens.js
```

---

## 3. Completed Work & Prompts Already Done (Do NOT Redo)

### Core Engineering & Bug Fixes (v1.2 — DONE)
* Removed legacy Android `DarkActionBar` (`themes.xml` uses `NoActionBar` + edge-to-edge styling); zero fake OS status bars in HTML.
* Fixed Android cold-launch origin-reset data loss (student session, watch progress, theme, and Allie settings persist in SQLite across port changes and Activity recreation).
* Moved Android file picker copy (`copyPickedFile()`) off the main UI thread to prevent ANRs on large videos.
* Fixed `server.js` partial `PUT` toggles (`{ visible }`, `{ published }`), Android `/api/admin/data` handling, `/admin` & `/admin.html` Back-to-app routing, and `Dockerfile` build without gitignored `data/`.

### Allie AI & APK Extraction (v1.3 — DONE)
* Full Allie AI doubt solver backed by SQLite `doubts` table, Lottie thinking animation, configurable providers (OpenAI-compatible API key, free wrapper, offline library fallback), teacher inbox, quick replies, and ratings.
* Extracted real `Plus Jakarta Sans` fonts, icons, Lottie files, and brand assets from the reference APK.

### Blueprint Prompt Pack 1 — `allenclone_1to1_blueprint` (v1.4 — ALL 8 CATEGORIES DONE)
* **`00_global_shell_and_animations`:** Dark-first palette + Light Mode (`App Theme` toggle), floating split-pill bottom nav, skeleton shimmers, push/pop transitions.
* **`01_home_tab`:** Expandable `WHAT'S NEW` Allie hero drawer, course/batch chips + `Change course`, exact 7 Quick Actions squircle tiles, teal Custom Practice hero, Schedule carousel, Your Tests tabs, How to Use carousel, Referral & Learning Tablet promo banners.
* **`02_study_planner_and_class_detail`:** 7-day horizontal Study Planner week strip + time-slotted cards; Class Detail with conditional player (clean dark body when offline / no recording).
* **`03_study_tab_and_chapters`:** Study tab (Search, Ongoing Topics, 3 subject gradient tiles, Continue learning, Practice More, Revise Now) + Chemistry/Maths/Physics chapter lists with completion badges.
* **`04_allie_ai_doubt_solver`:** Allie landing, Module solutions banner, Detailed toggle, keyboard-focused state, full chat screen, TTS, feedback, `My Doubts`.
* **`05_tests_and_result_analytics`:** Tests tab (`Test Performance Report`, `Mock Test zone`, `Improvement Book`, `PYQ Solutions`), full `Your tests` list with Status/Mode filters, Missed Test (`Answer key`), and full `Test Result` analytics (`Overview`, `Subjects`, `Chapters`, swipeable rank cards, `Where can you improve?`, `Leaderboard`).
* **`06_break_wellbeing_and_mentorship`:** Personal Mentor card with call action, Mental health survey, Professional help, Help a friend, past activities.
* **`07_profile_personal_noticeboard_settings`:** Profile card + App Theme switch + full menu rows, editable Personal Details + Batch cards, Noticeboard with `IMPORTANT` pills + PDF chips, Settings with app permission toggles + account actions.

### Blueprint Prompt Pack 2 — `allenclone_v15_animations_and_missed_screens` (v1.5 — ALL 5 CATEGORIES DONE)
* **`01_allie_mascot_and_pill_animations`:** 18s 4-stage Allie idle morph loop (diamond → headphones → waveform → halo) + auto-folding `My Doubts` pill (`motion.js`, `motion.css`).
* **`02_navbar_and_tab_icon_animations`:** Active tab spring pop, center Allie diamond glow/lift, Break icon 3D `rotateY` flip.
* **`03_custom_practice_progress_screen`:** Complete Custom Practice (`Your progress`) screen at `#/practice` (`practice.js`, `practice.css`) with Total Practiced hero, Subject-wise Accuracy, 6-week timeline, Leaderboard (`My Centre`, `My Batch`, `+ Create NEW`), and live counter CTA.
* **`04_how_to_use_story_viewer_modal`:** Full-screen interactive Story Viewer (`stories.js`, 8 stories, 5s segmented bars, hold-to-pause, tap navigation) + Android Back button support in `MainActivity.java`.
* **`05_screen_transitions_skeletons_and_class_details`:** 260ms horizontal push/pop slides, 115° diagonal shimmer, real seeded faculty/times (`Neeraj Kumar`, `Shitesh Srivastava`, `Daya Shankar Chaudhary`), modular Admin editors (`admin-kit.js`, `admin-tests.js`, `admin-schedule.js`, `admin-screens.js`), native upload manager in `Bridge.java`, and **3×-upscaled real ALLEN crops** in `allenc/public/assets/art/`.

---

### Blueprint Prompt Pack 3 — `allie_animations_1to1_blueprint` (DONE)
> **The frames win over the text.** Some of that pack's descriptions are wrong: phase 4 is **Allie skipping rope**, not a "winged halo" (the "wings" are her arms and the "halo ring" is the rope), and the banner resets with a plain fade, not "loading dots". Do not "correct" these back to the text.

* **`WHAT'S NEW` drawer** (`screens.js`, `screens.css`): 17 s three-scene loop, positioned and timed from the frames (1rem = 16 px of the 720 px capture). Opens from a thin blue line using transforms (`slideDrawer()`); the scenes join the clock once the slide is over, and nothing animates while it is closed. ⚡ pill with moving speed lines.
* **Allie mascot** (`motion.js`, `motion.css`): 23.5 s loop: vortex and sleepy bloom → diamond → headphones → voice ribbons → skipping rope → vortex. CSS runs the timeline; `app.playMascot()` draws the ribbons and the rope on the same clock. It resumes via `--at` after a re-render; reduced motion holds the smiling diamond.
* **Skipping rope:** one jump per 0.9 s turn, landing as the rope passes overhead. It drops in front of her and comes up behind (`.al-rope.front` / `.al-rope.back`).
* **Entry choreography:** `Detailed` at 0.4 s, navbar glow and Allie's tab art with the tap (the earlier 0.5 s hold read as lag and was removed, see Pack 4), `My Doubts` pill open 1.8–4.8 s, reopening on input focus.
* **Navbar:** extracted APK Lotties in `assets/lottie/` (the stray badge layer was removed from `study_selected_dark.json`).
* **Flow:** forward navigation plays push, Detailed/Guided/Short answer styles (stored as `doubt.mode`), animated thinking state with a dimmed input, new messages stay visible above the input, a failed send gives the text back, ⋮ popover, My Doubts refreshes on each visit.
* **Android:** `Bridge.setTopColor()` tints the strip behind the status bar on the Allie tab.

### v1.5.1 — Keyboard, PYQ papers as files, lecture images (DONE)
* **Keyboard:** the floating bottom bar hides while the soft keyboard is open (`watchKeyboard()` in `shell.js`, `html[data-keyboard]` in `shell.css`). Android resizes the WebView for the keyboard (`adjustResize`), which used to lift the bar over the Allie doubt box. It hides on focus, and after that the viewport height decides: closing the keyboard with Back shows the bar again while the field keeps focus. No Java change was needed.
* **PYQ zone opens papers as files** (`pyqHome()` and `pyqPaper()` in `screens.js`, at `#/pyq` and `#/pyq-paper/<n>`): each paper has its own page with its PDFs, answer keys and official page. `pyqFiles` in the settings document (`catalog.js`) holds them, and Admin → Tests → **PYQ files** edits them (PDF upload, phone picker or web address). The defaults are the official JEE Advanced papers on `jeeadv.ac.in` (2022, 2023, 2025 and 2026; Paper 1 and 2; English and Hindi) and NTA's JEE Main 2025 question-paper page. Typed questions with the same exam and year are offered on the paper's page as a counted practice set.
* **Sample questions carry no exam label.** The seven sample questions are not from any exam paper. Six used to be labelled `JEE Mains 2025` and so on, which showed them in PYQ zone as previous-year questions. The labels are gone, and `catalog.read()` drops them from saved copies of those samples.
* **Lecture images:** the thumbnail in Admin → Lectures, and **Image** on each class in Admin → Schedule, opens a *Lecture image* sheet that saves only `{ thumbnail }`. Inside the Android app the lecture image and notes use the phone's own picker, like subject artwork. Timetable rows take an uploaded picture.
* **Sample recordings are H.264 again:** `assets/lessons/units.mp4`, `functions.mp4` and `backbonding.mp4` had been stored as MPEG-4 Part 2, which Chrome and Chromium cannot decode. They were rebuilt with `tools/build-lesson.js` and `tools/build-recaps.js` (H.264, 12 fps). Do not replace them with another codec; `npm test` checks this.
* **Checks:** `tests/native-ui.js` and `tests/native-admin.js` cover all of the above. `tools/verify-keyboard-pyq.js` repeats it in a real browser at 390×844 in both themes.

### v1.6.0 — Accounts, Supabase sync, fast setup (DONE)
* **Accounts:** Sign In / Create Account (`account.js`). `ALNC-2026` plus its password opens the full Sujal Chobe library; a new account starts empty. Everyone is the admin of their own library; the shared owner password is unused while accounts are on. Optional per-device admin PIN.
* **Sync:** `cloud.js` + `/api/cloud/*` in both `server.js` and `native.js`. Revision-checked saves, three-way merge, tombstones, private files, offline status. Details in `allenc/README.md` → *1.6*.
* **Setup / Import:** `admin-setup.js` (Quick fill, Import JSON, sample template).
* **Lecture cards:** Upload image / Change image / Remove on every card in Admin → Lectures and Schedule.
* **Bundled recordings:** The currently imported lesson binaries pass the existing codec assertions. Earlier snapshots carried a codec warning; do not regenerate the protected lesson files. The verified files were left byte-identical.

### Blueprint Prompt Pack 4 — `whats_new_smooth_scroll_blueprint` (DONE, still 1.6.0)
* **Home header** (`shell.js`, `screens.css`, `shell.css`): `.home-head` is pinned at `top:0`. `WHAT'S NEW` sits in `.news-wrap > .news-row`, a grid row that closes (`1fr → 0fr`, 340 ms) while the pill shrinks to `.48` and fades. `shell.js` follows the scroll direction (passive listener, one pass per frame): 14 px down folds it (`.home-head.compact`), 12 px up opens it again anywhere on the page, `scrollY ≤ 6` is always open, 1 px wobbles and the end of the page are ignored. It rests while the drawer is open or a pull is in hand. Folded, the row keeps 2rem of air above it: that is the 5.5rem (88 px at 720) travel in the pack's `TIMELINE.json`, not the full 7.5rem of the prompt text.
* **Keep `overflow-anchor:none` on Home.** The header changes height while the page is scrolled. With scroll anchoring the browser moves the scroll position to compensate, which reads as a scroll the other way and makes the header flap.
* **Drawer mid-page** (`screens.js`, `screens.css`): `.wn` is `position:sticky; top:0` and `.home-head` sits under it (`top:37.2rem`) while it is open, so `slideDrawer()` pushes the course row and the page down from wherever they are and `scrollY` never changes. A viewport under 620 px tall cannot dock it and goes back to the top as before.
* **Pull to refresh** (`account.js`, `account.css`): a 42 px `#1D74E8` disc with a white arrow over `WHAT'S NEW`; only the disc moves. `touchmove` is not passive and cancels nothing but a downward pull that began at `scrollY 0`. `overscroll-behavior:none` on `html, body`; `MainActivity` sets `OVER_SCROLL_NEVER` and turns both native scrollbars off.
* **Haptics:** `app.haptic(kind)` calls `AllenNative.haptic` (`Bridge.java`: `GESTURE_THRESHOLD_ACTIVATE` or `CLOCK_TICK` for `threshold` and `tick`, `CONFIRM` or `VIRTUAL_KEY` for `confirm`), or `navigator.vibrate(10)` in a phone browser. Used by the pull, its release and a tab change.
* **Allie's tab:** her nav art is fetched ahead and plays with the tap. Her page no longer fades and lifts as a whole on a tab switch: the sky holds still and only the content rises, which removes the line that flashed across the top.
* **Check it:** `node tools/verify-whats-new.js` (Chromium, 390×844, dark and light, every motion sampled frame by frame). A desktop browser cannot show the Android stretch or the vibration motor: those need a phone.

---

### v1.7.0 — Editable Overrides and Evidence-Based Ranking
* **Flow:** Supabase remains the primary account and private library. ALLEN is optional in **Admin → ALLEN Sync**. Sign In stays concise; Create Account explains the two steps. Student screens contain no connection badges or sync toasts.
* **Protected, not read-only:** Saving a test sets `localEdited`, `editedAt`, and `editRevision`. You can edit it repeatedly. `catalog.mergeImported()` enforces API-write protection in Node and native SQLite, and `account-core.merge3()` prevents a stale cross-device Supabase payload from clearing the override. Later manual edits still win. An intentional confirmed reset is separate.
* **Ranks:** `result-core.js` computes a what-if cohort position from a complete score histogram, replacing the original student's score exactly once. Ties produce a position range; percentile counts candidates at or below the edited score. Partial cohorts, missing original scores, and mismatched test IDs cannot generate an accurate-looking result. Official API ranks are imported separately; manual rank overrides remain available. Subject ranks are cleared when edited subject marks lack a matching distribution.
* **API coverage:** `allen-adapter.js` maps explicit fields rather than guessing values from unrelated strings. `allen-sync.js` deduplicates records, follows API-provided pagination URLs, imports correctly matched chapters, and records received/parsed counts and HTTP status per endpoint. The inspector redacts credentials. Live authentication and full private API coverage remain **unverified**; see `allenc/API-COMPATIBILITY.md`.
* **Credentials:** Tokens are device-local under per-account `allen.auth.<uid>.*` keys. Android backups exclude both that prefix and `client.allen.auth.*` (the actual native KV prefix). Node and Android allow only HTTPS api.allen-live.in/allen.in on port 443, reject userinfo, and disable redirects. Responses/timeouts are bounded.
* **Brand:** Use `assets/img/allen-round.png` for the original A app icon and `assets/ui/allen-wordmark.svg` for the genuine wordmark. Do **not** use `assets/img/logo.svg`: it is an old generic purple icon, not the ALLEN wordmark. All existing binary assets stay unchanged.
* **Live sandbox:** `src/preview.ts` hosts the shipped UI through the same `native.js` SQL interface using SQLite WASM. Its opt-in demo persists locally and explicitly does not simulate Supabase or ALLEN. The default sign-in uses the configured Supabase service. This sandbox host is not included in the APK or Node app.
* **Version:** Android and `allenc/package.json` 1.7.0, Android versionCode 9; existing 120 Hz display-mode request retained. Android compilation still requires an external SDK/JDK.
* **Verification:** `npm test` includes result math, mocked HTTP contracts, native repeated-edit UI tests, and a real two-device mocked-Supabase conflict scenario. `tools/verify-result-flow.js` tests the full browser flow. Commands and limitations are recorded in `allenc/VERIFICATION.md`.

---

### v1.7.6 — ALLEN APK parity, instant Allie, private session backup (versionCode 15, DONE)
* **Source of truth:** `Allenclone-v1.7.6-ready-to-build.zip` was extracted over the repo and audited. Its only difference from `main` was an older `allenc/package-lock.json` (version 1.7.0), which was not kept. Every `.zip` archive is out of git (history keeps them).
* **SDUI schedule (`allen-adapter.js`):** walker depth 24; `page_layout`, `layout_params`, `tracking_params`, `seo_data` and tab icons are skipped, and collapsed in the inspector; `SCHEDULE_CARD_CAROUSEL(_V2)` and `SCHEDULE_CALENDAR` always descend into `cards`/`list`; the day of a `ScheduleDayContent` (on itself or its `section`) becomes `_parentDate`; card types match with or without underscores (`OFFLINE_BATCH`, `OfflineBatchScheduleCardData`, `LiveClassCard`, `ScheduledData`); an empty `date` never hides `startTime`; Mathematics/Phy/Chem/Bio map to Maths/Physics/Chemistry/Biology and the local art.
* **Tests:** yearless labels take the nearest date (±180 days); text without a year ("180 Min", "Class 11") is never parsed as a date; epoch dates use the device's calendar day; `NOT_ATTEMPTED` is missed when past and upcoming when ahead (it used to fall into "attempted"); `InProgressTestOption`/`NotAttemptedTestOption` labels inside `data` are read; `RESULT_NOT_PUBLISHED` never publishes; ranks ALLEN publishes later replace "Rank not published yet" on unedited tests; `publish()` and the sync heal past or +1-year rolled unedited synced tests (date, printed date and status).
* **Allie:** `applyTheme` runs after the DOM write, slide, nav, bind and scroll (double rAF to/from `#/doubts`), and a render sequence stops a stale frame after fast taps. `MainActivity` coalesces `applyChrome`/`applyTopColor` and paints only the newest request via `postVisualStateCallback`, with a 400 ms safety net for a hidden WebView. User agent `ALLEN/1.7.6`.
* **Session backup and privacy:** `allen-session` syncs through the RLS `user_progress` table (no schema change). Delete Account also removes that account's ALLEN keys in the browser and on Android (`client.allen.auth.<id>.*`). The Node proxy returns only `x-*`, `sessionid`, `session_id`, `authorization` and `content-type`, like `Bridge.java`.
* **Tooling:** `verify-admin.js` starts its own `server.js` unless `PREVIEW_BASE` is set; `verify-flows.js` pins `SUPABASE_URL=` for the access-code path; `node tests/owner-tools.js` and `node tests/partial-put.js` run on their own; date-relative tests freeze "now", so they pass on any day.
* **Verified (31 Dec 2026):** see `allenc/VERIFICATION.md` → *v1.7.6 run*. Both APKs compiled (JDK 17, Gradle 8.7, SDK 34) and passed `tools/verify-apk.js`. Live ALLEN credentials were not available, so private API coverage is verified against the APK contracts and mocks only.

---

### v1.7.7 – v1.7.9 — Live SDUI shapes (versionCode 16–18, DONE)
* **1.7.7:** SDUI text objects are unwrapped, containers always descend, pagination is also read from the active tab, and the inspector starts with `_widgets_summary`.
* **1.7.8:** live `SCHEDULE_TAB` cards (`sub_text`, `meeting_id`, `topic`) and numeric day pills in `SCHEDULE_CALENDAR` resolve to real dates across month and year ends. `/calendar` is part of the schedule sync.
* **1.7.9:** full `result-insights` (marks, subjects, question report, chapters, syllabus), `is_missed_test` wins over `CUMULATED`, and ALLEN may only refresh a lecture it created itself. CI commits APKs on `main` only. `setChromeState` updates the Android theme, surface and status-bar tint atomically.

### v1.7.10 — Allie tools, reasoning and photos (versionCode 19, shipped inside 1.7.11)
* With an OpenAI-compatible provider, Allie can call four local tools (`allie-core.js`): `calculate_math` (own parser, no `eval`), `search_library`, `get_my_tests`, `get_my_schedule`. Switch and reasoning effort: **Admin → Allie AI**. The free and offline modes do not use tools.
* Photos are sent to vision models on the phone as well, and a follow-up may be a photo without text.

### v1.7.11 — Audit of 1.7.10 and richer utility screens (versionCode 20, DONE)
* **Calculator:** constants below 1e-13 (h, qe, photon energies) came out as 0; `tan 90°` gave 1.6e16; `C` was read as the speed of light; `rad()` converted the wrong way for most models and is now refused (`radians()`, `degrees()`, `sind()`). Noise is judged relative to the numbers, never by a fixed limit. Uncertain integrals say so.
* **Provider calls:** only what a provider objected to is dropped, and the photo last; GPT-OSS no longer gets `reasoning_format` (its effort setting was silently lost); tool results survive when tools fail half-way; `max_completion_tokens` models work; cut-off `<think>` text is never shown; a model without vision is told not to guess the photo.
* **Student data:** the newest tests come first, an unpublished rank is not "rank 0", long results lose whole rows instead of being cut mid-JSON, and mistakes are read from the current student's own list only. On the web server they are left out because it does not hold them. Class times use `ALLENC_TIME_ZONE` (default `Asia/Kolkata`) instead of the server's zone.
* **Presets:** Llama 3.1 8B (Groq), Gemini 2.0 Flash and Llama 3.3 `:free` (OpenRouter) have been retired by their providers. Replaced by GPT-OSS 20B, Gemini 3.6 Flash and Gemma 4 31B. Models saved earlier are not changed: pick a preset again if Allie reports an unknown model.
* **ALLEN sync:** an empty or partial `result-insights` reply could wipe marks, rank evidence and the published state the test list had already given (1.7.9). `enrich()` in `allen-sync.js` only ever adds. Affected tests repair themselves on the next import.
* **Screens:** Order details (batches, subjects), My leaves (summary, classes on that day), Help & Support (mentor, more questions), Report an issue (shows exactly what is sent) and the empty Improvement Book (practice so far). They use saved data and existing components only; the reference-matched screens were not touched.
* **Zip:** its `package-lock.json` said 1.7.0 and was not used. All archives are out of git again.
* **Not verified:** a live ALLEN account, a paid AI key and a physical phone. Those paths are covered by mocks, and the packaged APK UI by Chromium.

### v1.7.12 — Screen extras & far-future test guard (versionCode 21, merged into 1.7.13)
* **Far-ahead upcoming tests (`allen-adapter.js`, `allen-sync.js`, `catalog.js`):** tests parsed by the current adapter carry `dateChecked: true` (stripped from student payloads) so real tests scheduled 5+ months ahead stay under Upcoming instead of rolling back a year.
* **Screen extras (`study.js`, `screens.js`):** course progress bar on My subjects & My library, In progress list, Available to save notes on empty Downloads, Coming up classes on What's New, and More `<subject>` lessons on empty chapters.

### v1.7.13 — Older results, live syllabus PDFs, AI fallback router & key-leak fixes (versionCode 22, DONE)
* **"Result awaited" on older tests** (`allen-sync.js`): only page 1 of the test list was read; the 25 report lookups per run always went to the same tests; a stored test that left ALLEN's lists was never asked for again; and when two endpoints named one test, the last answer won. Now every page is followed (12 at most, stops at a repeat), lookups go to the tests asked longest ago, stored awaiting tests are looked up by id, and `mergeTests()` in `allen-adapter.js` keeps the fuller value of each field. A pending result is never turned into 0 marks. Edited tests are never touched or requested.
* **Catalog limit:** it keeps 120 tests, and new ones were the ones dropped. The oldest imported tests now make room.
* **Syllabus:** requests carry the session from sign-in (`x-session-id`, `sessionid`). `AllenSync.fetchSyllabus(id)` asks on every tap because the PDF address expires; it is never stored. Students receive `syllabusId` and `testWindow`, no other sync data. A syllabus the owner wrote wins over the PDF.
* **Sessions:** requests that expire together share one refresh; a new sign-in drops the previous session; our own server's 401 no longer marks ALLEN as disconnected.
* **Allie routes** (`allie-core.js`): the existing settings are the Primary route, `fallbacks[]` adds up to five, and `apiKey` holds one key per line. Each (endpoint, model, key) rests on its own after 401/402/403/404/429/5xx, a timeout or a lost connection. Finished tool results are handed to the next route, not run again. Photos go to models that can see them first.
* **Key leaks closed:** the Allie key was part of the library uploaded to Supabase, and of the Android backup file written without an account (with the Admin password hash). Students could read raw provider errors. `toPayload()` now strips keys, `keepKeys()` puts this device's own back after a pull, and a key already in the cloud is removed at the next sync. **Each device now needs its own AI key.**


---

## 4. Strict Guardrails for AI Agents (Do Not Break)

1. **Do NOT treat archived blueprint prompts as open TODOs:** Both `allenclone_1to1_blueprint` (v1.4) and `allenclone_v15_animations_and_missed_screens` (v1.5) are complete.
2. **Do NOT regenerate or overwrite `allenc/public/assets/art/*`:** Never run `tools/build-art.js` or use AI image generators to replace these 34 files—they are curated 3×-upscaled crops from real ALLEN captures and APK assets.
3. **Never render a fake phone status bar:** Ignore the Android clock, battery, VoLTE, and network bar visible in reference screenshots.
4. **Never render a fake video/recording panel** on offline classes that have no `sourceUrl` or `notesUrl`.
5. **Preserve all binaries required for APK builds:** Never delete `allenc/android/app/src/main/res/mipmap-*/ic_launcher.png`, `allenc/public/assets/fonts/*.ttf`, or `allenc/public/assets/img/*.png`.
6. **Keep the repo clean of sandbox/runtime files:** Never commit `allenc/data/`, `allenc/uploads/`, `.session-secret`, duplicate root `public/`, or Next.js wrapper files (`src/`, `next.config.ts`, `drizzle.config.json`, root `package.json`). Note also that `test-editor.js` was retired and replaced by `admin-tests.js`.
7. **Do NOT rewrite the app in Kotlin/Jetpack Compose** unless explicitly requested—keep the shared HTML/CSS/JS + Java WebView shell intact.
8. **PYQ zone shows papers, not a quiz.** Never seed or label a question with an exam and year unless it is from that paper. Only add default `pyqFiles` addresses from official sources, and only after fetching each one and confirming it is the PDF or page it claims to be.
9. **Keep accounts apart.** Never let a clean account fall back to `catalog.defaults`: use `catalog.adopt()` / `merge()` and the `blank` mark. Never add a policy with `USING (true)`, and never put an `sb_secret_…` or `service_role` key in any file. A new `/api/cloud/*` route must be added to both `server.js` and `native.js`.
10. **Local first.** Every write goes to SQLite first and must work without a network. Never let a screen wait for Supabase.
11. **Never add a ready-to-build zip to the repo.** Commit the files. If you must build one, take `package-lock.json` from the repo and keep its version equal to `package.json`.

---

## 5. Quick Start & Verification Commands

```bash
# Run standalone PWA server (Node 22.13+)
cd allenc
npm start                    # App: http://localhost:3000/ | Admin: http://localhost:3000/admin
SUPABASE_URL= npm start      # The same without accounts: local library, code ALNC-2026

# Run automated test suite
cd allenc
npm test
node tests/cloud-sync.js     # accounts and sync only
node tools/verify-cloud.js   # the same in Chromium at 390×844 (needs playwright)
node tools/verify-whats-new.js  # Home header, drawer, pull to refresh, haptics, Allie's tab (needs playwright)
node tools/verify-allen-ui.js  # v1.7 login flow, clean student UI, Admin ALLEN Sync wizard (needs playwright)
node tools/verify-result-flow.js  # ALLEN connect, edit lock, Supabase session restore, compact cards, Home Schedule, Allie paint
node tools/verify-flows.js        # access-code library, playback, offline notes, admin, six widths
node tools/verify-admin.js        # owner panel edits reach students (starts its own server.js)
node tools/verify-v176-ui.js      # Allie paint, schedule pills, clean student screens
node tools/with-server.js verify-blueprint.js      # checks that need a fresh server.js
node tools/with-server.js verify-keyboard-pyq.js
node tools/verify-apk.js android/app/build/outputs/apk/debug/app-debug.apk  # packaged APK UI + SQL

# Build Android APKs (JDK 17 + Gradle 8.7 + Android SDK 34)
gradle -p allenc/android assembleDebug                    # com.allenc.study
gradle -p allenc/android -PsideBySide=true assembleDebug  # com.allenc.study.preview (safe side-by-side)
```

Before reporting any UI or backend change complete:
1. Run `npm test` inside `allenc/`.
2. Verify modified screens in headless Chromium at `390x844` (both Dark and Light themes) with zero console/404 errors and zero layout clipping behind the floating bottom nav.
3. Confirm `gradle -p allenc/android assembleDebug` succeeds (or verify no broken manifest/asset paths if the Android SDK is unavailable).
