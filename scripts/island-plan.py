# scripts/island-plan.ts の結果を PNG にする。  python scripts/island-plan.py <json> <png> [x0 z0 x1 z1]
import json, sys
from PIL import Image, ImageDraw
d = json.load(open(sys.argv[1], encoding="utf-8"))
X0, Z0, X1, Z1 = map(float, sys.argv[3:7]) if len(sys.argv) > 6 else (-3600, -3000, 3800, 3000)
W = 1400
s = W / (X1 - X0); H = int((Z1 - Z0) * s)
img = Image.new("RGB", (W, H), (240, 242, 236)); g = ImageDraw.Draw(img)
P = lambda x, z: ((x - X0) * s, (z - Z0) * s)
for r in d["buildings"]:
    g.polygon([P(r[i], r[i + 1]) for i in range(0, len(r), 2)], fill=(170, 160, 150))
for w in d["roads"]:
    g.line([P(x, z) for x, z in w], fill=(60, 60, 70), width=1)
img.save(sys.argv[2])
