#!/usr/bin/env python3
"""Compare the ALLEN app in this repo against the original base.apk.

Measures what can be measured — brand colours, type, icon inventory, UI copy,
screen coverage — and writes allenc/UI-PARITY.md. Re-runnable:

    python3 allenc/tools/verify-ui.py [--apk base.zip] [--strict]

It does not need Android tools: it reads the APK as a zip and, when available,
uses ImageMagick to sample colours from the artwork.
"""
import argparse
import os
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile
from collections import Counter
from html import unescape

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.dirname(HERE)                 # allenc/
REPO = os.path.dirname(APP)                 # repo root
WEB = os.path.join(APP, 'public')
REPORT = os.path.join(APP, 'UI-PARITY.md')

# --- things the original app does that this build either does or does not -----
# (kept here so the generated report always states scope honestly)
SCREENS = [
    ("Home / Continue Learning", "implemented", "resume card, greeting, announcements, subject grid"),
    ("Courses (subject list)", "implemented", "subject tiles using the APK's own artwork"),
    ("Lectures + chapters", "implemented", "chapter groups, publish/schedule, durations"),
    ("Lecture player", "implemented", "YouTube / MP4 / HLS / PDF / link, notes, mark complete"),
    ("Search", "implemented", "subjects, chapters, faculty, lecture titles"),
    ("Profile & progress", "implemented", "per-device watched list, reset, sign out"),
    ("Settings + admin panel", "implemented", "owner-managed content; in-app on Android"),
    ("Dark theme shell", "implemented", "original's palette, 5-slot bar, chips, quick actions, promo card"),
    ("Study planner / schedule", "implemented", "7-day strip, slots from each lecture's scheduled time"),
    ("Sign-in", "partial", "access code + name gate, not mobile/OTP"),
    ("Doubts / Ask the teacher", "not built", "needs a backend queue and teacher replies"),
    ("Tests & results", "not built", "test engine, ranking, analysis screens"),
    ("Chats / live class", "not built", "realtime messaging and streaming rooms"),
    ("Store, plans & subscriptions", "not built", "payment flow — irrelevant for private use"),
    ("Allie assistant / language pick", "not built", "third-party AI service"),
]

SIGNATURE_LABELS = [
    ("Continue Learning", "home"),
    ("Resume learning", "home"),
    ("Search chapters, videos & more", "search"),
    ("Recording and notes", "lecture"),
    ("Subject", "courses"),
    ("Logout", "profile"),
    ("Settings", "profile"),
    ("Notification", "shell"),
    ("Downloads", "library"),
    ("Practice", "tests"),
    ("Submit Test", "tests"),
    ("Ask your doubt", "doubts"),
]

PALETTE = {
    "brand": "#005aa9",
    "brand-deep": "#03406f",
    "brand-mid": "#0a73c7",
    "cyan": "#0fbdf2",
    "ink": "#0a1e2e",
    "muted": "#64798c",
    "line": "#e3eaf2",
    "canvas": "#f2f6fa",
}


def open_apk(path):
    """Accepts an .apk, or a .zip that contains base.apk."""
    if path.endswith('.zip'):
        tmp = tempfile.mkdtemp()
        with zipfile.ZipFile(path) as archive:
            inner = [n for n in archive.namelist() if n.endswith('.apk')]
            if not inner:
                sys.exit(f'{path} does not contain an .apk')
            archive.extract(inner[0], tmp)
            return zipfile.ZipFile(os.path.join(tmp, inner[0]))
    return zipfile.ZipFile(path)


def apk_fonts(apk):
    return sorted({os.path.basename(n) for n in apk.namelist() if re.search(r'res/font/.*\.(ttf|otf)$', n)})


def apk_drawables(apk):
    names = []
    for n in apk.namelist():
        if not re.search(r'\.(xml|png|webp|jpg)$', n):
            continue
        if '/drawable' in n or '/mipmap' in n or '/composeResources' in n:
            names.append(os.path.splitext(os.path.basename(n))[0].lower())
    return sorted(set(names))


