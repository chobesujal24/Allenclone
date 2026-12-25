#!/usr/bin/env python3
"""
Extract branding + UI vectors from the Android build so the web app uses the
same logo, navigation icons and glyphs as the original APK.

    python3 tools/extract-ui-assets.py /path/to/extracted-apk-root

Output: public/assets/ui/*.svg
  * allen-wordmark.svg   the ALLEN wordmark (54x16 viewport)
  * nav-*.svg            the app's own tab icons
  * ui-*.svg             search / bell / back / play / clock / pdf / check …

Black or white fills become `currentColor` so the UI can tint them.
"""
import os
import re
import sys
import xml.etree.ElementTree as ET

NS = "{http://schemas.android.com/apk/res/android}"

# output name -> source drawable (any of the search roots)
ASSETS = {
    "allen-wordmark": "ic_allen_text_logo",
    "nav-learn": "ic_learn",
    "nav-courses": "ic_course_selected",
    "nav-book": "ic_book",
    "nav-tests": "ic_test_mode",
    "nav-doubts": "ic_doubt",
    "nav-profile": "ic_profile_selected",
    "ui-search": "ic_search_normal",
    "ui-bell": "ic_notification",
    "ui-back": "ic_arrow_left",
    "ui-clock": "ic_clock",
    "ui-calendar": "ic_calendar_outline",
    "ui-pdf": "ic_pdf",
    "ui-download": "ic_download",
    "ui-check": "ic_check",
    "ui-play": "ic_play",
    "ui-filter": "ic_filter",
    "ui-close": "ic_close",
    "ui-bookmark": "ic_bookmark",
}


def colour(value, fallback=None):
    """Android #AARRGGBB -> CSS. White/black tint with currentColor, alpha 0 is none."""
    if not value:
        return fallback
    v = value.strip()
    if v.startswith("#") and len(v) == 9:
        alpha, rgb = v[1:3].lower(), v[3:]
        if alpha == "00":
            return "none"
        if alpha == "ff":
            v = "#" + rgb
        else:
            return "rgba(%d,%d,%d,%.3f)" % (
                int(rgb[0:2], 16), int(rgb[2:4], 16), int(rgb[4:6], 16), int(alpha, 16) / 255.0
            )
    if v.lower() in ("#ffffff", "#ffffffff", "#000000", "#000000ff", "#fff", "#000"):
        return "currentColor"
    return v


def convert(xml_path):
    root = ET.parse(xml_path).getroot()
    vw = root.get(NS + "viewportWidth") or "24"
    vh = root.get(NS + "viewportHeight") or "24"
    parts = []
    for el in root.iter():
        tag = el.tag.split("}")[-1]
        if tag != "path":
            continue
        d = el.get(NS + "pathData")
        if not d:
            continue
        d = re.sub(r"\s+", " ", d.strip())
        attrs = ['d="%s"' % d]
        fill = colour(el.get(NS + "fillColor"))
        stroke = colour(el.get(NS + "strokeColor"))
        attrs.append('fill="%s"' % fill if fill else 'fill="none"')
        if stroke:
            attrs.append('stroke="%s"' % stroke)
            attrs.append('stroke-width="%s"' % (el.get(NS + "strokeWidth") or "1.5"))
            cap = el.get(NS + "strokeLineCap")
            join = el.get(NS + "strokeLineJoin")
            if cap:
                attrs.append('stroke-linecap="%s"' % cap.lower())
            if join:
                attrs.append('stroke-linejoin="%s"' % join.lower())
        if el.get(NS + "fillType") == "evenOdd":
            attrs.append('fill-rule="evenodd"')
        fa = el.get(NS + "fillAlpha")
        if fa and fa != "1":
            attrs.append('fill-opacity="%s"' % fa)
        parts.append("  <path %s/>" % " ".join(attrs))
    if not parts:
        return None
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %s %s" fill="none" aria-hidden="true">\n%s\n</svg>\n'
        % (vw, vh, "\n".join(parts))
    )


def main():
    if len(sys.argv) < 2:
        print(__doc__)
        return 1
    apk_root = sys.argv[1]
    out_dir = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "public", "assets", "ui")
    os.makedirs(out_dir, exist_ok=True)

    index = {}
    for base in (os.path.join(apk_root, "assets", "composeResources"), os.path.join(apk_root, "res")):
        if not os.path.isdir(base):
            continue
        for dirpath, _dirnames, filenames in os.walk(base):
            for fn in filenames:
                if fn.endswith(".xml"):
                    index.setdefault(os.path.splitext(fn)[0], os.path.join(dirpath, fn))

    made = 0
    for name, source in ASSETS.items():
        path = index.get(source)
        if not path:
            print("missing source: %s (%s)" % (source, name))
            continue
        svg = convert(path)
        if not svg:
            print("no vector paths in %s" % source)
            continue
        with open(os.path.join(out_dir, name + ".svg"), "w", encoding="utf-8") as fh:
            fh.write(svg)
        made += 1
    print("wrote %d svg files to %s" % (made, out_dir))
    return 0


if __name__ == "__main__":
    sys.exit(main())
