# AllenC — your lecture app, with your own admin panel

A self-hosted study app in the spirit of the original: subject tiles, chapter-wise
lectures, a video player, notes and progress — **except every subject, chapter and
lecture is managed by you from an admin panel**. Publish a lecture and it appears in
the app immediately, on every phone, with no app update or reinstall.

Runs on Node.js with **zero npm dependencies** (a small vendored HLS player is the
only third-party front-end file).

```
allenc/
├── server.js              HTTP server + JSON API + auth
├── lib/                   store (data/db.json), auth (scrypt + HMAC cookies), seed content
├── public/                student app (index.html), admin panel (/admin), CSS/JS
│   └── assets/subjects/   the app's original subject artwork, converted to SVG
├── data/db.json           ALL content + settings (back this up)
├── uploads/               thumbnails and PDFs uploaded from the admin panel
└── tools/                 icon extraction + PWA icon rendering helpers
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

## What you control from the admin panel

**Overview** — counts, drafts, scheduled sessions, lectures that are published but
missing a video, the current access code, and a link to preview the app.

**Subjects** — name, description, tile colour, display order, show/hide. Artwork is
picked from the app's own subject icon set (see below) or any image you upload.

**Chapters** — grouped under a subject, ordered, so lectures sit under topics such
as "Kinematics".

**Lectures** — the main screen. For each lecture you set:

* title, subject, chapter, faculty, duration, description
* format + link: **YouTube** (any watch / youtu.be / shorts link plays inline),
  **MP4**, **HLS (.m3u8)**, **PDF / notes**, **external link**, or *no video yet*
  (students see a "video coming soon" card)
* thumbnail (upload or URL), notes PDF (upload or URL)
* free flag, published/draft toggle, scheduled start time, display order

**Announcements** — a short banner on the student home screen.

**Settings** — app name, tagline, support note, student access code, whether the
code is required, and your admin password.

Deleting a subject removes its chapters and lectures; deleting a chapter removes its
lectures. Both ask for confirmation first.

## The "exact same picture of the subjects"

The subject artwork in the student app is the **original vector artwork from the
uploaded Android build** — `ic_physics_*`, `ic_chemistry_*`, `ic_maths_*`,
`ic_biology_*` and friends. `tools/extract-subject-icons.py` reads an extracted APK
and converts the 24×24 VectorDrawables to SVG without redrawing anything:

```bash
python3 tools/extract-subject-icons.py /path/to/extracted-apk-root
# -> public/assets/subjects/*.svg  (+ *-outline.svg stroke variants)
```

Sixteen icon families are included (physics, chemistry, physical/organic/inorganic
chemistry, maths, biology, botany, zoology, English, Hindi-English, physical science,
social science, computer science, life science, general). The admin icon picker shows
all of them, and colours each tile with your chosen subject colour. The icons are
drawn as CSS masks tinted by `currentColor`, exactly like the app tints them white on
coloured tiles.

## Feasibility: why this is an app you control, not a patched APK

We checked whether the uploaded APK (`base.apk` + the arm64/en/xxhdpi splits) could
simply be edited so its content came from your own admin panel. Short answer: **no,
not realistically** — and the check is documented here so you can see why:

* The app is native Kotlin/Compose, R8-obfuscated, and **fully server-driven**:
  subjects, batches and lectures come from Allen's own APIs at runtime. The APK only
  contains the shell, not the lecture catalogue.
* It ships **SSL certificate pinning** and **root detection** (strings
  `sslPinning`, `CLEVERTAP_SSL_PINNING`, `ROOT_DETECTED`), so redirecting its traffic
  to your server breaks the client immediately.
* It is **signed**; modifying resources/code means re-signing with a different key,
  which fails Play Integrity/signature checks and is exactly the kind of tampering
  that app licences forbid. No Android SDK/Java toolchain is available in this
  environment anyway (no `apktool`, `aapt2`, `zipalign`, `keytool`).
* Even if it worked, you would be shipping Allen's copyrighted app and branding, and
  every content change would still be locked behind an API you don't own.

So the app here is a **clean, self-hosted implementation of the same experience** you
can actually control end-to-end, plus your own admin panel. It installs to a phone
home screen as a PWA and needs no app store.

## Using it on a phone

1. Host it anywhere Node runs (VPS, Render, Railway, Fly.io…) **behind HTTPS** — the
   install prompt and offline caching require a secure origin. `localhost` also works.
2. Open the URL on the phone → browser menu → **Add to Home screen**. It then behaves
   like an app: full screen, own icon, remembers your session.
3. Share the URL and the access code with your students. They enter a name + code
   once; progress (completed lectures) is kept per device.

### Docker (optional)

```bash
docker build -t allenc .
docker run -p 3000:3000 -v "$PWD/data:/app/data" -v "$PWD/uploads:/app/uploads" allenc
```

Keep `data/` and `uploads/` on a volume so your content survives redeploys.

## Configuration

| Variable | Purpose |
|---|---|
| `PORT` | Port to listen on (default `3000`) |
| `HOST` | Bind address (default `0.0.0.0`) |
| `ALLENC_ADMIN_PASSWORD` | Password used **on first run** when `data/db.json` is created |
| `SESSION_SECRET` | HMAC key for session cookies (otherwise generated into `data/.session-secret`) |

### Backup / move

Copy `data/db.json` and `uploads/`. That's the whole database. `data/db.json` is
readable JSON, so you can also hand-edit content (stop the server first).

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
* The admin panel is intentionally reachable at `/admin`; the password is the only
  gate, so choose a strong one.

## Content & licensing

* This project is your own implementation; it is **not** Allen's app and shares no
  code with it. The name/branding in the UI ("AllenC") is generic and can be changed
  in Settings.
* Subject icons were converted from the APK **you supplied** to reproduce the look you
  asked for. They remain Allen's artwork — use this build privately, and replace the
  artwork in `public/assets/subjects/` if you intend to distribute it publicly.
* Fonts: Plus Jakarta Sans (SIL Open Font License), taken from the same APK.
* HLS playback uses hls.js (Apache-2.0) — see `public/js/hls.LICENSE.txt`.
