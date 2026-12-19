"""Command-line interface: `hushpixel hide` and `hushpixel reveal`."""
from __future__ import annotations

import argparse
import getpass
import io
import sys

import numpy as np
from PIL import Image, ImageOps

from . import DEFAULT_STRENGTH, MessageTooLong, __version__, embed, extract


def _open(path: str) -> Image.Image:
    return ImageOps.exif_transpose(Image.open(path)).convert("RGB")


def _passphrase(given: str | None, confirm: bool) -> str:
    if given:
        return given
    p = getpass.getpass("Passphrase: ")
    if confirm and getpass.getpass("Repeat passphrase: ") != p:
        sys.exit("Passphrases do not match.")
    if not p:
        sys.exit("Passphrase must not be empty.")
    return p


def _jpeg_roundtrip(quality: int):
    def sim(rgb: np.ndarray) -> np.ndarray:
        b = io.BytesIO()
        Image.fromarray(rgb).save(b, "JPEG", quality=quality)
        return np.asarray(Image.open(io.BytesIO(b.getvalue())).convert("RGB"))
    return sim


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(prog="hushpixel", description="Hide encrypted messages in images.")
    ap.add_argument("--version", action="version", version=f"hushpixel {__version__}")
    sub = ap.add_subparsers(dest="cmd", required=True)

    h = sub.add_parser("hide", help="hide a message in an image")
    h.add_argument("input")
    h.add_argument("output", help="output path; .png for lossless, anything else is saved as JPEG")
    h.add_argument("-m", "--message", help="message text (read from stdin if omitted)")
    h.add_argument("-p", "--passphrase", help="passphrase (prompted if omitted; avoid on shared machines)")
    h.add_argument("-q", "--quality", type=int, default=95, help="JPEG quality (default 95)")
    h.add_argument("--strength", type=float, default=DEFAULT_STRENGTH, help=argparse.SUPPRESS)

    r = sub.add_parser("reveal", help="read a hidden message")
    r.add_argument("input")
    r.add_argument("-p", "--passphrase")
    r.add_argument("--strength", type=float, default=DEFAULT_STRENGTH, help=argparse.SUPPRESS)

    a = ap.parse_args(argv)
    if a.cmd == "hide":
        message = a.message if a.message is not None else sys.stdin.read().rstrip("\n")
        if not message:
            sys.exit("Message must not be empty.")
        passphrase = _passphrase(a.passphrase, confirm=True)
        png = a.output.lower().endswith(".png")
        try:
            out = embed(_open(a.input), passphrase, message, strength=a.strength,
                        simulate=None if png else _jpeg_roundtrip(a.quality))
        except MessageTooLong as e:
            sys.exit(f"Error: {e}")
        img = Image.fromarray(out)
        if png:
            img.save(a.output, "PNG")
        else:
            img.save(a.output, "JPEG", quality=a.quality)
        ok = extract(_open(a.output), passphrase, strength=a.strength) == message
        print(f"Saved {a.output}" + ("" if ok else " (warning: read-back failed; try a larger image)"))
        return 0 if ok else 1

    msg = extract(_open(a.input), _passphrase(a.passphrase, confirm=False), strength=a.strength)
    if msg is None:
        print("No message found, or the passphrase is wrong.", file=sys.stderr)
        return 1
    print(msg)
    return 0


if __name__ == "__main__":
    sys.exit(main())
