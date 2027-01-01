# Verification Record

Verified in this workspace on 2026-12-30. These results distinguish mocked contracts from a live service connection.

## Automated Tests

Node.js: `v22.24.0`.

`cd allenc && npm test` exited **0**:

```text
69 passed, 0 failed      tests/allen-sync.js
221 passed, 0 failed     tests/native-backend.js
110 passed, 0 failed     tests/native-ui.js
58 passed, 0 failed      tests/native-admin.js
runtime errors: none
```

The backend suite includes the two-device mocked-Supabase tests. The additional regressions verify that a stale API score cannot replace a protected score in the Supabase workspace, and that another later manual edit on another device remains allowed. Native Admin UI tests edit and save the same protected test repeatedly, validate its changing cohort position, and attempt an API overwrite. Native and Node lecture writes also enforce protection at the backend.

Result tests cover zero/negative marks, inclusive percentiles, ties, replacing the original score exactly once, peers-only cohorts, incomplete data, inconsistent totals, cross-test mismatches, large cohorts, stale cloud writes, repeated manual changes, and device clock differences.

## Browser Tests

Chromium: `131.0.6778.33`. Product flows checked at **390 x 844 in dark and light themes**.

```text
node tools/verify-result-flow.js
56 passed, 0 failed

node tools/verify-cloud.js
105 passed, 0 failed

node tools/verify-whats-new.js
82 passed, 0 failed
```

`verify-result-flow.js` starts the actual Node application and a mocked Supabase service. Its ALLEN responses are explicitly mocked browser fixtures. It tests invalid and valid OTPs, importing API rank cards, editing marks twice, saving the protection flag to the mocked Supabase workspace, another import failing to overwrite those edits, clean student screens, wordmark proportions, and silent refresh.

`verify-cloud.js` was updated to poll conditions without `waitForFunction`'s eval path, which the production CSP correctly disallows. The CSP itself was not weakened.

Interactive sandbox preview checks passed **36 / 36** at 390 x 844 dark/light and 1280 x 900: actual student/admin screens, local SQLite writes, repeated marks-to-position recalculation, browser reload persistence, correct View-in-app navigation, no runtime errors, and an explicit refusal to simulate a live ALLEN connection.

## Build and Assets

```text
npx tsc --noEmit
exit 0

npm run build
exit 0
dist/index.html  (single-file interactive app)
```

The single-file build was also opened directly in Chromium: real sign-in rendered, the local demo worked, the favicon was inlined, and there were zero page errors. The SQL.js inline build produces harmless Vite notices about its optional Node-only branches being externalized; the tested browser paths do not use them.

All **56 baseline asset/resource files** in the integrity manifest matched their SHA-256 checksums, including 34 art files, 4 fonts, 5 lesson files, all PNG icons, and every original Android resource. No protected binary was regenerated. The old generic `assets/img/logo.svg` is not used as the ALLEN wordmark: the app uses `assets/ui/allen-wordmark.svg` and the existing blue A PNGs.

## Not Verified

- **Live private ALLEN authentication or full API coverage.** No real credentials or OTP were supplied. The unauthenticated tests endpoint returned HTTP 403 from CloudFront. See [API-COMPATIBILITY.md](API-COMPATIBILITY.md).
- **Android hardware behavior.** Since v1.7.6, `assembleDebug` (normal and `-PsideBySide=true`) compiles with JDK 17 + SDK 34 and both APKs pass `tools/verify-apk.js` (see below). Status-bar frame sync, haptics, insets and 120 Hz still need a physical device.
- **Physical 120 Hz rendering, haptics, and native file-system export behavior.** These require an Android device. The display-mode request and native backup filtering are implemented, but hardware results are not claimed.
- **An official reissued rank after changing marks.** The app computes a clearly labeled cohort what-if position only from complete relevant data. It does not invent an ALLEN/NTA rank from marks alone.

## v1.7.6 run (31 Dec 2026)

