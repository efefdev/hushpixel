import io

import numpy as np
import pytest
from PIL import Image

import hushpixel
from hushpixel import core

PASS = "correct horse battery staple"


def jpeg(rgb, q):
    b = io.BytesIO()
    Image.fromarray(rgb).save(b, "JPEG", quality=q)
    return np.asarray(Image.open(io.BytesIO(b.getvalue())).convert("RGB"))


def test_roundtrip_and_quality(sample_rgb):
    msg = "x" * hushpixel.MAX_MESSAGE
    out = hushpixel.embed(sample_rgb, PASS, msg)
    assert out.shape == sample_rgb.shape and out.dtype == np.uint8
    assert hushpixel.extract(out, PASS) == msg
    mse = np.mean((out.astype(float) - sample_rgb) ** 2)
    assert 10 * np.log10(255 ** 2 / mse) > 38


@pytest.mark.parametrize("q", [85, 75, 60])
def test_survives_jpeg(sample_rgb, q):
    out = jpeg(hushpixel.embed(sample_rgb, PASS, "survive"), q)
    assert hushpixel.extract(out, PASS) == "survive"


def test_survives_downscale(sample_rgb):
    out = Image.fromarray(hushpixel.embed(sample_rgb, PASS, "small"))
    small = np.asarray(out.resize((out.width * 2 // 3, out.height * 2 // 3), Image.LANCZOS))
    assert hushpixel.extract(jpeg(small, 80), PASS) == "small"


def test_wrong_passphrase_and_unmarked(sample_rgb):
    out = hushpixel.embed(sample_rgb, PASS, "secret")
    assert hushpixel.extract(out, "wrong") is None
    assert hushpixel.extract(sample_rgb, PASS) is None


def test_message_limits():
    assert hushpixel.message_bytes("ğüşıöç") == 6
    assert hushpixel.message_bytes("👋") == 4
    with pytest.raises(hushpixel.MessageTooLong):
        core.encode_text("a" * 128)


def test_conv_code_corrects_errors():
    rng = np.random.default_rng(1)
    bits = rng.integers(0, 2, core.FRAME_BITS).astype(np.uint8)
    soft = 1.0 - 2.0 * core.conv_encode(bits)
    flip = rng.choice(soft.size, soft.size // 25, replace=False)
    soft[flip] *= -1
    assert np.array_equal(core.viterbi(soft), bits)


def test_rejects_tiny_image():
    with pytest.raises(ValueError):
        hushpixel.embed(np.zeros((32, 32, 3), np.uint8), PASS, "x")
