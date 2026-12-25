# ALLEN — your lecture app, with your own admin panel

A self-hosted study app that mirrors the ALLEN Digital look — the ALLEN wordmark,
the launcher icon, the blue `#005AA9` palette, the app's own tab icons and the
Plus Jakarta Sans typeface straight out of the build — **except every subject,
chapter and lecture is managed by you from an admin panel**. Publish a lecture and
it appears in the app immediately, on every phone, with no app update or reinstall.

Built for **private use / personal testing on your own phone**.

Runs on Node.js with **zero npm dependencies** (the only third-party front-end file
is a vendored HLS player).

```
allenc/
├── server.js              HTTP server + JSON API + auth
├── lib/                   schema.sql, db.js (SQLite), store, auth (scrypt + HMAC cookies), seed
├── public/                student app (index.html), admin panel (/admin), CSS/JS
│   ├── assets/ui/         ALLEN wordmark, tab icons, UI glyphs (from the APK)
│   ├── assets/subjects/   subject artwork (from the APK)
│   ├── assets/img/        launcher icon + PWA icons
│   └── assets/fonts/      Plus Jakarta Sans (from the APK)
├── data/allenc.db         ALL content + settings (SQLite — back this up)
├── uploads/               thumbnails and PDFs uploaded from the admin panel
└── tools/                 APK asset extraction scripts
```

## Quick start

```bash
cd allenc
npm start                 # or: node server.js
```

| | |
|---|---|
| Student app | http://localhost:3000/ |
| Admin panel | http://localhost:3000/admin |
| Starter admin password | `allen2026` (**change it in Settings**) |
| Starter student access code | `ALNC-2026` (**change it in Settings**) |

Node 22+ is required (Node's built-in SQLite driver). No `npm install` needed.

## What matches the original app

* **Logo & wordmark** — `public/assets/img/allen-round.png` is the APK's launcher
  icon; `public/assets/ui/allen-wordmark.svg` is the real ALLEN wordmark,
  converted from the APK's `ic_allen_text_logo` vector (rendered with a CSS mask, so
  it tints blue in the app bar and white in the admin panel).
* **App icon / splash** — the PWA icons and the splash screen use that same
  launcher logo.
* **Tab bar** — the four tabs use the app's own vectors: `ic_learn`,
  `ic_course_selected`, `ic_book`, `ic_profile_selected` (Learn / Courses /
  Lectures / Profile).
* **Glyphs** — search, bell, back, play, clock, calendar, PDF, download, check,
  filter, close come from the design-system set, not generic icons.
* **Colour** — `#005AA9`, sampled from the launcher icon; `#0FBDF2` cyan accent
  taken from the app's own login artwork. Light neutral canvas, white cards.
* **Type** — Plus Jakarta Sans (regular/medium/semibold/bold), shipped in the APK.
* **Subject artwork** — the app's `ic_physics_*`, `ic_chemistry_*`, `ic_maths_*`,
  `ic_biology_*` icons (plus botany, zoology, English, computer science, …), tinted
  on each subject colour exactly like the app does it.

### Regenerating the assets

Point the scripts at an extracted APK (e.g. `unzip base.apk -d /tmp/apk`):

```bash
python3 tools/extract-ui-assets.py    /tmp/apk   # wordmark, tab bar + UI icons
python3 tools/extract-subject-icons.py /tmp/apk  # 16 subject icon families (filled + outline)
```

Both scripts handle Android `#AARRGGBB` colours (including `#00000000`
transparent fills used by the stroke icons) and map white/black to `currentColor`
so the web UI can tint them. If Allen ships new artwork, re-run them and the app
picks it up.

The PWA icons are cut from the APK's launcher icon:

```bash
convert ic_allen_logo_round.webp -resize 192x192 icon-192.png
convert ic_allen_logo_round.webp -resize 512x512 icon-512.png
convert ic_allen_logo_round.webp -resize 358x358 -background '#005AA9' \
        -gravity center -extent 512x512 icon-maskable-512.png
```

## What you control from the admin panel

**Overview** — counts, drafts, scheduled sessions, lectures that are published but
missing a video, the current access code, and a link to preview the app.

**Subjects** — name, description, tile colour, display order, show/hide. Artwork is
picked from the app's own subject icon set or any image you upload.

**Chapters** — grouped under a subject, ordered, so lectures sit under topics such
as "Kinematics".

**Lectures** — title, subject, chapter, faculty, duration, description, plus:

* format + link: **YouTube** (watch / youtu.be / shorts plays inline), **MP4**,
  **HLS (.m3u8)**, **PDF / notes**, **external link**, or *no video yet*
* thumbnail (upload or URL), notes PDF (upload or URL)
* free flag, published/draft toggle, scheduled start time, display order

