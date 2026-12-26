#!/usr/bin/env python3
"""Offline regression cases for the reference checker's compatibility rules."""
from pathlib import Path
import runpy
import unittest

validate = runpy.run_path(str(Path(__file__).resolve().parents[1] / 'tools' / 'check-reference.py'))['validate_set']


class ReferenceSet(unittest.TestCase):
    def setUp(self):
        shared = {'versionCode': 258, 'package': 'digital.allen.study', 'signerSha256': ['signer A']}
        self.base = {**shared, 'requires': ['base__abi','base__density'], 'split': None}
        self.splits = [
            {**shared, 'split':'config.arm64_v8a', 'file':'split_config.arm64_v8a.apk',
             'libraries':[{'abi':'arm64-v8a'}], 'provides':['base__abi']},
            {**shared, 'split':'config.en', 'file':'split_config.en.apk', 'provides':[]},
            {**shared, 'split':'config.xxhdpi', 'file':'split_config.xxhdpi.apk', 'provides':['base__density']},
        ]

    def test_complete(self):
        self.assertEqual(validate(self.base,self.splits)['missing'], [])

    def test_language_is_not_required_abi_or_density(self):
        self.assertEqual(validate(self.base,[self.splits[0],self.splits[2]])['missing'], [])

    def test_no_required_split_type(self):
        for selection in [[],self.splits[:2],self.splits[1:]]:
            with self.assertRaisesRegex(ValueError,'Missing required split'):
                validate(self.base,selection)

    def test_not_interchangeable(self):
        for key, value in [('signerSha256',['signer B']), ('versionCode',257), ('package','com.allenc.study')]:
            with self.subTest(field=key), self.assertRaisesRegex(ValueError,key):
                validate(self.base,[dict(self.splits[0], **{key:value}), *self.splits[1:]])

    def test_no_native_code(self):
        with self.assertRaisesRegex(ValueError,'missing native code'):
            validate(self.base,[dict(self.splits[0],libraries=[]),*self.splits[1:]])

    def test_duplicate(self):
        with self.assertRaisesRegex(ValueError,'Duplicate split'):
            validate(self.base,self.splits+[self.splits[0]])


if __name__ == '__main__':
    unittest.main()
