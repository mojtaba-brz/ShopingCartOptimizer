"""Create small transparent icons from the four actual imported relief photographs.
The source tiles are kept in release/ancient-iran-source for reproducible crops.
Only background masking and tonal adjustment are applied: no invented outlines
or reconstructed historical details. All pixel coordinates refer to the 192px
source tiles reviewed at commit f1af4949.
"""
from pathlib import Path
import base64, io, re
from PIL import Image, ImageDraw, ImageOps, ImageEnhance, ImageFilter

root = Path(__file__).resolve().parents[1]
src = root / "release/ancient-iran-source"
css_path = root / "cartoptimizer/web/design.css"
# Trace only the visible boundaries of each original photograph.
# These masks remove the surrounding sky, museum backdrop or stone slab.
outlines = {
 "guardian": [(0,22),(22,18),(43,21),(62,19),(84,24),(103,20),(121,16),(135,24),(138,58),(141,75),(147,78),(151,96),(147,115),(153,131),(157,154),(156,180),(148,191),(0,191)],
 "column": [(11,14),(22,7),(36,7),(47,11),(56,21),(62,34),(92,38),(112,32),(117,17),(131,3),(147,0),(174,0),(181,9),(175,25),(168,39),(158,51),(148,56),(160,67),(159,77),(148,84),(124,90),(124,96),(117,103),(111,114),(108,138),(120,150),(127,168),(128,191),(58,191),(58,167),(66,151),(78,140),(78,119),(74,109),(63,104),(59,96),(39,90),(26,81),(28,69),(40,58),(25,49),(18,36)],
 "soldier": [(4,23),(14,18),(25,11),(40,8),(60,10),(80,14),(101,18),(117,24),(119,43),(115,56),(123,66),(130,74),(128,84),(121,94),(114,109),(114,126),(109,140),(101,151),(104,162),(116,172),(121,191),(14,191),(16,169),(30,155),(35,143),(24,137),(18,130),(17,116),(10,110),(14,97),(15,77),(9,70)],
 "king": [(24,0),(77,0),(85,15),(88,24),(96,31),(104,29),(109,35),(118,44),(125,60),(128,76),(137,97),(147,122),(156,146),(166,169),(171,191),(146,191),(140,180),(127,177),(121,191),(19,191),(19,163),(25,154),(25,139),(18,131),(22,109),(24,82),(22,66),(23,52),(17,44),(20,38),(34,36),(38,29),(32,19)],
}
def make_icon(key, dark):
    with Image.open(src / (key+".webp")) as opened:
        photo = opened.convert("RGB")
    if photo.size != (192,192):
        raise ValueError(f"Unexpected source size {key}: {photo.size}")
    # Oversample alpha for smooth, accurately clipped edges.
    alpha = Image.new("L",(768,768),0)
    ImageDraw.Draw(alpha).polygon([(x*4,y*4) for x,y in outlines[key]], fill=255)
    alpha = alpha.resize((192,192),Image.Resampling.LANCZOS)
    gray = ImageOps.autocontrast(ImageOps.grayscale(photo),mask=alpha,cutoff=1)
    gray = ImageEnhance.Contrast(gray).enhance(1.12)
    gray = gray.filter(ImageFilter.UnsharpMask(radius=1,percent=115,threshold=3))
    if dark:
        metal = ImageOps.colorize(gray,"#62431E","#FFE7AD",mid="#C69A50")
    else:
        metal = ImageOps.colorize(gray,"#38203F","#EACB86",mid="#8D612B")
    metal.putalpha(alpha)
    cropped = metal.crop(alpha.getbbox())
    cropped.thumbnail((172,172),Image.Resampling.LANCZOS)
    tile = Image.new("RGBA",(192,192),(0,0,0,0))
    tile.alpha_composite(cropped,((192-cropped.width)//2,(192-cropped.height)//2))
    return tile

def uri(tile):
    output=io.BytesIO()
    tile.save(output,"WEBP",lossless=True,method=6)
    return 'url("data:image/webp;base64,'+base64.b64encode(output.getvalue()).decode("ascii")+'")'

icons = {dark:{key:make_icon(key,dark) for key in outlines} for dark in (False,True)}
css = css_path.read_text(encoding="utf-8")
for dark in (False,True):
    selector='html[data-theme=ancient-iran]'+('[data-color-scheme=dark]' if dark else '')
    pattern=re.escape(selector)+r'\{[^\n]+'
    def replace_palette(match):
        value=match[0]
        for key,tile in icons[dark].items():
            value,n=re.subn(r'(--ancient-'+key+r':)url\("data:image/webp;base64,[^"]+"\)',lambda m:m[1]+uri(tile),value)
            if n!=1: raise ValueError("Missing icon "+key)
        return value
    css,n=re.subn(pattern,replace_palette,css)
    if n!=1: raise ValueError("Missing palette")
swatch='.theme-choice.ancient-iran .theme-swatch{background:'+','.join(uri(icons[True][k])+' '+p+' center/31% auto no-repeat' for k,p in [('column','4%'),('guardian','50%'),('king','96%')])+',linear-gradient(120deg,#301846,#68408A);border:1px solid #B48A45}'
css,n=re.subn(r'\.theme-choice\.ancient-iran \.theme-swatch\{background:[^\n]+\}',lambda _:swatch,css)
if n!=1: raise ValueError("Missing swatch")
css=css.replace('/* Cropped photographic reliefs: preserve contrast at small sizes. */','/* Transparent photographic relief icons: the original carved shapes are retained. */')
css=css.replace('.section-heading::after{border-radius:8px;background-size:cover;border:1px solid var(--ornament)}','.section-heading::after{border-radius:0;background-size:contain;border:0}')
css=css.replace('.brand-icon{background-size:cover}', '.brand-icon{background-size:contain}')
# Keep the medallion behind the emblem, but no rectangular photograph behind the motifs.
css=css.replace('background:var(--ancient-guardian) center/47px no-repeat,#42255E','background:var(--ancient-guardian) center/47px no-repeat,#42255E')
css_path.write_text(css,encoding="utf-8")
preview=Image.new("RGB",(816,456),"#21152F")
draw=ImageDraw.Draw(preview)
names={"guardian":"Winged guardian","column":"Double-bull capital","soldier":"Persian guard","king":"Enthroned king"}
for row,dark in enumerate((True,False)):
    for col,key in enumerate(outlines):
        x,y=8+col*202,8+row*224
        draw.rounded_rectangle((x,y,x+194,y+216),radius=12,fill="#322143" if dark else "#FCF8FF")
        tile=icons[dark][key]
        preview.paste(tile,(x+1,y+1),tile)
        draw.text((x+10,y+198),names[key],fill="#EBCB82" if dark else "#593479")
preview.save(root/"docs/ancient-iran-icon-preview.png")
print("Generated 8 transparent photo-derived icons, and exact preview.")
