# 撮り比べの写真を 1 枚に並べる（島の草案 9 章 I-a）。行 = 島と札幌の組、列 = 真上・斜め・目の高さ。
#   python scripts/island-sheet.py  → artifacts/island/shots/sheet-<組>.png
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

D = Path("artifacts/island/shots")
PAIRS = [("南1条東1丁目", "南1条西3丁目", "店の多い所"), ("南3条東3丁目", "南9条西7丁目", "住宅の所"), ("北1条西1丁目", "北1条西2丁目", "役場の区画")]
VIEWS = ["top", "side", "eye"]
W, H = 560, 350
try:
    font = ImageFont.truetype("C:/Windows/Fonts/meiryo.ttc", 20)
except OSError:
    font = ImageFont.load_default()
for k, (isl, sap, label) in enumerate(PAIRS):
    sheet = Image.new("RGB", (W * 3, (H + 30) * 2), "white")
    d = ImageDraw.Draw(sheet)
    for r, (world, chome, name) in enumerate([("island", isl, "島"), ("hokkaido", sap, "札幌")]):
        for c, v in enumerate(VIEWS):
            p = D / f"{world}-{chome}-{v}.png"
            if not p.exists():
                continue
            im = Image.open(p).convert("RGB").resize((W, H))
            sheet.paste(im, (c * W, r * (H + 30) + 30))
        d.text((8, r * (H + 30) + 4), f"{name} {chome}（{label}）  真上 / 斜め / 目の高さ", fill="black", font=font)
    out = D / f"sheet-{k + 1}.png"
    sheet.save(out)
    print(out)
