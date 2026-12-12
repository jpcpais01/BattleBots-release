import sys, os, glob
from PIL import Image, ImageDraw
# usage: sheet2.py <frames dir> <out dir> <name> <cols> <per sheet> <step>
d, out, name, cols, per, step = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]), int(sys.argv[5]), int(sys.argv[6])
files = sorted(glob.glob(os.path.join(d, 'f*.png')))
for si in range(0, len(files), per):
    chunk = files[si:si + per]
    imgs = [Image.open(f).convert('RGB') for f in chunk]
    w, h = imgs[0].size
    rows = (len(imgs) + cols - 1) // cols
    sheet = Image.new('RGB', (cols * w, rows * h), (0, 0, 0))
    dr = ImageDraw.Draw(sheet)
    for i, im in enumerate(imgs):
        cx, cy = (i % cols) * w, (i // cols) * h
        sheet.paste(im, (cx, cy))
        fi = si + i
        dr.rectangle((cx, cy + h - 13, cx + 70, cy + h), fill=(0, 0, 0))
        dr.text((cx + 3, cy + h - 12), '#%d %.2fs' % (fi, fi * step / 60.0), fill=(255, 220, 90))
    p = os.path.join(out, '%s_sheet%d.png' % (name, si // per))
    sheet.save(p)
    print(p)
