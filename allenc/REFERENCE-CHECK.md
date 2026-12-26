# Reference APK checks

These checks concern the two archives in [Allenclone main at 98ad46e3](https://github.com/chobesujal24/Allenclone/tree/98ad46e3a13c39ec8cfcccd325acc41bebb705a4). They do not make the workspace app an official ALLEN release. The original archive contents were inspected outside the project, without re-signing or editing them. Only the file facts, not the reference APKs, are redistributed in the report.

## Package identity

`base.zip` contains a single file `base.apk` (44,652,695 bytes, SHA-256 `6bd601d33619fd1ba6736a216d7cf48752d66d2d0cf8a33555834f7cdc1839e7`). REA, Apktool, JADX and the Android SDK identified `digital.allen.study`, version 6.27.2, code 258, min SDK 32, target SDK 36. The start activity is `digital.allen.MainActivity`.

The base requires both `base__abi` and `base__density`. `digital.allen.study_aee-signed.zip` contains `config.arm64_v8a` (14 ARM64 libraries), `config.en` (language) and `config.xxhdpi` (density). They have the same package, version code and APK signing certificate as the base. The English split is not a replacement for either required type. CRC and signature verification passed. The uncompressed ARM64 libraries passed 16 KiB ZIP and ELF alignment checks. This is a packaging result, not execution on 16 KiB hardware.

**Publisher caution.** The four files have a v3 signing certificate whose subject names APK Explorer & Editor (AEE). Its SHA-256 fingerprint is not the one published for `digital.allen.study` at [allen.in](https://allen.in/.well-known/assetlinks.json) during this test. A valid signature only verifies the file against that signer. Digital Asset Links is not an exhaustive history of signing keys, and a mismatch is neither a malware finding nor proof of the changes made. Use [the Google Play listing](https://play.google.com/store/apps/details?id=digital.allen.study) rather than this copy for a real account. Do not remove an installed app to resolve a signing error.

The separate `allenc/apk/ALLEN-1.1-debug.apk` on GitHub main is an Android debug build of `com.allenc.study`, not `digital.allen.study`. The workspace 1.2 packages are **different artifacts**, not splits or patched versions of 6.27.2. The standard 1.2 package and the main-branch 1.1 package have the same ID but different debug certificates. The `.preview` package has an independent application ID and independent data.

## Separate standalone tests

The original `main` debug APK matched all 75 web and schema files from its own checkout. Its own `npm test` passed 83 checks (47 backend, 18 student, 18 admin). The workspace 1.2 builds matched 172 files each. The workspace suite passed 138 checks (78 backend, 33 student, 27 admin). The two 1.2 APKs additionally passed the Chromium + simulated native bridge smoke tests. These are **not** test results for the reference package. They are not evidence of success in an authenticated account.

**Live standalone results differ from simulations.** On a separate Android 14 x86-64 Google APIs automated test device, Android installed the 1.1 debug package and 1.2 side-by-side preview. REA identified both installed versions. Both Activity Manager waits timed out. Android logged a native crash for 1.1 after an unhandled WebView renderer crash, and killed the preview when its Google Play Services font-provider dependency died. The automated test image had other system timeouts and returned black frames, so those are not included as working app screenshots. The standard 1.2 package was not installed over the differently signed 1.1. These results do not establish behavior on a physical device.

## Android 14 smoke test

The original files were tested unmodified on an empty Android 14 (API 34, Google APIs, x86-64 with ARM64 translation) virtual device. No Play account was configured. The VM used software CPU emulation without KVM. These results are not physical-device performance measurements.

- Android rejected the base alone with `INSTALL_FAILED_MISSING_SPLIT`.
- In a single four-file session, the ADB client timed out, but Package Manager subsequently registered the base, `config.arm64_v8a`, `config.en`, `config.xxhdpi` and `primaryCpuAbi=arm64-v8a`. REA confirmed the installed package and version 6.27.2 (258).
- Two launches of the resolved `digital.allen.MainActivity` created processes. Both Activity Manager wait commands timed out. REA captured the ALLEN splash and the Android notification permission dialog. The first process exited with `EXIT_SELF` (status 0) before the prompt was dismissed. The second reached the splash again before the emulator disconnected. Android system services also reported timeouts; this does not establish a defect or specific exit cause on a real handset.
- No credentials or OTPs were entered. Signed-in classes, media, progress and payments in the reference package remain unverified. Failures were not worked around by editing, re-signing or instrumenting the APK. The Android timestamps, status indicators and notification permission sheet in the two runtime images belong to the virtual device, not to the web app.

`artifacts/apk-check.json` contains the measured SHA-256 values, REA evidence IDs and a separate runtime section. The screenshots download includes the original emulator PNGs as `reference-splash.png` and `reference-permission.png`.

## Reproduce file checks

Use a separate checkout at the indicated commit as `REFERENCE_CHECKOUT`. Do not copy the new app over that checkout first. The checker verifies its input files against the commit. Use Python 3.10+, Git, a full JDK 17, Node 22.23.4, [REA 7.2.0](https://github.com/morluto/rea), [Apktool 3.0.3](https://github.com/iBotPeaches/Apktool/releases/tag/v3.0.3), and Android SDK build tools 36.0.0. Put `rea`, `apksigner`, `aapt`, and `zipalign` on PATH. Set `REA_APKTOOL_COMMAND` to the absolute path to the Apktool launcher. Set `REA_JADX_MCP_JAR` to the [jadx-headless-mcp 0.8.0 all JAR](https://github.com/1013503897/jadx-headless-mcp/releases/tag/v0.8.0) after verifying the pinned SHA-256 `4b9a01c23845c123c217840182d2b5f2c26a7ca20dec3d08810b310fc80a2372`.

From the extracted source directory containing `allenc/`:

```sh
rea doctor --provider jadx
rea inspect-apktool-client
curl --fail --silent --show-error https://allen.in/.well-known/assetlinks.json -o links.json
python3 allenc/tools/check-reference.py "$REFERENCE_CHECKOUT" --links links.json --include-local > checked.json
python3 allenc/tests/reference-set.py
python3 allenc/tools/verify-ui.py --apk "$REFERENCE_CHECKOUT/base.zip" --bundle allenc/apk/ALLEN-1.2-debug.apk --bundle allenc/apk/ALLEN-1.2-preview.apk --strict
```

`check-reference.py` uses temporary files, `rea decode-android-resources` on each APK, `rea inspect-android-package` on the base, and read-only SDK verification commands. It never launches an app. A successful run means the observations were collected. Check `appLinks.result` separately: it deliberately reports a signer mismatch rather than discarding the rest of the evidence. REA evidence IDs can differ on a rerun because temporary paths and the environment change; compare the actual digest and facts. No account, auth token, full manifest, or decompiled source is needed. Android installation and launch observations are separate from the checker.
