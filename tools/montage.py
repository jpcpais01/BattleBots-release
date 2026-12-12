import sys, os, glob
from PIL import Image, ImageDraw

d, out, cols, crop, step = sys.argv[1], sys.argv[2], int(sys.argv[3]), sys.argv[4], int(sys.argv[5] or 1)
files = sorted(glob.glob(os.path.join(d, 'f*.png')))
imgs = [Image.open(f).convert('RGB') for f in files]
if crop:
    x, y, w, h = [int(v) for v in crop.split(',')]
    imgs = [im.crop((x, y, x + w, y + h)) for im in imgs]
w, h = imgs[0].size
rows = (len(imgs) + cols - 1) // cols
sheet = Image.new('RGB', (cols * w, rows * h), (0, 0, 0))
dr = ImageDraw.Draw(sheet)
for i, im in enumerate(imgs):
    cx, cy = (i % cols) * w, (i // cols) * h
    sheet.paste(im, (cx, cy))
    dr.rectangle((cx, cy, cx + 78, cy + 14), fill=(0, 0, 0))
    dr.text((cx + 3, cy + 1), 'f%d  %dms' % (i, int(i * step * 1000 / 60)), fill=(255, 220, 90))
sheet.save(out)
