from pathlib import Path
from PIL import Image,ImageDraw
# Derive app artwork from the already approved original reserve book sprite.
root=Path(__file__).resolve().parents[1]
src=Image.open(root/'src/assets/platinum-covers/089.png').convert('RGBA')
out=root/'public/assets/platinum-brand';out.mkdir(parents=True,exist_ok=True)
def icon(size,maskable=False):
 base=Image.new('RGBA',(128,128),'#16221c')
 d=ImageDraw.Draw(base)
 if not maskable:
  d.rectangle((6,6,121,121),outline='#314b3d',width=2)
  d.rectangle((10,10,117,117),outline='#1d2b23',width=1)
 art=src if maskable else src.resize((80,100),Image.Resampling.NEAREST)
 base.alpha_composite(art,((128-art.width)//2,(128-art.height)//2))
 return base.convert('RGB').resize((size,size),Image.Resampling.NEAREST)
for name,size,mask in [('icon-192.png',192,False),('icon-512.png',512,False),('icon-maskable-512.png',512,True),('apple-touch-icon.png',180,False),('favicon-32.png',32,False)]:
 icon(size,mask).save(out/name,optimize=True)
