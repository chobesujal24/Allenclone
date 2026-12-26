# ALLEN 1.2 · private study library

`public/` is the single student UI and owner panel. `server.js` serves it as a PWA with a Node 22 SQLite backend. The Android Gradle project packages those same files and `lib/schema.sql`, and runs completely independently using a private WebView, loopback server and on-device SQLite. These installations do **not** synchronize with one another. There are no external dependencies at runtime for the standalone Node server.

## Before upgrading

- **Do not uninstall your old app to get around an Android signing error.** Android clears its private database and files on uninstall. For an in-place update you must build with the original signing certificate and keep `com.allenc.study`. Back up first.
- The debug APK built in this workspace has a different certificate from the 1.1 APK committed in the original repository. `apk/ALLEN-1.2-preview.apk` uses **`com.allenc.study.preview`** and installs separately for safe testing. It starts with its own fresh database; it cannot read your old app’s files.
- `apk/ALLEN-1.2-debug.apk` uses the normal **`com.allenc.study`** package. Use it for a fresh installation or a matching signing identity only. Keep one signing key for future builds. Neither package includes private signing keys.
- On the server, stop the old process, copy `data/` and `uploads/` to a safe place, and replace only the source files. The SQLite upgrade adds class types and per-student watch positions transactionally. It retains the existing library; it does not insert demo lessons into an existing database. Already-lost WebView data from an unreachable origin is not retrievable by a new install.

## Start the standalone web app

From `allenc/` with Node 22.13+:

```sh
npm start
```

Go to `http://localhost:3000/` for the app or `/admin` for owner sign-in. Both `/admin` and `/admin.html` use the same panel and Back to app control. The standalone starter code is `ALNC-2026` and the initial owner password is `allen2026`. **Change both** in Admin → Settings before sharing. You can set `ALLENC_ADMIN_PASSWORD` before first start and supply `SESSION_SECRET` via the environment. Otherwise a server session key is generated under `data/`. Never publish these files. The optional `ALLENC_DB` variable changes the database file location.

The hosted sandbox uses the Next.js/Drizzle adapter outside `allenc/`, not a second student UI. The hosted demo initially has open student access so it opens on Home. Owner routes still require login. Neither Next.js nor a remote database is needed for the PWA in this folder or the APK.

```sh
docker build -t allen-study .
docker run --rm -p 3000:3000 -v allen-data:/app/data -v allen-uploads:/app/uploads allen-study
```

The image creates both directories. It never copies a database, uploads or session keys into the image.

## Using the app

- Home shows the current course, new announcements, seven configurable tools and a practice goal. The calendar or **Study** opens the planner. Use the chevrons, swipe the week, or tap the month to select an arbitrary date. Schedule tabs show only published, visible classes on the selected day.
- An offline session shows just the class header and date. Adding a source or notes in Admin adds actual controls. MP4 and HLS use the player; the packaged HLS library loads only when needed. A local introductory H.264 recap and PDF are included for testing. The web player embeds valid YouTube IDs. Android opens third-party content outside the privileged SQLite WebView.
- Course subjects, chapter groups, all lectures, search, saved notes, completed classes, practice, missed questions, flashcards, quizzes and timers work against the configured content. Assign an exam/year to a question to put it in PYQ zone. The Study buddy button searches local material; it does not invoke a remote AI or teacher. Personal leave records are local drafts, not attendance approvals.
- Profile has the persisted theme switch, settings, admin access, export, and logout. The browser PWA caches the public shell; explicitly saved text notes are available offline to the current signed-in device. No authenticated API response or owner page is cached by the service worker.

## Owner controls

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
node tools/verify-apk.js apk/ALLEN-1.2-debug.apk
```

With a **fresh** server running, run `node tools/capture-screens.js` or `REFERENCE_SCALE=1 SCREEN_DIR=../screenshots/scale node tools/capture-screens.js`. A fresh library seeds classes on the day of the first run. The tests expect those classes. Set `PREVIEW_BASE` and, if applicable, `STUDENT_CODE` to test a different server. See [UI-PARITY.md](UI-PARITY.md) for asset provenance, browser measurements and device-only checks. `tools/build-lesson.js` regenerates the sample recording and handout with Playwright and ffmpeg.

The ALLEN wordmark and original icon artwork belong to their respective owners. This project is for private testing with your own educational content, not an official service. It never contacts an ALLEN account backend.
