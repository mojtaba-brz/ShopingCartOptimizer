"""Generate Windows application icon from the approved shared artwork."""
from pathlib import Path
from PIL import Image

root = Path(__file__).resolve().parents[1]
output = root / 'release/store-assets/sabadchin.ico'
output.parent.mkdir(parents=True, exist_ok=True)
with Image.open(root / 'cartoptimizer/web/sabadchin-logo.webp') as image:
    assert image.size == (512, 512)
    image.convert('RGBA').save(output, sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
with Image.open(output) as icon:
    assert (256, 256) in icon.ico.sizes()