**Announcements** — a short banner on the student home screen (rendered in the
app's blue tint style).

**Settings** — app name (defaults to `ALLEN`), tagline, support note, student
access code, whether the code is required, and your admin password.

Deleting a subject removes its chapters and lectures; deleting a chapter removes its
lectures. Both ask for confirmation first.

## Feasibility: why this is an app you control, not a patched APK

We checked whether the uploaded APK (`base.apk` + the arm64/en/xxhdpi splits) could
simply be edited so its content came from your own admin panel. Short answer: **no,
not realistically** — and the check is documented so you can see why:

* The app is native Kotlin/Compose, R8-obfuscated, and **fully server-driven**:
  subjects, batches and lectures come from Allen's APIs at runtime. The APK only
  contains the shell, not the lecture catalogue.
* It ships **SSL certificate pinning** and **root detection** (strings
  `sslPinning`, `CLEVERTAP_SSL_PINNING`, `ROOT_DETECTED`), so redirecting its traffic
  to your server breaks the client immediately.
* It is **signed**; modifying resources or code means re-signing with a different
  key, which fails integrity checks. No Android SDK/Java toolchain is available
  here anyway (no `apktool`, `aapt2`, `zipalign`, `keytool`).
* So the only practical route to "same look, my content" is a clean implementation
  that reuses the visual assets — which is exactly what this folder is.

## Android app — fully standalone

`allenc/apk/ALLEN-1.1-debug.apk` (~650 KB) is a **complete app in one file**. It
does not need a computer, a server, Wi-Fi or an internet connection to work:

| Inside the APK | What it does |
| --- | --- |
| `assets/www/` | the whole student app **and** admin panel (same files `npm start` serves) |
| `assets/schema.sql` | the database schema, identical to the server's |
| `LocalServer.java` | serves those files on `http://127.0.0.1:<random port>` — that is why normal URLs, video seeking and storage all behave like a real site |
| `Db.java` | **SQLite** database in the app's private storage (`allenc.db`) |
| `Bridge.java` | the JS ↔ SQLite bridge: queries, uploads, PBKDF2 passwords, phone file picker, backup |

First launch seeds the same starter library (4 subjects, 12 chapters, 8 lectures)
into SQLite. Everything you add afterwards lives on the phone.

**Install it**

1. Get `ALLEN-1.1-debug.apk` onto the phone (download it from the repo, or copy it).
2. Tap it → allow *Install unknown apps* for your browser/file manager → Install.
3. Open **ALLEN**. Enter the access code `ALNC-2026` the first time.

**Manage content from the app itself**

Profile → **Settings** → **Open admin panel** (password `allen2026`). The admin
panel runs inside the app — no browser, no laptop:

- add subjects, chapters and lectures; set thumbnails, notes/PDFs, faculty, duration
- **Pick a video from this phone** copies a local file into the app's storage, so
  it plays offline; YouTube/Vimeo/HLS links and MP4 URLs work too (needs internet)
- publish/unpublish, reorder, set an access code, change the admin password
- Settings → **Export JSON** writes a full backup to
  `Android/data/com.allenc.study/files/allen-backup.json`

**Rebuild the APK**

`.github/workflows/build-apk.yml` builds on every push (GitHub Actions → *Build
APK*) and commits the result to `allenc/apk/`. The web app and schema are copied
into the APK by a Gradle `Sync` task, so there is only ever one copy of the code.
Locally, with an Android SDK installed:

```bash
cd allenc/android && gradle assembleDebug
# app/build/outputs/apk/debug/app-debug.apk
```

`minSdk 23`, `targetSdk 34`, framework APIs only (no AndroidX), signed with the
debug key so it sideloads directly.

> The APK is for your own phone. The ALLEN wordmark, launcher icon and subject
> artwork belong to Allen — fine for private testing, not for publishing.

## Logging in

Two different doors, deliberately:

| Door | Where | Credentials |
|---|---|---|
| **Student app** | first screen after install, or http://localhost:3000/ | access code `ALNC-2026` + your name (any name) |
| **Admin panel** | phone: *Profile → Settings → Open admin panel* · browser: `/admin` | password `allen2026` |

- The access code is checked **on the device** in the APK (SQLite `settings` table) and against your
  session cookie on the server. Change it in *Admin → Settings → Access code*; every student then has
  to enter the new code again.
- The admin password is stored as a **PBKDF2-SHA256** hash on Android (120k iterations, random salt) and
  **scrypt** on the server. Change it in *Admin → Settings → Password*; the phone never stores the plain text.
- Forgotten it? Server: `sqlite3 data/allenc.db "DELETE FROM admin;"` then restart → `allen2026` again.
  On the phone: uninstall/reinstall (that wipes the database) or restore a backup.

### Verifying the UI/UX against the original app

`tools/verify-ui.py` compares this build to `base.apk` and writes `allenc/UI-PARITY.md`:

```bash
python3 allenc/tools/verify-ui.py        # add --strict to fail on a missing brand token
```

It measures what is measurable — brand colours sampled from the APK's own artwork versus the CSS
palette, type families, every UI glyph traced back to the exact drawable it came from, signature UI
copy, and a screen-by-screen status table — so "matches" is a number rather than an opinion. Current
result: brand colours **all covered**, UI glyphs **19/19 traced**, copy **8/12** (the other four belong
to screens that are not built: tests, doubts, downloads, notifications).

What it cannot measure is pixels: with no emulator in this environment there is no screenshot diff.
Send screenshots of both apps on your phone and I will measure spacing, sizes and colour deltas from
the images.

## Look and feel

The app ships the original's **dark shell**: page `#141414`, cards `#1e1e20`, chips `#353c44`,
accent `#156cd3` — colours sampled from the app itself. It has the same five-slot bottom bar with a
raised centre button, the `WHAT'S NEW` pill, course chips, a Quick Actions grid, a promo card driven
by your announcement, and a **Study Planner** built from each lecture's scheduled time.
Profile → Appearance switches between dark and light; the choice is remembered per device.

The admin panel keeps its light document styling on purpose (it is a dense form UI, easier to work in
bright light) — say the word if you want it dark too.

## Database

Content lives in a real SQLite database, on both editions:

| Edition | File |
| --- | --- |
| `npm start` | `allenc/data/allenc.db` |
| Android app | `/data/data/com.allenc.study/databases/allenc.db` |

Tables: `subjects`, `chapters`, `lectures`, `announcements`, `settings`, `admin`,
`meta`, `progress` — the schema is `allenc/lib/schema.sql` (the app ships the same
file). Query it with anything:

```bash
sqlite3 allenc/data/allenc.db "SELECT s.name, COUNT(l.id) AS lectures
  FROM subjects s LEFT JOIN lectures l ON l.subject_id = s.id
  GROUP BY s.id ORDER BY s.ord;"
```

Node 22's built-in SQLite driver is used, so there is still nothing to `npm install`.
If you have an older `data/db.json` it is imported automatically on first start and
renamed to `db.json.migrated`. Want Postgres/MySQL instead? The queries are confined
to `lib/db.js` — say the word and I will add a driver.

## Tests

The on-device stack is tested without a phone: the suites start from a real
SQLite database and a stand-in for the Android bridge, then drive the shipped
JavaScript exactly as the APK does.

```bash
cd allenc
npm install jsdom        # only dependency, only for tests
npm test                 # 3 suites: backend, student app, admin panel
```

They cover the access gate, seeding, CRUD for every entity, cascade deletes,
uploads, password changes (PBKDF2), the phone file picker, the settings screen and
the admin panel's lecture form saving into SQLite.

## Using it in a browser / on a phone as a PWA

1. Host it where Node runs (VPS, Render, Railway, Fly.io…) **behind HTTPS** — the
   install prompt and offline caching need a secure origin. `localhost` works too.
2. Open the URL on the phone → browser menu → **Add to Home screen**. It then runs
   full-screen with the ALLEN icon, like an installed app.
3. Share the URL + access code with anyone you want to test with. Progress is kept
   per device.

### Docker (optional)

```bash
docker build -t allenc .
docker run -p 3000:3000 -v "$PWD/data:/app/data" -v "$PWD/uploads:/app/uploads" allenc
```

Keep `data/` and `uploads/` on a volume so content survives redeploys.

## Configuration

| Variable | Purpose |
|---|---|
| `PORT` | Port to listen on (default `3000`) |
| `HOST` | Bind address (default `0.0.0.0`) |
| `ALLENC_ADMIN_PASSWORD` | Password used **on first run** when `data/allenc.db` is created |
| `ALLENC_DB` | Path to the SQLite file (default `data/allenc.db`) |
| `SESSION_SECRET` | HMAC key for session cookies (otherwise generated into `data/.session-secret`) |

### Backup / move

Copy `data/allenc.db` and `uploads/`. That's the whole database — open it with any
SQLite tool, or `sqlite3 data/allenc.db .dump > backup.sql`; it is readable
JSON, so you can hand-edit content too (stop the server first).

### Forgot the admin password?

Stop the server, run `sqlite3 data/allenc.db "DELETE FROM admin;"`, start again — a new
starter password (`allen2026`, or `ALLENC_ADMIN_PASSWORD`) is created. Content is
untouched.

## Security notes

* Admin sessions are HMAC-signed, HttpOnly, same-site cookies; passwords are stored
  as scrypt hashes with a per-install salt; login is rate-limited per IP.
* Changing the password invalidates old admin sessions; changing the student access
  code invalidates the old code for everyone.
* Uploads are restricted to PNG/JPG/WEBP/GIF/PDF (no SVG, no executables), capped at
  12 MB, stored under random names in `uploads/`, and served with `nosniff`.
* Path traversal is blocked for both static files and uploads.
* `data/.session-secret` is gitignored — don't publish it, and don't commit
  `data/allenc.db` to a public repo if your access code should stay private.
* The admin panel is at `/admin`; the password is the only gate, so make it strong
  even for a private test build.

## Content & licensing

* This is **not** Allen's app and shares no code with it — it is an independent
  implementation that reproduces the look for personal testing only.
* The ALLEN wordmark, launcher icon, tab icons and subject artwork were converted
  from the APK **you supplied**, and remain Allen's trademarks/copyright. Keep this
  build for your own private use; don't distribute it publicly or commercially, and
  swap the artwork in `public/assets/` if you ever do.
* Fonts: Plus Jakarta Sans (SIL Open Font License), from the same APK.
* HLS playback uses hls.js (Apache-2.0) — see `public/js/hls.LICENSE.txt`.
