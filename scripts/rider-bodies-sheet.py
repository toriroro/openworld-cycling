# 体の種類ごとの車庫の写真（scripts/rider-garage-shots.mjs の結果）を 1 枚に並べる。
#   python scripts/rider-bodies-sheet.py  → artifacts/rider/bodies/sheet.png
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

D = Path("artifacts/rider/bodies")
BODIES = [("man", "男性"), ("woman", "女性"), ("youth", "若者"), ("senior", "年配の男性"), ("senior-woman", "年配の女性")]
VIEWS = ["front34", "right", "rear34", "face"]
W, H = 480, 320
img = Image.new("RGB", (W * len(VIEWS), (H + 30) * len(BODIES)), (250, 250, 248))
g = ImageDraw.Draw(img)
try:
    font = ImageFont.truetype("C:/Windows/Fonts/meiryo.ttc", 20)
except OSError:
    font = ImageFont.load_default()
for r, (b, name) in enumerate(BODIES):
    g.text((8, r * (H + 30) + 4), name, fill=(20, 20, 20), font=font)
    for c, v in enumerate(VIEWS):
        p = D / b / f"{v}.png"
        if p.exists():
            img.paste(Image.open(p).convert("RGB").resize((W, H)), (c * W, r * (H + 30) + 30))
img.save(D / "sheet.png")
print(D / "sheet.png")
