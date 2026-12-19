import json,sys
from PIL import Image, ImageDraw
d=json.load(open(sys.argv[1])); W,H=d['W'],d['H']
img=Image.new('RGB',(W,H),(120,140,150)); dr=ImageDraw.Draw(img)
for t in d['tris']:
    dr.polygon([tuple(p) for p in t['p']], fill=tuple(int(255*x) for x in t['c']))
dr.ellipse((W/2-4,H/2-4,W/2+4,H/2+4),outline=(255,255,255))
img.save(sys.argv[2])
