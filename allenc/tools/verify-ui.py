#!/usr/bin/env python3
"""Check actual APK data, not guessed brand colors or string similarity.
Run from the repo root with --apk base.zip (or a bare base.apk). Optional
--bundle checks the new standalone APK. Screens and interactions are verified
separately with capture-screens.js, verify-flows.js and verify-apk.js.
"""
import argparse
import io
from pathlib import Path
import runpy
import struct
import zipfile

APP = Path(__file__).resolve().parents[1]
ROOT = APP.parent
WEB = APP / 'public'


def original(file):
    if file.suffix.lower() == '.apk':
        return zipfile.ZipFile(file)
    with zipfile.ZipFile(file) as archive:
        name = next(name for name in archive.namelist() if Path(name).name == 'base.apk')
        return zipfile.ZipFile(io.BytesIO(archive.read(name)))


def check_apk(file, issues):
    vectors = runpy.run_path(str(APP/'tools/extract-ui-assets.py'))
    targets = [(WEB/'assets/ui'/f'{name}.svg', key) for name, key in vectors['ASSETS'].items()]
    targets += [(WEB/'assets/extra'/f'{key}.svg',key) for key in vectors['EXTRA']]
    verified = 0
    with original(file) as apk:
        for local, key in targets:
            choices = [n for n in apk.namelist() if n.startswith('assets/composeResources/') and n.endswith('/drawable/'+key+'.xml')]
            if not local.exists() or not any(vectors['convert'](io.BytesIO(apk.read(n))) == local.read_text() for n in choices):
                issues.append('Vector mismatch: '+local.name)
            else:
                verified += 1
        fonts = list((WEB/'assets/fonts').glob('*.ttf'))
        if len(fonts) < 4:
            issues.append('Missing Jakarta weights')
        for font in fonts:
            if not any(apk.read(n) == font.read_bytes() for n in apk.namelist() if n.endswith('/'+font.name)):
                issues.append('Font mismatch: '+font.name)
    print('Verified original vectors:',verified,'of',len(targets),'· checked font files:',len(fonts))


def check_bundle(file, issues):
    with zipfile.ZipFile(file) as apk:
        files = [(f,'assets/www/'+f.relative_to(WEB).as_posix()) for f in WEB.rglob('*') if f.is_file() and f.suffix != '.map']
        files.append((APP/'lib/schema.sql','assets/schema.sql'))
        for local,key in files:
            if key not in apk.namelist() or apk.read(key) != local.read_bytes():
                issues.append('Stale or missing asset in '+file.name+': '+key)
        print('Checked',len(files),'bundled assets including the SQLite schema:',file.name)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apk',type=Path)
    parser.add_argument('--bundle',action='append',default=[],type=Path)
    parser.add_argument('--screens',type=Path)
    parser.add_argument('--strict',action='store_true')
    args=parser.parse_args()
    issues=[]
    apk=args.apk or next((ROOT / i for i in ['base.apk','base.zip'] if (ROOT / i).exists()),None)
    if apk:
        check_apk(apk, issues)
    elif not args.bundle:
        parser.error('Supply --apk or --bundle')
    for bundle in args.bundle:
        check_bundle(bundle,issues)
    if args.screens:
        for name in ['home','planner','class-detail','profile','profile-light']:
            f=args.screens/(name+'.png')
            if not f.exists():
                issues.append('Missing capture: '+name)
            else:
                width,height=struct.unpack('>II', f.read_bytes()[16:24])
                if width != 390 or height != 844:
                    issues.append('Unexpected viewport: '+name)
        print('Checked mobile PNG capture dimensions (not a pixel-equality claim)')
    for issue in issues:
        print(issue)
    if issues and args.strict:
        raise SystemExit(1)
    if not issues:
        print('PASS: all requested asset checks')


if __name__=='__main__':
    main()
