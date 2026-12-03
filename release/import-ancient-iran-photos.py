"""One-time, offline-at-runtime import of licensed photographs, no drawn approximations.
Run from the repository root with Pillow. The generated WebP data is embedded in the
shared CSS, so the APK and desktop package use the same local bytes.
"""
from pathlib import Path
import base64, io, json, re, urllib.request, time
from PIL import Image, ImageOps, ImageDraw

root = Path(__file__).resolve().parents[1]
sources = json.loads((root / "release/ancient-iran-photo-sources.json").read_text())
css_path = root / "cartoptimizer/web/design.css"
test_path = root / "android/tests/browser-ui.cjs"
css = css_path.read_text(encoding="utf-8")
photos = {}
for src in sources:
    for attempt in range(3):
        try:
            request = urllib.request.Request(src["image"], headers={"User-Agent": "Sabadchin-asset-import/1.0 (github.com/mojtaba-brz/ShopingCartOptimizer)"})
            with urllib.request.urlopen(request, timeout=40) as response:
                raw = response.read(20 * 1024 * 1024 + 1)
            if len(raw) > 20 * 1024 * 1024:
                raise ValueError("Source exceeds image size limit")
            with Image.open(io.BytesIO(raw)) as opened:
                image = ImageOps.exif_transpose(opened).convert("RGB")
            break
        except Exception:
            if attempt == 2:
                raise
            time.sleep(3 * (attempt + 1))
    w, h = image.size
    if min(w, h) < 160:
        raise ValueError(f"Image too small: {src['key']}")
    x0, y0, x1, y1 = src["crop"]
    cropped = image.crop((round(w*x0), round(h*y0), round(w*x1), round(h*y1)))
    # Fit rather than stretch or redraw the artifact. Keep real surface texture.
    tile = ImageOps.fit(cropped, (192,192), method=Image.Resampling.LANCZOS, centering=(0.5, 0.38))
    gray = ImageOps.autocontrast(ImageOps.grayscale(tile), cutoff=1)
    photos[src["key"]] = ImageOps.colorize(gray, "#2B193D", "#F5D99A", mid="#917147")
    print(f"Imported {src['key']}: {w}x{h}")
def uri(photo):
    buffer = io.BytesIO()
    photo.save(buffer, "WEBP", quality=86, method=6)
    return 'url("data:image/webp;base64,' + base64.b64encode(buffer.getvalue()).decode("ascii") + '")'

# Replace every hand-drawn image reference in the Ancient Iran block, preserving layout.
for key, photo in photos.items():
    pattern = r'(--ancient-' + key + r':)url\("data:image/(?:svg\+xml,|webp;base64,)[^"]+"\)'
    css, count = re.subn(pattern, lambda m: m[1]+uri(photo), css)
    if count != 2:
        raise ValueError(f"Unexpected CSS references for {key}: {count}")
# Use the same embedded variables for preview and brand, including when a different theme is selected.
swatch = '.theme-choice.ancient-iran .theme-swatch{background:' + ','.join(uri(photos[key])+' '+position+' center/31% auto no-repeat' for key,position in [('column','4%'),('guardian','50%'),('king','96%')]) + ',linear-gradient(120deg,#301846,#68408A);border:1px solid #B48A45}'
css, count = re.subn(r'\.theme-choice\.ancient-iran \.theme-swatch\{background:[^\n]+\}', lambda _: swatch, css)
if count != 1:
    raise ValueError("Theme swatch missing")
css, count = re.subn(r'(html\[data-theme=ancient-iran\]\[dir\] \.brand-icon\{[^\n]*?background:)url\("data:image/[^"]+"\)', lambda m: m[1]+'var(--ancient-guardian)', css)
if count != 1:
    raise ValueError("Brand icon missing")
css = css.replace('/* Ancient Iran: original line-art inspired by Achaemenid reliefs. */','/* Ancient Iran: authentic photographs; see image credits in Settings. */')
css += '\n/* Cropped photographic reliefs: preserve contrast at small sizes. */\nhtml[data-theme=ancient-iran][dir] .section-heading::after{border-radius:8px;background-size:cover;border:1px solid var(--ornament)}\nhtml[data-theme=ancient-iran][dir] .brand-icon{background-size:cover}\n'
test = test_path.read_text(encoding="utf-8")
old = 'decodeURIComponent(s).includes(\'viewBox="0 0 96 96"\')'
if old not in test:
    raise ValueError("Browser assertion missing")
test = test.replace(old, 's.includes("data:image/webp;base64,")')
# The preview contains the exact images from CSS, not generated substitutes.
preview = Image.new("RGB", (448,488), "#21152F")
draw = ImageDraw.Draw(preview)
for index, (key, photo) in enumerate(photos.items()):
    x, y = 16 + (index%2)*216, 16+(index//2)*236
    preview.paste(photo, (x,y))
    draw.text((x+4,y+198), {"guardian":"Winged guardian","column":"Double-bull capital","soldier":"Persian guard","king":"Enthroned king"}[key], fill="#EBCB82")
preview_path = root / "docs/ancient-iran-photo-preview.png"
preview.save(preview_path)
css_path.write_text(css, encoding="utf-8")
test_path.write_text(test, encoding="utf-8")
print("Four authentic relief images embedded; review:", preview_path)
