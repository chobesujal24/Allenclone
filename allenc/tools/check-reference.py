#!/usr/bin/env python3
"""Read-only preflight for the two Allenclone reference ZIPs.

Requires Python 3.10+, Android build-tools >=35 (aapt, zipalign, apksigner),
REA 7.2.0, its approved JADX bridge and Apktool. The input directory is a
separate, pinned checkout. No app is installed, launched, modified or signed.

Run from the workspace root:
  python3 allenc/tools/check-reference.py /path/to/Allenclone --include-local

Only aggregate facts are printed, not the Android manifests or resource values.
Runtime observations must be recorded separately from this static report.
"""
from __future__ import annotations

import argparse
from collections import Counter
from hashlib import sha256
import json
from pathlib import Path, PurePosixPath
import re
import struct
import subprocess
import tempfile
from xml.etree import ElementTree as ET
from zipfile import ZipFile


ARCHIVES = {
    'base.zip': ['base.apk'],
    'digital.allen.study_aee-signed.zip': [
        'split_config.arm64_v8a.apk', 'split_config.en.apk', 'split_config.xxhdpi.apk',
    ],
}
NS = '{http://schemas.android.com/apk/res/android}'
MAX_SIZE = 512 * 1024 * 1024


def ensure(condition, message):
    if not condition:
        raise ValueError(message)


def run(*args, timeout=240):
    result = subprocess.run([str(a) for a in args], capture_output=True, text=True, timeout=timeout)
    if result.returncode:
        detail = result.stderr or result.stdout
        raise RuntimeError(f'{args[0]} failed ({result.returncode}): {detail[:460]}')
    return result.stdout


def digest(path):
    value = sha256()
    with path.open('rb') as file:
        for chunk in iter(lambda: file.read(1024 * 1024), b''):
            value.update(chunk)
    return value.hexdigest()


def file_facts(path):
    return {'file': path.name, 'bytes': path.stat().st_size, 'sha256': digest(path)}


def check_zip(path, archive):
    names = archive.namelist()
    ensure(len(set(names)) == len(names), f'{path.name}: duplicate entry')
    ensure(sum(i.file_size for i in archive.infolist()) <= MAX_SIZE, 'Uncompressed size exceeds check budget')
    for name in names:
        item = PurePosixPath(name)
        ensure(not item.is_absolute() and '..' not in item.parts and '\\' not in name, 'Unexpected archive name')
    bad = archive.testzip()
    ensure(bad is None, f'{path.name}: failed CRC, member {bad}')
    return {**file_facts(path), 'members': len(names), 'crc': 'pass'}


def read_rea(operation, path, sha):
    extra = ['--no-strings'] if operation == 'decode-android-resources' else []
    evidence = json.loads(run('rea', operation, path, *extra, '--detail', 'complete', '--json', '--no-retain'))
    ensure(evidence.get('subject', {}).get('identity', {}).get('sha256') == sha,
           f'{path.name}: REA digest differs from original')
    ensure(evidence.get('operation') == operation.replace('-', '_'), f'{path.name}: wrong REA evidence operation')
    return evidence['normalized_result'], {
        'operation': operation, 'provider': evidence['provider']['name'],
        'version': evidence['provider']['version'], 'evidenceId': evidence['evidence_id'],
        'sha256': sha,
    }


def check_native(archive):
    libraries = []
    for name in archive.namelist():
        if not name.startswith('lib/') or not name.endswith('.so'):
            continue
        data = archive.read(name)
        ensure(name.startswith('lib/arm64-v8a/'), 'Unexpected ABI in ARM64 split')
        ensure(data[:6] == b'\x7fELF\x02\x01' and struct.unpack_from('<H', data, 18)[0] == 183,
               f'{name}: not a 64-bit little-endian ARM shared object')
        offset = struct.unpack_from('<Q', data, 32)[0]
        step, count = struct.unpack_from('<HH', data, 54)
        ensure(step >= 56 and offset+count*step <= len(data), f'{name}: incomplete ELF header')
        segments = [struct.unpack_from('<II6Q', data, offset+i*step) for i in range(count)]
        loads = [s for s in segments if s[0] == 1]
        ensure(len(loads) and all(s[-1] >= 16384 and (s[2]-s[3]) % 16384 == 0 for s in loads),
               f'{name}: native load segments do not support 16 KiB alignment')
        libraries.append({'file': PurePosixPath(name).name, 'abi': 'arm64-v8a',
                          'minimumLoadAlignment': min(s[-1] for s in loads)})
    return libraries


