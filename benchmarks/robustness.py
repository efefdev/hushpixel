#!/usr/bin/env python3
"""Robustness, quality and detectability benchmark.

Usage: python benchmarks/robustness.py [--strength 70] image1.jpg image2.png ...
"""
from __future__ import annotations

import argparse
import io
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
import hushpixel  # noqa: E402

PASSPHRASE = "benchmark passphrase 2026"
MESSAGE = ("Yarın akşam 19:00'da Boztepe çay bahçesinin önünde buluşalım; kimseye söyleme, "
           "telefonunu kapalı tut. Görüşürüz!")


def jpeg(img: Image.Image, q: int, progressive: bool = False) -> Image.Image:
    b = io.BytesIO()
    img.save(b, "JPEG", quality=q, progressive=progressive)
    return Image.open(io.BytesIO(b.getvalue())).convert("RGB")


def scale(img: Image.Image, s: float) -> Image.Image:
    w, h = img.size
    return img.resize((max(8, round(w * s)), max(8, round(h * s))), Image.LANCZOS)


def long_side(img: Image.Image, n: int) -> Image.Image:
    return img if max(img.size) <= n else scale(img, n / max(img.size))


ATTACKS = {
    "saved file (JPEG q95)": lambda im: im,
    "JPEG q85": lambda im: jpeg(im, 85),
    "JPEG q75": lambda im: jpeg(im, 75),
    "JPEG q60": lambda im: jpeg(im, 60),
    "JPEG q50": lambda im: jpeg(im, 50),
    "WhatsApp-like (1600 px, q75)": lambda im: jpeg(long_side(im, 1600), 75, True),
    "Instagram-like (1080 px, q70)": lambda im: jpeg(long_side(im, 1080), 70),
    "Telegram-like (1280 px, q80)": lambda im: jpeg(long_side(im, 1280), 80),
    "downscale 50% + q75": lambda im: jpeg(scale(im, 0.5), 75),
    "800 px + q70": lambda im: jpeg(long_side(im, 800), 70),
    "double compression q80 -> q70": lambda im: jpeg(jpeg(im, 80), 70),
    "screenshot-like (x1.25, PNG)": lambda im: scale(im, 1.25),
    "brightness +10": lambda im: Image.fromarray(np.clip(np.asarray(im, np.int16) + 10, 0, 255).astype(np.uint8)),
    "crop 3%": lambda im: im.crop((round(im.size[0] * .03), round(im.size[1] * .03), *im.size)),
}


def psnr(a, b) -> float:
    a, b = np.asarray(a, float), np.asarray(b, float)
    return float(10 * np.log10(255 ** 2 / np.mean((a - b) ** 2)))


def run(path: str, strength: float, verbose: bool):
    orig = Image.open(path).convert("RGB")
    sim = lambda a: np.asarray(jpeg(Image.fromarray(a), 95))  # noqa: E731
    out = hushpixel.embed(orig, PASSPHRASE, MESSAGE, strength=strength, simulate=sim)
    marked = jpeg(Image.fromarray(out), 95)
    plain = jpeg(orig, 95)
    res = {}
    for name, attack in ATTACKS.items():
        res[name] = hushpixel.extract(attack(marked), PASSPHRASE, strength=strength) == MESSAGE
    wrong = hushpixel.extract(marked, "wrong passphrase", strength=strength) is None
    clean = hushpixel.extract(orig, PASSPHRASE, strength=strength) is None
    q = psnr(orig, marked)
    if verbose:
        print(f"\n### {Path(path).name} {orig.size}")
        print(f"  PSNR {q:.2f} dB (plain q95 save: {psnr(orig, plain):.2f} dB)")
        for name, ok in res.items():
            print(f"  {'pass' if ok else 'FAIL'}  {name}")
        print(f"  {'pass' if wrong else 'FAIL'}  wrong passphrase rejected")
        print(f"  {'pass' if clean else 'FAIL'}  unmarked image yields nothing")
    return q, res


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("images", nargs="+")
    ap.add_argument("--strength", type=float, default=hushpixel.DEFAULT_STRENGTH)
    ap.add_argument("-q", "--quiet", action="store_true")
    a = ap.parse_args()
    runs = [run(p, a.strength, not a.quiet) for p in a.images]
    print(f"\n## Summary (strength {a.strength}): mean PSNR {np.mean([q for q, _ in runs]):.2f} dB")
    for name in ATTACKS:
        print(f"  {sum(r[name] for _, r in runs)}/{len(runs)}  {name}")


if __name__ == "__main__":
    main()
