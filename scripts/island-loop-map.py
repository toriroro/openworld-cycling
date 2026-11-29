# 島を一周走った跡を上から見た図にする（scripts/island-loop.mjs の結果）。色は速さ（遅い = 赤、速い = 緑）。
# 道は public/data/island/main/world.json の道の点（north が上）。
#   python scripts/island-loop-map.py  → artifacts/island/loop/map.png
import json
import struct
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

D = Path("artifacts/island/loop")
R = json.loads((D / "result.json").read_text(encoding="utf-8"))
W, H = 1100, 900
X0, X1, Z0, Z1 = -3600, 3800, -3000, 3000
s = min(W / (X1 - X0), H / (Z1 - Z0))
px = lambda x, z: ((x - X0) * s, (z - Z0) * s)
img = Image.new("RGB", (W, H), (235, 240, 245))
d = ImageDraw.Draw(img)
try:
    font = ImageFont.truetype("C:/Windows/Fonts/meiryo.ttc", 18)
except OSError:
    font = ImageFont.load_default()

# 道（roads.bin: Float32 の x, y, z。world.json の roads[i].offset・count・origin）
base = Path("public/data/island/main")
meta = json.loads((base / "world.json").read_text(encoding="utf-8"))
raw = (base / "roads.bin").read_bytes()
for r in meta["roads"]:
    o, n = r["offset"], r["count"]
    f = struct.unpack_from(f"<{n * 3}f", raw, o * 4)
    ox, oz = r["origin"]
    pts = [px(f[i * 3] + ox, f[i * 3 + 2] + oz) for i in range(n)]
    d.line(pts, fill=(170, 175, 185), width=1)

# 跡
tr = R["trail"]
for a, b in zip(tr, tr[1:]):
    v = max(0, min(1, (b[3] - 5) / 25))
    col = (int(220 * (1 - v)), int(170 * v + 40), 60)
    d.line([px(a[0], a[1]), px(b[0], b[1])], fill=col, width=4)
for leg in R["legs"]:
    x, z = leg["goal"]
    cx, cy = px(x, z)
    d.ellipse([cx - 6, cy - 6, cx + 6, cy + 6], outline=(20, 60, 160), width=3)
    d.text((cx + 8, cy - 10), leg["name"], fill=(20, 60, 160), font=font)
t = R["total"]
d.text((10, 10), f"一周 {t['km']} km・世界の中で {t['minutes']} 分・行き先 {t['reached']}/{t['legs']}（色は速さ: 赤 5km/h 以下 → 緑 30km/h 以上）", fill=(0, 0, 0), font=font)
img.save(D / "map.png")
print(D / "map.png")