def check_apk(path, role):
    with ZipFile(path) as archive:
        facts = check_zip(path, archive)
        ensure('AndroidManifest.xml' in archive.namelist(), f'{path.name}: no Android manifest')
        dex = [n for n in archive.namelist() if re.fullmatch(r'classes\d*\.dex', n)]
        for name in dex:
            data = archive.read(name)
            ensure(data.startswith(b'dex\n') and struct.unpack_from('<I', data, 32)[0] == len(data),
                   f'{name}: invalid DEX header or file length')
        libraries = check_native(archive)
    signed = run('apksigner', 'verify', '--verbose', '--print-certs', path)
    signers = re.findall(r'^Signer #\d+ certificate SHA-256 digest: ([\da-f]{64})$', signed, re.M)
    ensure(signers and 'Verifies' in signed, f'{path.name}: missing APK signature verification')
    schemes = re.findall(r'^Verified using (v[\d.]+) scheme .*?: true$', signed, re.M)
    run('zipalign','-c','-P','16','4',path)
    badging = run('aapt', 'dump', 'badging', path)
    pkg = dict(re.findall(r"(\w+)='([^']*)'", badging.splitlines()[0]))
    launcher = re.search(r"^launchable-activity: name='([^']+)'", badging, re.M)
    resource, evidence = read_rea('decode-android-resources', path, facts['sha256'])
    ensure(resource['coverage'] == 'complete', f'{path.name}: incomplete resource metadata')
    manifest = ET.fromstring(resource['manifest'])
    metadata = resource['metadata']
    ensure(pkg['name'] == manifest.get('package') == metadata['package_name'], 'Package mismatch between decoders')
    ensure(pkg['versionCode'] == str(metadata['version_code']), 'Version code mismatch between decoders')
    ensure(pkg.get('split') == manifest.get('split'), 'Configuration name mismatch')
    if role != 'split':
        ensure(bool(dex) and launcher is not None, f'{path.name}: missing launch activity or DEX')
        ensure(pkg['versionName'] == metadata['version_name'], 'Version mismatch between decoders')
    signer_dn = re.search(r'^Signer #1 certificate DN: (.+)$',signed,re.M)
    permission_count = len(manifest.findall('uses-permission'))
    def split_types(attr):
        return sorted(t for t in (manifest.get(NS+attr) or '').split(',') if t)
    result = {**facts, 'role': role, 'package':pkg['name'], 'versionCode':int(pkg['versionCode']),
              'versionName':metadata['version_name'], 'minSdk':int(metadata['min_sdk_version']),
              'targetSdk':int(metadata['target_sdk_version']) if metadata['target_sdk_version'] else None,
              'launcher':launcher[1] if launcher else None, 'split':pkg.get('split'),
              'requires':split_types('requiredSplitTypes'), 'provides':split_types('splitTypes'),
              'signerDN':signer_dn[1] if signer_dn else None, 'signerSha256':sorted(signers),
              'verifiedSchemes':schemes, 'signature':'pass', 'zipalign16KiB':'pass',
              'signatureWarnings':[s[9:] for s in signed.splitlines() if s.startswith('WARNING: ')],
              'dexFiles':len(dex), 'libraries':libraries, 'permissionsRequested':permission_count,
              'decodedFileCount':resource['decoded_file_count'], 'rea':[evidence]}
    if role == 'base':
        package, second = read_rea('inspect-android-package',path,facts['sha256'])
        for key in ['package_name','version_name','version_code']:
            ensure(str(package[key]) == str(metadata[key]), f'REA providers disagree on {key}')
        for key in ['min_sdk','target_sdk']:
            ensure(str(package[key]) == str(metadata[key+'_version']), f'REA providers disagree on {key}')
        ensure(len(package['permissions']) == permission_count, 'Permission count mismatch')
        ensure(package['manifest']['status'] == 'complete', 'JADX returned a partial manifest')
        result['rea'].append(second)
        result['jadx'] = {'classesReported':package['class_count'], 'resourcesReported':package['resource_count'],
                          'permissionsRequested':len(package['permissions']),
                          'manifestStatus':package['manifest']['status']}
    ensure(facts['sha256'] == digest(path), f'{path.name} changed during verification')
    return result


