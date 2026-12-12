import sys, json
from PIL import Image, ImageDraw
# usage: camsheet.py <rows.json> <out.png> <cols> <scale> [from] [count]
rows = json.load(open(sys.argv[1]))
out, cols, scale = sys.argv[2], int(sys.argv[3]), float(sys.argv[4])
a = int(sys.argv[5]) if len(sys.argv) > 5 else 0
n = int(sys.argv[6]) if len(sys.argv) > 6 else len(rows)
rows = rows[a:a + n]
imgs = [Image.open(r['file']).convert('RGB') for r in rows]
imgs = [im.resize((int(im.width * scale), int(im.height * scale))) for im in imgs]
w, h = imgs[0].size
rws = (len(imgs) + cols - 1) // cols
sh = Image.new('RGB', (cols * w, rws * h))
d = ImageDraw.Draw(sh)
for i, (im, r) in enumerate(zip(imgs, rows)):
    x, y = (i % cols) * w, (i // cols) * h
    sh.paste(im, (x, y))
    col = (255, 90, 90) if r.get('hid') or r.get('hud') else (255, 220, 90)
    d.rectangle((x, y + h - 13, x + 118, y + h), fill=(0, 0, 0))
    d.text((x + 3, y + h - 12), '%.1fs %s%s%s' % (r['t'], r['shot'], ' HID' if r.get('hid') else '', ' HUD' if r.get('hud') else ''), fill=col)
sh.save(out)