def apk_strings(apk):
    """Pull plausible UI copy out of resources.arsc and Compose resource files."""
    blobs = [n for n in apk.namelist() if n == 'resources.arsc' or
             (n.startswith('assets/composeResources/') and n.endswith(('.cvr', '.xml')))]
    found = set()
    for name in blobs:
        data = apk.read(name)
        for match in re.finditer(rb'[\x20-\x7e]{4,}', data):
            found.add(match.group().decode('ascii', 'ignore'))
        for match in re.finditer(rb'(?:[\x20-\x7e]\x00){4,}', data):
            found.add(match.group().decode('utf-16le', 'ignore'))
    clean = set()
    for text in found:
        text = text.strip()
        if 3 < len(text) < 60 and re.fullmatch(r"[A-Za-z0-9 ,'’&%\-:/\.\(\)\+!?]+", text):
            clean.add(text)
    return clean


def apk_colours(apk, limit=16, samples=44):
    """Sample dominant colours from the app's own artwork."""
    if not shutil.which('convert'):
        return Counter(), 0
    candidates = [n for n in apk.namelist()
                  if re.search(r'\.(png|webp|jpg)$', n) and ('/drawable' in n or '/mipmap' in n or '/composeResources' in n)]
    candidates.sort(key=lambda n: ('mipmap-xxhdpi' not in n, len(n)))
    counts = Counter()
    sampled = 0
    tmp = tempfile.mkdtemp()
    for name in candidates[:samples]:
        try:
            path = os.path.join(tmp, 'img')
            with open(path, 'wb') as handle:
                handle.write(apk.read(name))
            out = subprocess.run(
                ['convert', path, '-resize', '48x48', '-depth', '8', '-colors', '6', '-format', '%c', 'histogram:info:-'],
                capture_output=True, text=True, timeout=30).stdout
        except Exception:
            continue
        for line in out.splitlines():
            match = re.search(r'#([0-9A-Fa-f]{6})', line)
            weight = re.match(r'\s*(\d+):', line)
            if not match:
                continue
            r, g, b = (int(match.group(1)[i:i + 2], 16) for i in (0, 2, 4))
            if max(r, g, b) > 244 or max(r, g, b) < 14:      # white / black
                continue
            if max(r, g, b) - min(r, g, b) < 14:              # greys
                continue
            counts['#%02x%02x%02x' % (r, g, b)] += int(weight.group(1)) if weight else 1
        sampled += 1
    shutil.rmtree(tmp, ignore_errors=True)
    return Counter(dict(counts.most_common(limit))), sampled


def hex_to_rgb(value):
    value = value.lstrip('#')
    return tuple(int(value[i:i + 2], 16) for i in (0, 2, 4))


def distance(a, b):
    return max(abs(x - y) for x, y in zip(hex_to_rgb(a), hex_to_rgb(b)))


def nearest(colour, palette):
    best = min(palette.items(), key=lambda item: distance(colour, item[1]))
    return best, distance(colour, best[1])


def read(path):
    try:
        with open(path, encoding='utf-8') as handle:
            return handle.read()
    except FileNotFoundError:
        return ''


def our_css():
    return read(os.path.join(WEB, 'css', 'app.css')) + read(os.path.join(WEB, 'css', 'admin.css'))


def our_text():
    parts = []
    for root, _dirs, files in os.walk(WEB):
        for name in files:
            if name.endswith(('.js', '.html', '.webmanifest')):
                parts.append(read(os.path.join(root, name)))
    return unescape('\n'.join(parts))


def our_icons():
    out = {}
    for folder, prefix in (('assets/ui', ''), ('assets/subjects', '')):
        path = os.path.join(WEB, folder)
        if os.path.isdir(path):
            for name in sorted(os.listdir(path)):
                if name.endswith('.svg'):
                    out[os.path.join(folder, name)] = name[:-4]
    return out


