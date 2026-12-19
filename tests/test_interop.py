"""Images written by the Python implementation must be readable by the JavaScript one and vice versa."""
import io
import json
import shutil
import struct
import subprocess
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

import hushpixel

ROOT = Path(__file__).resolve().parents[1]
NODE = shutil.which("node")
PASS = "interop passphrase"
MESSAGES = ["Çok gizli: yarın 19:00, Boztepe. İğneli fıçı şoförü ğüşiöç ĞÜŞİÖÇ", "Meet at 7 👋 東京で会おう"]

pytestmark = pytest.mark.skipif(NODE is None, reason="node not installed")


def write_raw(path, rgb):
    h, w = rgb.shape[:2]
    path.write_bytes(struct.pack("<II", w, h) + rgb.astype(np.uint8).tobytes())


def read_raw(path):
    b = path.read_bytes()
    w, h = struct.unpack("<II", b[:8])
    return np.frombuffer(b[8:], np.uint8).reshape(h, w, 3)


def node(*args):
    r = subprocess.run([NODE, str(ROOT / "tests" / "interop.mjs"), *map(str, args)],
                       capture_output=True, text=True, check=True, timeout=300)
    return json.loads(r.stdout)


def jpeg(rgb, q):
    b = io.BytesIO()
    Image.fromarray(rgb).save(b, "JPEG", quality=q)
    return np.asarray(Image.open(io.BytesIO(b.getvalue())).convert("RGB"))


@pytest.mark.parametrize("msg", MESSAGES)
def test_python_embed_js_extract(sample_rgb, tmp_path, msg):
    out = jpeg(hushpixel.embed(sample_rgb, PASS, msg), 75)
    write_raw(tmp_path / "py.raw", out)
    assert node("extract", tmp_path / "py.raw", PASS)["message"] == msg
    assert node("extract", tmp_path / "py.raw", "wrong")["message"] is None


@pytest.mark.parametrize("msg", MESSAGES)
def test_js_embed_python_extract(sample_rgb, tmp_path, msg):
    write_raw(tmp_path / "src.raw", sample_rgb)
    node("embed", tmp_path / "src.raw", PASS, msg)
    out = jpeg(read_raw(tmp_path / "src.raw.out"), 75)
    assert hushpixel.extract(out, PASS) == msg
