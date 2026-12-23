"""Makes synthetic photos of handwritten answers, to test reading handwriting until real
(anonymous) photos are collected. Each answer is written with a handwriting font on lined
paper, then tilted, shaded and blurred like a phone photo.

    python3 eval/handwriting/make_samples.py FONT_DIR OUT_DIR

FONT_DIR holds handwriting fonts from Google Fonts (OFL): Caveat, IndieFlower-Regular,
ShadowsIntoLight, NanumPenScript-Regular. The answers come from
eval/data/simpati-antipati/answers.json, with a few spelling mistakes added on purpose:
a good transcript keeps them.
"""

import json
import random
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[2]
PAGE_W, PAGE_H = 1240, 1754  # A4 at 150 dpi
MARGIN_X, TOP, LINE = 150, 190, 62

# Mistakes students make; a transcript must keep them, not correct them.
TYPOS = [
    ("merupakan", "merupkan"),
    ("kepercayaan", "kepercayan"),
    ("masyarakat", "masarakat"),
    ("sehingga", "sehinga"),
    ("menjadi", "mejadi"),
]

SAMPLES = [
    # (student nis, font, words per answer at most, pages)
    ("24001", "Caveat", 140, 1),
    ("24004", "IndieFlower-Regular.ttf", 120, 1),
    ("24009", "ShadowsIntoLight.ttf", 110, 1),
    ("24013", "NanumPenScript-Regular.ttf", 160, 1),
    ("24027", "ShadowsIntoLight.ttf", 400, 2),
]


def wrap(draw, text, font, width):
    lines, line = [], ""
    for word in text.split():
        test = f"{line} {word}".strip()
        if draw.textlength(test, font=font) > width and line:
            lines.append(line)
            line = word
        else:
            line = test
    if line:
        lines.append(line)
    return lines


def paper(rng):
    img = Image.new("RGB", (PAGE_W, PAGE_H), (250, 248, 240))
    d = ImageDraw.Draw(img)
    for y in range(TOP + 14, PAGE_H - 80, LINE):
        d.line([(60, y), (PAGE_W - 60, y)], fill=(170, 195, 225), width=2)
    d.line([(MARGIN_X - 30, 0), (MARGIN_X - 30, PAGE_H)], fill=(225, 150, 150), width=2)
    return img


def write_page(lines, font, rng):
    img = paper(rng)
    d = ImageDraw.Draw(img)
    ink = rng.choice([(25, 35, 110), (20, 20, 30), (30, 40, 90)])
    y = TOP - font.size + 10
    for line in lines:
        x = MARGIN_X + rng.randint(-6, 10)
        for word in line.split():
            d.text((x, y + rng.randint(-3, 3)), word, font=font, fill=ink)
            x += d.textlength(word + " ", font=font) + rng.randint(-2, 4)
        y += LINE
    return img


def photo(img, rng):
    """Tilt, uneven light, blur and JPEG, like a phone photo of a sheet on a desk."""
    img = img.rotate(rng.uniform(-2.5, 2.5), resample=Image.BICUBIC, expand=True,
                     fillcolor=(120, 105, 90))
    w, h = img.size
    shade = Image.linear_gradient("L").resize((w, h)).point(lambda v: 255 - v // 5)
    dark = Image.new("RGB", (w, h), (0, 0, 0))
    img = Image.composite(img, dark, shade)
    return img.filter(ImageFilter.GaussianBlur(rng.uniform(0.4, 0.9)))


def main(font_dir, out_dir):
    rng = random.Random(7)
    answers = {a["nis"]: a for a in json.loads(
        (ROOT / "eval/data/simpati-antipati/answers.json").read_text())}
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    truth = []
    for nis, font_name, words, pages in SAMPLES:
        text = " ".join(answers[nis]["answer"].split()[:words])
        for right, wrong in TYPOS:
            text = text.replace(right, wrong, 1)
        font = ImageFont.truetype(str(Path(font_dir) / font_name), 44)
        draw = ImageDraw.Draw(paper(rng))
        lines = wrap(draw, text, font, PAGE_W - MARGIN_X - 90)
        # A multi-page sample splits its lines evenly, as a student who writes big would.
        per_page = min((PAGE_H - TOP - 120) // LINE, -(-len(lines) // pages))
        files = []
        for p in range(pages):
            chunk = lines[p * per_page:(p + 1) * per_page]
            if not chunk:
                break
            name = f"{nis}-{Path(font_name).stem[:6].lower()}-{p + 1}.jpg"
            photo(write_page(chunk, font, rng), rng).save(out / name, quality=82)
            files.append(name)
        # Text actually written, which may be cut short by the page count.
        written = " ".join(lines[: pages * per_page])
        truth.append({"nis": nis, "font": Path(font_name).stem, "pages": files, "text": written})
    (out / "truth.json").write_text(json.dumps(truth, ensure_ascii=False, indent=2) + "\n")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
