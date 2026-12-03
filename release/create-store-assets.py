"""Generate original Sabadchin listing graphics; requires Pillow with RTL shaping."""
from pathlib import Path
import math,os
from PIL import Image,ImageDraw,ImageFont,features
assert features.check('raqm'), 'RTL shaping is required for Persian artwork'
output=Path(__file__).parent/'store-assets';output.mkdir(exist_ok=True)
font_path=os.environ.get('CARTWISE_ART_FONT','/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf')
def tile(draw,cx,cy,r,color):
    pts=[]
    for n in range(16):
        a=math.pi*n/8;radius=r if n%2==0 else r*.56;pts.append((cx+radius*math.cos(a),cy+radius*math.sin(a)))
    draw.polygon(pts,fill=color)
logo_path=Path(__file__).resolve().parents[1]/'android/app/src/main/res/drawable-nodpi/sabadchin_logo.webp'
with Image.open(logo_path) as source:
    icon=source.convert('RGB')
    assert icon.size == (512,512), 'Approved icon must be 512 × 512 pixels'
icon.save(output/'icon-512.png')
feature=Image.new('RGB',(1024,500),'#F0E7F5');draw=ImageDraw.Draw(feature)
for x in range(30,1030,60):
    for y in (25,475):tile(draw,x,y,16,'#b18445')
feature.paste(icon.resize((278,278),Image.Resampling.LANCZOS),(52,111))
font=lambda n:ImageFont.truetype(font_path,n)
draw.text((960,192),'سبدچین',font=font(82),fill='#42255E',direction='rtl',anchor='ra')
draw.text((960,290),'خرید به‌صرفه، به سلیقه شما',font=font(30),fill='#30213F',direction='rtl',anchor='ra')
draw.text((960,355),'ده تم رنگی، حالت روشن و تاریک',font=font(25),fill='#593479',direction='rtl',anchor='ra')
feature.save(output/'feature-1024x500.png')
print('Created original icon and feature graphic:',output)
