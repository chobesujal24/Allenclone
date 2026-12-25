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
├── lib/                   store (data/db.json), auth (scrypt + HMAC cookies), seed content
├── public/                student app (index.html), admin panel (/admin), CSS/JS
│   ├── assets/ui/         ALLEN wordmark, tab icons, UI glyphs (from the APK)
│   ├── assets/subjects/   subject artwork (from the APK)
│   ├── assets/img/        launcher icon + PWA icons
│   └── assets/fonts/      Plus Jakarta Sans (from the APK)
├── data/db.json           ALL content + settings (back this up)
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

Node 18+ is required (built and tested on Node 22). No `npm install` needed.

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

## Android APK

`allenc/build/ALLEN-1.0-debug.apk` (~52 KB) is a native Android shell that opens
your app. It is deliberately tiny because the app is **server-driven**: lectures,
subjects and settings live on your Node server, so publishing a lecture never
requires rebuilding or reinstalling the APK.

**Install it**

1. Copy/download `ALLEN-1.0-debug.apk` to the phone (or open the repo file on the
   phone and download it).
2. Tap it → allow *Install unknown apps* for your browser/file manager → Install.
3. Launch **ALLEN**.

**Connect it to your content**

1. On a computer, run `npm start` inside `allenc/`.
2. Find that computer's Wi-Fi IP (`ipconfig` on Windows, `ipconfig getifaddr en0`
   on macOS, `hostname -I` on Linux).
3. In the app, enter `http://<that-ip>:3000` (for example `http://192.168.1.5:3000`)
   and tap **Open**. It is remembered; change it any time from the ⋮ menu.
4. Phone and computer must be on the same Wi-Fi. If you deploy the server to a
   host (Render/Railway/VPS with HTTPS), just paste that URL instead and it works
   from anywhere.

The ⋮ menu also has **Open admin panel**, so you can manage lectures from the phone.

**Rebuild the APK**

`.github/workflows/build-apk.yml` builds it on every push (GitHub Actions →
*Build APK*) and commits the result back to `allenc/build/`. Locally, with an
Android SDK installed:

```bash
cd allenc/android && gradle assembleDebug
# app/build/outputs/apk/debug/app-debug.apk
```

The shell uses only framework APIs (no AndroidX), `minSdk 23`, `targetSdk 34`, and
allows cleartext HTTP so it can reach your local server. Android 8+ recommended for
the most current WebView rendering.

## Using it on a phone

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
| `ALLENC_ADMIN_PASSWORD` | Password used **on first run** when `data/db.json` is created |
| `SESSION_SECRET` | HMAC key for session cookies (otherwise generated into `data/.session-secret`) |

### Backup / move

Copy `data/db.json` and `uploads/`. That's the whole database; `db.json` is readable
JSON, so you can hand-edit content too (stop the server first).

### Forgot the admin password?

Stop the server, delete the `"admin"` block from `data/db.json`, start again — a new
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
  `data/db.json` to a public repo if your access code should stay private.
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
