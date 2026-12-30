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
- **Android compilation and hardware behavior.** `java`, `javac`, and `gradle` are unavailable; `ANDROID_HOME` and `ANDROID_SDK_ROOT` are unset. No `assembleDebug` success is claimed. All four Java files passed a Java syntax parser, and static security/resource checks passed; this is not an SDK build.
- **Physical 120 Hz rendering, haptics, and native file-system export behavior.** These require an Android device. The display-mode request and native backup filtering are implemented, but hardware results are not claimed.
- **An official reissued rank after changing marks.** The app computes a clearly labeled cohort what-if position only from complete relevant data. It does not invent an ALLEN/NTA rank from marks alone.