"""Artwork for the blueprint screens.
 usage: extract-blueprint-art.py <apk composeResources dir> <blueprint dir>
 Icons and the Allie mascot come from the APK. Illustrations the real app downloads at runtime
 are cut from the owner's 720x1596 reference screenshots; flat backgrounds become transparent."""
import sys, os, re, glob
import xml.etree.ElementTree as ET
from PIL import Image, ImageDraw, ImageFilter
res, bp = sys.argv[1:3]
here = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'assets')
extra, art = os.path.join(here, 'extra'), os.path.join(here, 'art'); os.makedirs(art, exist_ok=True)
draw = os.path.join(res, 'digital.allen.designsystem.generated.resources', 'drawable')
A = '{http://schemas.android.com/apk/res/android}'
def svg(name):
    r = ET.parse(os.path.join(draw, name + '.xml')).getroot(); out = []
    def walk(n, d=0):
        for p in n:
            if p.tag == 'group':
                walk(p)
            elif p.tag == 'path':
                g = lambda k, df=None: p.get(A + k, df)
                fill = g('fillColor', '#00000000'); st = g('strokeColor')
                solid = lambda c: c and not re.match(r'#00[0-9a-fA-F]{6}$', c)
                at = [f'd="{g("pathData")}"', f'fill="{"#000" if solid(fill) or p.find("{http://schemas.android.com/aapt}attr") is not None else "none"}"']
                if g('fillType') == 'evenOdd': at.append('fill-rule="evenodd"')
                if solid(st): at += ['stroke="#000"', f'stroke-width="{g("strokeWidth", "1")}"', f'stroke-linecap="{g("strokeLineCap", "butt")}"', f'stroke-linejoin="{g("strokeLineJoin", "miter")}"']
                out.append('<path ' + ' '.join(at) + '/>')
    walk(r)
    open(os.path.join(extra, name + '.svg'), 'w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {r.get(A+"viewportWidth")} {r.get(A+"viewportHeight")}">{"".join(out)}</svg>')
for n in '''ic_camera_filled ic_camera ic_mic ic_detailed_mode ic_short_mode ic_thumbsup ic_thumbsup_selected ic_thumbsdown
 ic_thumbsdown_selected ic_volume ic_volume_high ic_view_syllabus ic_copyright ic_privacy_policy ic_call ic_search ic_search_normal ic_chevron_down
 ic_arrow_up ic_major_test_outlined ic_subject_outlined ic_note ic_three_dots_filed ic_faqs ic_message ic_chats ic_logout'''.split():
    try: svg(n)
    except Exception as e: print('icon skipped', n, e)
for src, dst in [('allie', 'allie'), ('ic_allie_avatar', 'allie-avatar'), ('ic_allie_ai', 'allie-ai')]:
    m = Image.open(os.path.join(draw, src + '.png')).convert('RGBA'); print(src, m.size); m.thumbnail((420, 420), Image.LANCZOS); m.save(os.path.join(art, dst + '.png'))
P = {'H': '01_home_tab', 'C': '03_study_tab_and_chapters', 'T': '05_tests_and_result_analytics', 'B': '06_break_wellbeing_and_mentorship', 'N': '07_profile_personal_noticeboard_settings'}
def ref(k): return Image.open(glob.glob(f'{bp}/{P[k[0]]}/images/{k[1:]}_*.png')[0]).convert('RGB')
def crop(k, box, name, r=0, q=90):
    m = ref(k).crop(box)
    if r:
        S = 4; a = Image.new('L', (m.width*S, m.height*S)); ImageDraw.Draw(a).rounded_rectangle((0, 0, m.width*S-1, m.height*S-1), r*S, fill=255)
        m.putalpha(a.resize(m.size, Image.LANCZOS)); m.save(os.path.join(art, name + '.webp'), quality=q)
    else: m.save(os.path.join(art, name + '.webp'), quality=q)
def key(k, box, name, lo=14, hi=46, bg=None):
    """Remove a flat background; un-premultiply so edges carry no dark fringe."""
    m = ref(k).crop(box); bg = bg or m.getpixel((1, 1)); px = m.load(); o = Image.new('RGBA', m.size); q = o.load()
    for y in range(m.height):
        for x in range(m.width):
            c = px[x, y]; d = max(abs(c[i]-bg[i]) for i in range(3)); a = min(1, max(0, (d-lo)/(hi-lo)))
            if a: q[x, y] = tuple(min(255, max(0, round((c[i]-bg[i]*(1-a))/a))) for i in range(3)) + (round(a*255),)
    o.save(os.path.join(art, name + '.webp'), quality=92); return o
if __name__ == '__main__':
    exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'blueprint-crops.txt')).read())
