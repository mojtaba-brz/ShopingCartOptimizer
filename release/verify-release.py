"""Verify the bundled version and every shared asset before distribution."""
import json
from pathlib import Path
import re
import sys
import zipfile


def verify(apk, root):
    version = json.loads((root/'cartoptimizer/release.json').read_text(encoding='utf-8'))
    replacements = re.findall(r"\.replace\('([^']*)', '([^']*)'\)", (root/'android/app/build.gradle').read_text(encoding='utf-8'))
    with zipfile.ZipFile(apk) as archive:
        assert json.loads(archive.read('assets/release.json')) == version
        assert archive.read('assets/demo.json') == (root/'cartoptimizer/demo.json').read_bytes(), 'demo.json'
        for path in (root/'cartoptimizer/web').iterdir():
            if path.suffix not in {'.html','.css','.js','.ttf','.woff2','.txt','.json','.webp'}:
                continue
            actual = archive.read('assets/'+path.name)
            if path.suffix in {'.html','.css','.js'}:
                expected = path.read_text(encoding='utf-8')
                for before,after in replacements:
                    expected = expected.replace(before,after)
                assert actual.decode().replace('\r\n','\n') == expected, path.name
            else:
                assert actual == path.read_bytes(), path.name
    return version['version']


if __name__ == '__main__':
    root = Path(__file__).resolve().parents[1]
    print('Bundled version and shared assets verified:', verify(sys.argv[1], root))