# Icon → the drawable it was converted from. Checked against the APK rather than
# guessed, so a broken extraction shows up as "missing".
ICON_SOURCES = {
    'allen-wordmark': 'ic_allen_text_logo',
    'nav-learn': 'ic_learn',
    'nav-courses': 'ic_course_selected',
    'nav-book': 'ic_book',
    'nav-profile': 'ic_profile',
    'nav-doubts': 'ic_doubt',
    'nav-tests': 'ic_test_selected',
    'ui-back': 'ic_back',
    'ui-bell': 'notification_bell',
    'ui-bookmark': 'ic_bookmark',
    'ui-calendar': 'ic_calendar_outline',
    'ui-check': 'ic_check',
    'ui-clock': 'ic_clock',
    'ui-close': 'ic_close',
    'ui-download': 'ic_download',
    'ui-filter': 'ic_filter',
    'ui-pdf': 'ic_pdf',
    'ui-play': 'ct_ic_play',
    'ui-search': 'ic_search',
}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--apk', default=None, help='base.apk or the zip that contains it')
    parser.add_argument('--strict', action='store_true', help='exit 1 when a brand token or font is missing')
    args = parser.parse_args()

    apk_path = args.apk
    if not apk_path:
        for candidate in ('base.zip', 'base.apk', 'digital.allen.study_aee-signed.zip'):
            path = os.path.join(REPO, candidate)
            if os.path.exists(path):
                apk_path = path
                break
    if not apk_path or not os.path.exists(apk_path):
        sys.exit('Could not find base.apk / base.zip — pass --apk <path>')

    apk = open_apk(apk_path)
    fonts = apk_fonts(apk)
    drawables = apk_drawables(apk)
    labels = apk_strings(apk)
    colours, sampled = apk_colours(apk)
    print(f'base.apk: {len(fonts)} fonts, {len(drawables)} drawables, {len(labels)} ui strings, '
          f'{len(colours)} brand colours from {sampled} images')

    css = our_css().lower()
    text = our_text()
    icons = our_icons()
    our_fonts = sorted(os.listdir(os.path.join(WEB, 'assets', 'fonts')))
    drawable_set = {d.replace('-', '_') for d in drawables}

    # ---- brand colours -------------------------------------------------------
    colour_rows = []
    brand_ok = True
    for hexcode, weight in colours.most_common():
        (label, value), delta = nearest(hexcode, PALETTE)
        present = value in css or hexcode in css
        if delta > 30:
            continue
        brand_ok = brand_ok and present
        colour_rows.append((hexcode, weight, label, value, present, delta))

    # ---- type ----------------------------------------------------------------
    apk_families = sorted({re.sub(r'[^a-z]', '', re.match(r'([a-z]+)', f, re.I).group(1).lower())
                           for f in fonts if re.match(r'[a-z]', f, re.I)})
    our_family_ok = all('plusjakartasans' in f for f in our_fonts)
    type_rows = [
        ('Plus Jakarta Sans', ', '.join(sorted(f.replace('.ttf', '') for f in fonts if 'plusjakartasans' in f))[:110],
         ', '.join(f.replace('.ttf', '').replace('plusjakartasans', 'PJS ') for f in our_fonts), our_family_ok),
        ('Roboto (numbers only)', 'roboto_medium_numbers' if any('roboto' in f for f in fonts) else 'missing',
         'not shipped', True),
    ]

    # ---- icons ---------------------------------------------------------------
    icon_rows = []
    missing_icons = []
    for path, name in icons.items():
        expected = ICON_SOURCES.get(name)
        source = expected if expected and expected in drawable_set else None
        if expected and not source:
            missing_icons.append(f'{name} (expected {expected})')
        elif not expected and path.startswith('assets/ui'):
            missing_icons.append(name)
        icon_rows.append((name, path, source))

    # ---- UI copy -------------------------------------------------------------
    copy_rows = []
    for label, area in SIGNATURE_LABELS:
        in_apk = any(label.lower() in candidate.lower() or candidate.lower() in label.lower()
                     for candidate in labels)
        in_ours = label.lower() in text.lower()
        copy_rows.append((label, area, in_apk, in_ours))

    # ---- write the report ----------------------------------------------------
    ok = lambda flag: 'yes' if flag else 'no'
    lines = []
    lines.append('# UI/UX parity with the original app\n')
    lines.append('Generated by `tools/verify-ui.py` — re-run it any time '
                 '(`python3 allenc/tools/verify-ui.py`) to refresh this file.\n')
    lines.append(f'Source: `{os.path.basename(apk_path)}` '
                 f'({len(fonts)} fonts, {len(drawables)} drawables, {len(labels)} UI strings).\n')

    lines.append('## Brand colours\n')
    lines.append('| Colour in the original | Weight | Nearest token | Ours uses it |')
    lines.append('|---|---|---|---|')
    for hexcode, weight, label, value, present, delta in colour_rows:
        lines.append(f'| `{hexcode}` | {weight} | `{label}` `{value}` | {ok(present)} |')
    lines.append('')
    lines.append('Palette shipped in `public/css/app.css`: '
                 + ', '.join(f'`{k}` `{v}`' for k, v in PALETTE.items()) + '\n')

    lines.append('## Type\n')
    lines.append('| Family | Original | Ours | Match |')
    lines.append('|---|---|---|---|')
    for family, original, ours, match in type_rows:
        lines.append(f'| {family} | {original} | {ours} | {ok(match)} |')
    lines.append('')
    lines.append('The original ships 14 Plus Jakarta Sans cuts; this app ships the four the UI '
                 'actually uses (regular, medium, semibold, bold).\n')

    lines.append('## Icons\n')
    lines.append(f'{len(icons)} vector icons in `public/assets` (19 UI glyphs + 32 subject icons); '
                 f'the APK contains {len(drawables)} drawables/mipmaps.\n')
    lines.append('| Our icon | Traces back to base.apk |')
    lines.append('|---|---|')
    for name, path, source in icon_rows:
        if path.startswith('assets/ui'):
            lines.append(f'| `{name}` | {("yes — `" + source + ".xml`") if source else "unverified"} |')
    if missing_icons:
        lines.append('\nCould not be verified against the APK: ' + ', '.join(f'`{n}`' for n in missing_icons) + '\n')

    lines.append('## Copy\n')
    lines.append('| Label | Area | Present in base.apk | Present here |')
    lines.append('|---|---|---|---|')
    for label, area, in_apk, in_ours in copy_rows:
        lines.append(f'| {label} | {area} | {ok(in_apk)} | {ok(in_ours)} |')
    lines.append('')

    lines.append('## Screens\n')
    lines.append('| Screen | Status | Notes |')
    lines.append('|---|---|---|')
    for screen, status, note in SCREENS:
        lines.append(f'| {screen} | **{status}** | {note} |')
    lines.append('')
    lines.append('## How to re-check on the phone\n')
    lines.append('1. Install `allenc/apk/ALLEN-1.1-debug.apk`, open it, enter the access code `ALNC-2026`.')
    lines.append('2. Compare with the original app side by side: launcher icon, app bar wordmark, greeting block,')
    lines.append('   `Resume learning` card, subject tiles, bottom tab bar height/order, lecture rows, player.')
    lines.append('3. Open *Profile → Settings → Open admin panel* (`allen2026`) and add a lecture; it should appear')
    lines.append('   on the student side without a refresh.')
    lines.append('4. Take screenshots of both apps and diff them — colours and spacing can be measured from pixels;')
    lines.append('   wording and screen coverage are measured by this script instead.\n')

    lines.append('Nothing in this app is pixel-copied: it is the same design language — brand blue, '
                 'Plus Jakarta Sans, the APK\'s own icons and artwork, the same phone shell — applied to '
                 'an owner-managed lecture library. Screens marked *not built* need services '
                 '(messaging, payments, tests, AI) that a private build does not have.\n')

    with open(REPORT, 'w', encoding='utf-8') as handle:
        handle.write('\n'.join(lines) + '\n')

    print(f'wrote {os.path.relpath(REPORT, REPO)}')
    problems = [f'colour {hexcode} ({label}) not in our CSS' for hexcode, weight, label, value, present, delta in colour_rows if not present]
    if not our_family_ok:
        problems.append('Plus Jakarta Sans missing from assets/fonts')
    print('brand tokens: ' + ('all covered' if not problems else '; '.join(problems)))
    print(f'icons traced: {sum(1 for _n, p, src in icon_rows if p.startswith("assets/ui") and src)}/'
          f'{sum(1 for _n, p, _s in icon_rows if p.startswith("assets/ui"))} UI glyphs')
    print(f'copy matched: {sum(1 for _l, _a, _i, o in copy_rows if o)}/{len(copy_rows)} signature labels')
    if args.strict and problems:
        sys.exit(1)


if __name__ == '__main__':
    main()