def validate_set(base, splits):
    ensure(base['package'] == 'digital.allen.study', 'Reference is not the expected student package')
    ensure(base['split'] is None, 'base.apk is itself a configuration split')
    ensure(len({s['split'] for s in splits}) == len(splits), 'Duplicate split identifiers')
    for item in splits:
        for key in ['versionCode','package','signerSha256']:
            ensure(item[key] == base[key], f"{item['file']}: {key} does not match base.apk")
        ensure(item['split'] == item['file'][6:-4], 'Split identifier and filename disagree')
        if item['split'] == 'config.arm64_v8a':
            ensure(bool(item['libraries']), 'ARM64 split is missing native code')
    available = {t for s in splits for t in s['provides']}
    missing = set(base['requires']) - available
    ensure(not missing, f'Missing required split types: {sorted(missing)}')
    return {'samePackage':True,'sameVersionCode':True,'sameSigner':True,
            'required':base['requires'], 'provided':sorted(available),'missing':sorted(missing)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('checkout',type=Path)
    parser.add_argument('--links',type=Path,help='Optional unmodified copy of https://allen.in/.well-known/assetlinks.json')
    parser.add_argument('--include-local',action='store_true', help='Check the two local 1.2 standalone APKs as separate files.')
    args=parser.parse_args()
    checkout=args.checkout.resolve()
    revision=run('git','-C',checkout,'rev-parse','HEAD').strip()
    inputs = [*ARCHIVES, 'allenc/apk/ALLEN-1.1-debug.apk']
    for relative in inputs:
        ensure(run('git','-C',checkout,'hash-object',relative).strip()==run('git','-C',checkout,'rev-parse',f'HEAD:{relative}').strip(),
               f'{relative}: checkout differs from pinned commit')
    report={'scope':'Read-only package and archive checks, not an install or publisher attestation.',
            'commit':revision, 'tools':{'rea':run('rea','--version').strip(), 'apksigner':run('apksigner','version').strip()},
            'archives':[], 'packages':[]}
    with tempfile.TemporaryDirectory(prefix='reference-') as tmp:
        for key,expected in ARCHIVES.items():
            file=checkout/key
            with ZipFile(file) as z:
                info=check_zip(file,z)
                ensure(sorted(z.namelist())==sorted(expected),f'{key}: unexpected archive members')
                report['archives'].append({**info,'files':expected})
                for member in expected:
                    apk=Path(tmp)/member
                    apk.write_bytes(z.read(member))
                    report['packages'].append(check_apk(apk, 'base' if member=='base.apk' else 'split'))
    report['set']=validate_set(report['packages'][0],report['packages'][1:])
    if args.links:
        associations = json.loads(args.links.read_text())
        base = report['packages'][0]
        fingerprints = {cert.lower().replace(':','') for row in associations
                        if row.get('target',{}).get('namespace') == 'android_app'
                        and row['target'].get('package_name') == base['package']
                        for cert in row['target'].get('sha256_cert_fingerprints',[])}
        ensure(all(re.fullmatch(r'[a-f0-9]{64}',cert) for cert in fingerprints),'Invalid certificate record')
        report['appLinks'] = {
            'url':'https://allen.in/.well-known/assetlinks.json',
            'documentSha256':digest(args.links), 'fingerprints':sorted(fingerprints),
            'result':('match' if fingerprints.intersection(base['signerSha256']) else 'mismatch') if fingerprints else 'unknown',
            'scope':'The domain association is not an exhaustive historical list of Google Play signing identities.',
        }
    report['packages'].append(check_apk(checkout/inputs[-1],'repository-debug'))
    if args.include_local:
        for variant in ('debug','preview'):
            report['packages'].append(check_apk(Path(__file__).resolve().parents[1]/'apk'/f'ALLEN-1.2-{variant}.apk','local-'+variant))
    print(json.dumps(report,indent=2))


if __name__=='__main__':
    main()
