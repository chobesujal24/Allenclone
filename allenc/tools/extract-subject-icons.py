#!/usr/bin/env python3
"""
Extract the subject icons from an Android build and convert them to plain SVG.

Usage:
    python3 tools/extract-subject-icons.py /path/to/extracted-apk-root

The Android app ships its subject artwork as VectorDrawable XML (single- and
multi-path vectors, 24x24 viewport).  Browsers understand SVG, and the path
data is identical, so the conversion is lossless apart from:
  * white fills/strokes become `currentColor`, so the UI can tint an icon to
    the colour of the tile it sits on (same as the app's tinting);
  * the 24dp box is kept and the SVG inherits `width/height` from CSS.

Output: public/assets/subjects/<name>.svg  (filled)  and
        public/assets/subjects/<name>-outline.svg  (stroke variants).
"""
import os
import re
import sys
import xml.etree.ElementTree as ET

NS = "{http://schemas.android.com/apk/res/android}"

ICONS = {
    # output name: (filled source, stroke source)
    "physics": ("ic_physics_filled", "ic_physics_stroke"),
    "chemistry": ("ic_chemistry_filled", "ic_chemistry_stroke"),
    "maths": ("ic_maths_filled", "ic_maths_stroke"),
    "biology": ("ic_biology_filled", "ic_biology_stroke"),
    "botany": ("ic_botany_filled", "ic_botany_stroke"),
    "zoology": ("ic_zoology_filled", "ic_zoology_stroke"),
    "english": ("ic_english_filled", "ic_english_stroke"),
    "hindi-english": ("ic_hindi_english_filled", "ic_hindi_english_stroke"),
    "physical-science": ("ic_physical_science_filled", "ic_physical_science_stroke"),
    "social-science": ("ic_social_science_filled", "ic_social_science_stroke"),
    "computer-science": ("ic_computer_science_filled", "ic_computer_science_stroke"),
    "life-science": ("ic_life_science_filled", "ic_life_science_stroke"),
    "physical-chemistry": ("ic_physical_chemistry_filled", "ic_physical_chemistry_stroke"),
    "organic-chemistry": ("ic_organic_chemistry_filled", "ic_organic_chemistry_stroke"),
    "inorganic-chemistry": ("ic_inorganic_chemistry_filled", "ic_inorganic_chemistry_stroke"),
    "general": ("ic_subject_all_filled", "ic_subject_all_stroke"),
}


def colour(value, fallback=None):
    """Map an Android colour to a CSS colour, white -> currentColor."""
    if not value:
        return fallback
    v = value.strip()
    if v.lower() in ("#ffffff", "#fff", "white"):
        return "currentColor"
    if v.startswith("#") and len(v) == 9:  # #AARRGGBB
        alpha, rgb = v[1:3].lower(), v[3:]
        if alpha == "00":
            return "none"
        if alpha == "ff":
            return "#" + rgb
        return "rgba(%d,%d,%d,%.3f)" % (
            int(rgb[0:2], 16), int(rgb[2:4], 16), int(rgb[4:6], 16), int(alpha, 16) / 255.0
        )
    return v


def convert(xml_path):
    root = ET.parse(xml_path).getroot()
    vw = root.get(NS + "viewportWidth") or "24"
    vh = root.get(NS + "viewportHeight") or "24"
    paths = []
    for el in root.iter():
        tag = el.tag.split("}")[-1]
        if tag == "group":
            tx = el.get(NS + "translateX") or "0"
            ty = el.get(NS + "translateY") or "0"
            if float(tx) or float(ty):
                raise SystemExit("group translate not handled: %s" % xml_path)
        if tag != "path":
            continue
        d = el.get(NS + "pathData")
        if not d:
            continue
        d = re.sub(r"\s+", " ", d.strip())
        attrs = ['d="%s"' % d]
        fill = colour(el.get(NS + "fillColor"), None)
        stroke = colour(el.get(NS + "strokeColor"), None)
        if fill:
            attrs.append('fill="%s"' % fill)
        else:
            attrs.append('fill="none"')
        if stroke:
            attrs.append('stroke="%s"' % stroke)
            attrs.append('stroke-width="%s"' % (el.get(NS + "strokeWidth") or "1"))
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
        sa = el.get(NS + "strokeAlpha")
        if sa and sa != "1":
            attrs.append('stroke-opacity="%s"' % sa)
        paths.append("  <path %s/>" % " ".join(attrs))
    if not paths:
        return None
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %s %s" '
        'width="24" height="24" fill="none" aria-hidden="true">\n%s\n</svg>\n'
        % (vw, vh, "\n".join(paths))
    )


def main():
    if len(sys.argv) < 2:
        print(__doc__)
        return 1
    apk_root = sys.argv[1]
    out_dir = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                           "public", "assets", "subjects")
    os.makedirs(out_dir, exist_ok=True)
    search = [
        os.path.join(apk_root, "assets", "composeResources"),
        os.path.join(apk_root, "res"),
    ]
    index = {}
    for base in search:
        if not os.path.isdir(base):
            continue
        for dirpath, _dirnames, filenames in os.walk(base):
            for fn in filenames:
                if fn.endswith(".xml"):
                    index.setdefault(os.path.splitext(fn)[0], os.path.join(dirpath, fn))

    made = 0
    for name, (filled, outline) in ICONS.items():
        for src, suffix in ((filled, ""), (outline, "-outline")):
            path = index.get(src)
            if not path:
                print("missing: %s" % src)
                continue
            svg = convert(path)
            if not svg:
                print("no paths: %s" % src)
                continue
            dest = os.path.join(out_dir, name + suffix + ".svg")
            with open(dest, "w", encoding="utf-8") as fh:
                fh.write(svg)
            made += 1
    print("wrote %d svg files to %s" % (made, out_dir))
    return 0


if __name__ == "__main__":
    sys.exit(main())
