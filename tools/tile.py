import sys
from PIL import Image, ImageDraw
# usage: tile.py out.png cols scale file1 file2 ...
out, cols, scale = sys.argv[1], int(sys.argv[2]), float(sys.argv[3])
files = sys.argv[4:]
imgs = [Image.open(f).convert('RGB') for f in files]
imgs = [im.resize((int(im.width * scale), int(im.height * scale))) for im in imgs]
w, h = imgs[0].size
rows = (len(imgs) + cols - 1) // cols
sheet = Image.new('RGB', (cols * w, rows * h))
dr = ImageDraw.Draw(sheet)
for i, im in enumerate(imgs):
    x, y = (i % cols) * w, (i // cols) * h
    sheet.paste(im, (x, y))
    dr.text((x + 4, y + 3), files[i].split('/')[-1][:-4], fill=(255, 220, 90))
sheet.save(out)