Environment: Node 22.23, Chromium 161 (Playwright), OpenJDK 17, Gradle 8.7, Android SDK 34 (build-tools 34.0.0).

| Check | Result |
|---|---|
| `npm test` | allen-sync 92, native-backend 223, native-ui 110, native-admin 58 (0 failed) |
| `tests/cloud-sync.js` | 102 passed |
| `tests/owner-tools.js`, `tests/partial-put.js` (standalone) | 23 and 30 passed |
| `tools/verify-result-flow.js` (dark + light, 390×844) | 68 passed |
| `tools/verify-cloud.js` | 105 passed, no console errors or 404s |
| `tools/verify-whats-new.js` | 82 passed, no browser errors |
| `tools/verify-flows.js` | all 7 stages, six widths 320–1366 |
| `tools/verify-admin.js` | 32 passed |
| `gradle -p allenc/android assembleDebug` / `-PsideBySide=true` | `com.allenc.study` and `com.allenc.study.preview`, versionName 1.7.6, versionCode 15 |
| `tools/verify-apk.js` on both APKs | screens, permission bridge and both admin routes pass |

`tests/phone.js` is the phone factory used by `cloud-sync.js` and has no checks of its own. The 53 binary assets (34 art, 4 fonts, 5 icon PNGs, 5 lesson files, 5 launcher PNGs) and the adaptive icon XMLs are byte-identical to `main`; the three lesson MP4s are H.264 (`avc1`).

## v1.7.11 run (1 Jan 2027)

Environment: Node 22.23, Chromium 161 (Playwright), OpenJDK 17, Gradle 8.7, Android SDK 34.

| Check | Result |
|---|---|
| `npm test` | 117 + 245 + 110 + 58 passed, 0 failed |
| `cloud-sync`, `owner-tools`, `partial-put`, `phone` | 102, 43, 30 and 7 passed |
| `verify-result-flow`, `verify-cloud`, `verify-whats-new`, `verify-admin`, `verify-v176-ui` | 68, 105, 82, 32 and 34 passed |
| `verify-flows` | all 8 stages |
| `with-server.js verify-blueprint.js`, `verify-keyboard-pyq.js` | 48 and 45 passed |
| Both debug APKs | versionCode 20, 1.7.11 and 1.7.11-preview; `verify-apk.js` passes on both |
| 34 screens, dark and light | no page errors, overflow, broken images or `undefined` text |

On the unmodified 1.7.10 zip, `verify-result-flow` crashed (marks wiped by an empty `result-insights` reply) and the new Allie and sync tests fail. `verify-keyboard-pyq` sometimes failed by 1 px because it measured the bar during its animation; it now waits for the animation.

## v1.7.12 run (1 Jan 2027)

Environment: Node 22.23, Chromium 161 (Playwright), OpenJDK 17, Gradle 8.7, Android SDK 34.

| Check | Result |
|---|---|
| `npm test` | 146 + 296 + 110 + 60 passed, 0 failed |
| `cloud-sync`, `owner-tools`, `partial-put`, `phone` | 110, 81, 30 and 7 passed |
| `verify-v1712-ui` (new: upcoming cards, syllabus, Admin routes; dark and light) | 48 passed |
| `verify-result-flow`, `verify-cloud`, `verify-whats-new`, `verify-admin`, `verify-v176-ui` | 68, 105, 82, 32 and 34 passed |
| `verify-flows` | all 8 stages |
| `with-server.js verify-blueprint.js`, `verify-keyboard-pyq.js` | 48 and 45 passed |
| Both debug APKs, built here | versionCode 21, 1.7.12 and 1.7.12-preview; `verify-apk.js` passes on both |

On unmodified 1.7.11, nine of the new whole-sync checks in `tests/allen-sync.js` fail.

Not verified: a live ALLEN account (including which session header `/syllabus` accepts and the shape of its answer), real AI providers and their rate-limit headers, a real Supabase project, and a physical phone. The Android backup writer was compiled and its source is checked, but it was not run on a device.
