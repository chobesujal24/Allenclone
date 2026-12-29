# UI verification · 1.5

Checked against `allenclone_v15_animations_and_missed_screens.zip` and `allenclone_1to1_blueprint.zip` in Chromium at 390 × 844, dark and light.

| Blueprint section | Result |
| --- | --- |
| 01 Allie morph loop, My Doubts pill | 23.5 s loop: vortex, diamond, headphones, voice ribbons, skipping rope. The pill opens at 1.8 s, folds at 4.8 s and opens again while typing. |
| 02 Navigation | Spring on tap, Allie glow and lift, Break flips on its vertical axis. |
| 03 Custom Practice | New progress screen at `#/practice`. The question builder moved to `#/practice-set`. |
| 04 Story viewer | Eight stories, 5 s slides, hold to pause, tap to move, Back closes it. |
| 05 Slides, skeletons, class details | 260 ms push and pop, 115° shimmer, blueprint faculty and times. |

**Reference frames that differ from their file names.** `05_class_detail_physics_28dec.png`, `06_class_detail_maths_28dec.png` and `07_class_detail_chemistry_28dec.png` show the Home schedule, not Class Detail. `06_nav_break_active_smiley_star.png` and `07_nav_break_icon_3d_flip_midframe.png` show the Tests tab. Those parts follow the written spec and the earlier Class Detail capture.

**Artwork.** The 1.4 pictures were cropped from 720 px captures and looked soft on phones. They are redrawn at 3 to 4 times the display size. `tools/build-art.js` renders the icons. The physics track, atom, P-block cubes, missed-test student, referral and Break pictures are new illustrations in the same style, not copies.

**Lesson videos.** The three sample videos were MPEG-4 Part 2, which browsers cannot play. They are now H.264.

## Earlier measurements (1.2)

Compared to the four unique 1080 × 2392 dark app screenshots supplied with this request (Home, Study Planner, Offline Physics Class and Your Profile). The attached images are the reference, not embedded in the application. Profile contact examples are masked or illustrative. The app contains no simulated phone status bar. On Android and installed mobile browsers, the operating system supplies the clock, notifications and signal indicators; in a desktop browser the app simply starts at the top of the page.

## Measured layout

The high-resolution capture uses a 405 × 897 CSS viewport at 8/3 device scale. Values below are the rounded positions of selected visible boxes in physical pixels: left, top, width, height. The reference coordinates were read manually. This is a layout check, **not** an assertion that every pixel matches.

| Landmark | Reference | Browser capture |
| --- | --- | --- |
| What’s New | 410, 162, 260, 96 | 410, 162, 260, 96 |
| Course row | 0, 306, 1080, 106 | 0, 306, 1080, 106 |
| Quick Actions grid | 0, 604, 1080, 566 | 0, 603, 1080, 565 |
| Custom Practice | 29, 1241, 1022, 480 | 29, 1240, 1022, 480 |
| Split navigation | 0, 2238, 1080, 154 | 0, 2238, 1080, 154 |
| Week strip | 0, 414, 1080, 147 | 0, 414, 1080, 148 |
| First class slot | 38, 684, 1004, 172 | 38, 685, 1003, 173 |
| Offline class body | 0, 294, 1080, 355 | 0, 294, 1080, 356 |
| Class date | 886, 419, 156, 192 | 886, 420, 156, 192 |
| Profile card | 38, 338, 1004, 414 | 38, 338, 1003, 414 |
| Theme switch row | 38, 848, 1004, 153 | 38, 848, 1003, 154 |
| First profile row | 38, 1055, 1004, 141 | 38, 1054, 1003, 141 |

The regular run uses 390 × 844 and checks for page overflow, clipped labels, duplicate header bars and unintended navigation. Home, week selection, opening a class, returning to Profile, switching to light, reloading, then switching back are performed through actual controls. The Home card carousel is intentionally scrollable. The offline physics screen does **not** imply a recording exists. A second class with actual video and PDF exercises playback and resuming on reload.

## Assets

- The 4 Plus Jakarta Sans files were checked byte-for-byte against the APK. `tools/extract-ui-assets.py` maps 99 APK vectors to `assets/ui` and `assets/extra`, including `ic_allen_selected`, `ic_todo_selected`, `ic_doubt_v2_selected`, `ic_test_selected`, `ic_break_filled`, `ic_profile_placeholder`, `ic_streaming_bold`, `ic_video_play_bold` and both theme glyphs. The separate subject asset set is retained.
- The colored Quick Action illustrations, target banner, sample thumbnails and four missing line icons were reconstructed as local artwork from the reference, not copied as complete screenshots. These and platform font rasterization can differ from the source images.
- The Node edition, hosted preview and Android build read one set of student screens from `public/`. Gradle’s Sync task ships them under `assets/www` with the shared schema at `assets/schema.sql`.

## Reproducing the checks

From the repository root, with a reference archive and a built APK:

```sh
python3 allenc/tools/verify-ui.py --apk base.zip --bundle allenc/apk/ALLEN-1.2-debug.apk --screens screenshots --strict
```

A bare `base.apk` is also supported. `tools/verify-flows.js` uses a temporary SQLite installation by default and tests the remaining screens, admin login, an actual artwork upload, settings, exports, H.264 playback, and widths 320, 360, 390, 430, 768 and 1366. `tools/verify-apk.js` reads web files directly from the APK, uses Chromium with a simulated native bridge and the APK’s SQLite schema, and changes the port between page loads. The 390 × 798 screenshots from that test omit the operating system bar. They are **not** screenshots from an Android device. The packaged UI was also checked for a missing simulated status-bar element.

For device QA, install the side-by-side test package. Check the system-bar colors and cutouts on your hardware, import a large video, seek, background and resume, restart, and try exporting through the Android file picker. Do not remove an old installation to resolve a signing mismatch.
