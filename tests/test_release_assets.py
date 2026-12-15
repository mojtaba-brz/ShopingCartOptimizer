import importlib.util
from pathlib import Path
import tempfile
import unittest
import zipfile


spec = importlib.util.spec_from_file_location('verify_release', Path(__file__).resolve().parents[1] / 'release/verify-release.py')
verifier = importlib.util.module_from_spec(spec)
spec.loader.exec_module(verifier)


class ReleaseAssetParityTests(unittest.TestCase):
    def test_shared_assets_and_demo_are_verified(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            web = root / 'cartoptimizer/web'
            web.mkdir(parents=True)
            gradle = root / 'android/app/build.gradle'
            gradle.parent.mkdir(parents=True)
            gradle.write_text(".replace('src=\"/app.js\"', 'src=\"/assets/app.js\"')", encoding='utf-8')
            version = b'{"version":"1.2.3","android_version_code":4}'
            demo = b'{"items":[]}'
            logo = b'shared-logo'
            (web.parent / 'release.json').write_bytes(version)
            (web.parent / 'demo.json').write_bytes(demo)
            (web / 'sabadchin-logo.webp').write_bytes(logo)
            (web / 'index.html').write_bytes(b'<script src="/app.js"></script>\n')
            files = {'release.json': version, 'demo.json': demo, 'sabadchin-logo.webp': logo,
                     'index.html': b'<script src="/assets/app.js"></script>\n'}
            apk = root / 'test.apk'

            def pack(entries):
                with zipfile.ZipFile(apk, 'w') as archive:
                    for name, data in entries.items():
                        archive.writestr('assets/' + name, data)

            pack(files)
            self.assertEqual(verifier.verify(apk, root), '1.2.3')
            for name in ('demo.json', 'sabadchin-logo.webp'):
                with self.subTest(asset=name, failure='mismatch'):
                    pack(dict(files, **{name: b'wrong'}))
                    with self.assertRaisesRegex(AssertionError, name):
                        verifier.verify(apk, root)
                with self.subTest(asset=name, failure='missing'):
                    pack({key: value for key, value in files.items() if key != name})
                    with self.assertRaises(KeyError):
                        verifier.verify(apk, root)
