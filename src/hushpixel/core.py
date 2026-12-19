"""Hushpixel v1: hide an encrypted short message in an image's pixels.

Every step here is specified in docs/FORMAT.md and mirrored exactly by web/hushpixel.js,
so an image made by one implementation can be read by the other.
"""
from __future__ import annotations

import hashlib
import os
import unicodedata

import numpy as np
from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

VERSION = 1
CANON = 512
BLOCKS = CANON // 8
ZIGZAG = [(0, 0), (0, 1), (1, 0), (2, 0), (1, 1), (0, 2), (0, 3), (1, 2), (2, 1), (3, 0),
          (4, 0), (3, 1), (2, 2), (1, 3), (0, 4)]
COEFS = ZIGZAG[3:15]
SALT = b"hushpixel/v1"
KDF_ITERATIONS = 600_000
MAX_MESSAGE = 127
PAYLOAD = 128
NONCE = 8
TAG = 16
FRAME_BITS = (NONCE + PAYLOAD + TAG) * 8
K = 7
G1, G2 = 0o171, 0o133
CODED_BITS = 2 * (FRAME_BITS + K - 1)
SLOTS = BLOCKS * BLOCKS * len(COEFS)
SPREAD = SLOTS // CODED_BITS
DEFAULT_STRENGTH = 50.0
M32 = 0xFFFFFFFF

_DCT = np.array([[(np.sqrt(1 / 8) if k == 0 else np.sqrt(2 / 8)) * np.cos(np.pi * (2 * n + 1) * k / 16)
                  for n in range(8)] for k in range(8)])


class MessageTooLong(ValueError):
    pass


# --- keys and deterministic randomness -------------------------------------------------

def derive_keys(passphrase: str) -> tuple[bytes, bytes]:
    """Return (aes_key, layout_seed) from a passphrase via PBKDF2-HMAC-SHA256."""
    pw = unicodedata.normalize("NFC", passphrase).encode("utf-8")
    k = hashlib.pbkdf2_hmac("sha256", pw, SALT, KDF_ITERATIONS, 64)
    return k[:32], k[32:]


class Xoshiro128:
    """xoshiro128** — tiny PRNG reproducible bit-for-bit in JavaScript."""

    def __init__(self, seed: bytes):
        self.s = [int.from_bytes(seed[i:i + 4], "little") for i in range(0, 16, 4)]
        if not any(self.s):
            self.s[0] = 1

    def next(self) -> int:
        s = self.s
        r = (((s[1] * 5) & M32) << 7 | ((s[1] * 5) & M32) >> 25) & M32
        r = (r * 9) & M32
        t = (s[1] << 9) & M32
        s[2] ^= s[0]
        s[3] ^= s[1]
        s[1] ^= s[2]
        s[0] ^= s[3]
        s[2] ^= t
        s[3] = ((s[3] << 11) | (s[3] >> 21)) & M32
        return r


def layout(seed: bytes):
    """Keyed slot assignment: which coefficients carry each coded bit, their signs and dithers."""
    rng = Xoshiro128(seed)
    perm = list(range(SLOTS))
    for i in range(SLOTS - 1, 0, -1):
        j = rng.next() % (i + 1)
        perm[i], perm[j] = perm[j], perm[i]
    slots = np.array(perm[: CODED_BITS * SPREAD], dtype=np.int64).reshape(CODED_BITS, SPREAD)
    signs = np.array([1.0 if rng.next() & 1 else -1.0 for _ in range(CODED_BITS * SPREAD)])
    dither = np.array([rng.next() / 2 ** 32 for _ in range(CODED_BITS)])
    return slots, signs.reshape(CODED_BITS, SPREAD) / np.sqrt(SPREAD), dither


# --- message framing ------------------------------------------------------------------

def encode_text(message: str) -> bytes:
    message = unicodedata.normalize("NFC", message)
    try:
        data, mode = message.encode("iso8859_9"), 0
    except UnicodeEncodeError:
        data, mode = message.encode("utf-8"), 1
    if len(data) > MAX_MESSAGE:
        raise MessageTooLong(f"message is {len(data)} bytes; the limit is {MAX_MESSAGE}")
    return bytes([(mode << 7) | len(data)]) + data + os.urandom(PAYLOAD - 1 - len(data))


def decode_text(payload: bytes) -> str:
    mode, n = payload[0] >> 7, payload[0] & 0x7F
    return payload[1:1 + n].decode("utf-8" if mode else "iso8859_9", "replace")


def message_bytes(message: str) -> int:
    """Encoded size of a message in bytes (the limit is MAX_MESSAGE)."""
    message = unicodedata.normalize("NFC", message)
    try:
        return len(message.encode("iso8859_9"))
    except UnicodeEncodeError:
        return len(message.encode("utf-8"))


def seal(aes_key: bytes, message: str) -> np.ndarray:
    nonce = os.urandom(NONCE)
    ct = AESGCM(aes_key).encrypt(nonce + b"\0" * 4, encode_text(message), SALT)
    return np.unpackbits(np.frombuffer(nonce + ct, np.uint8))


def unseal(aes_key: bytes, bits: np.ndarray) -> str | None:
    raw = np.packbits(bits.astype(np.uint8)).tobytes()
    try:
        payload = AESGCM(aes_key).decrypt(raw[:NONCE] + b"\0" * 4, raw[NONCE:], SALT)
    except InvalidTag:
        return None
    return decode_text(payload)


# --- rate 1/2, K=7 convolutional code with soft Viterbi decoding ------------------------

def _parity(x: int) -> int:
    return bin(x).count("1") & 1


_OUT = np.array([[_parity(r & G1), _parity(r & G2)] for r in range(128)], dtype=np.float64)


def conv_encode(bits: np.ndarray) -> np.ndarray:
    state, out = 0, []
    for b in list(bits) + [0] * (K - 1):
        state = ((state << 1) | int(b)) & 0x7F
        out += [_parity(state & G1), _parity(state & G2)]
    return np.array(out, dtype=np.uint8)


def viterbi(soft: np.ndarray) -> np.ndarray:
    """soft[i] > 0 favours coded bit 0. Returns the decoded frame bits."""
    steps = soft.size // 2
    ns = np.arange(64)
    regs = np.stack([ns, ns | 64])            # predecessor top bit t = 0 / 1
    prev = (ns >> 1) | (np.array([[0], [32]]))
    sign = 1 - 2 * _OUT                       # coded 0 -> +1, coded 1 -> -1
    metric = np.full(64, -1e18)
    metric[0] = 0.0
    choice = np.zeros((steps, 64), dtype=np.uint8)
    for i in range(steps):
        y = soft[2 * i:2 * i + 2]
        bm = sign[regs] @ y                   # (2, 64)
        cand = metric[prev] + bm
        t = (cand[1] > cand[0]).astype(np.uint8)
        choice[i] = t
        metric = np.where(t, cand[1], cand[0])
    state, bits = 0, np.zeros(steps, dtype=np.uint8)
    for i in range(steps - 1, -1, -1):
        bits[i] = state & 1
        state = (state >> 1) | (int(choice[i, state]) << 5)
    return bits[: steps - (K - 1)]


# --- image domain ---------------------------------------------------------------------

def resize_matrix(n_in: int, n_out: int) -> np.ndarray:
    """Antialiased linear (triangle) resampling matrix of shape (n_out, n_in)."""
    scale = n_in / n_out
    support = max(scale, 1.0)
    m = np.zeros((n_out, n_in))
    for i in range(n_out):
        c = (i + 0.5) * scale
        lo, hi = max(0, int(np.floor(c - support))), min(n_in, int(np.ceil(c + support)))
        j = np.arange(lo, hi)
        w = np.maximum(0.0, 1.0 - np.abs((j + 0.5 - c) / support))
        if w.sum() == 0:
            j, w = np.array([min(n_in - 1, max(0, int(c)))]), np.array([1.0])
        m[i, j] = w / w.sum()
    return m


def luma(rgb: np.ndarray) -> np.ndarray:
    rgb = rgb.astype(np.float64)
    return 0.299 * rgb[..., 0] + 0.587 * rgb[..., 1] + 0.114 * rgb[..., 2]


def _canonical(y: np.ndarray, ry: np.ndarray, rx: np.ndarray) -> np.ndarray:
    return ry @ y @ rx.T


def _to_blocks(yc: np.ndarray) -> np.ndarray:
    b = yc.reshape(BLOCKS, 8, BLOCKS, 8).transpose(0, 2, 1, 3)
    return np.einsum("ki,abij,lj->abkl", _DCT, b, _DCT)


def _from_blocks(d: np.ndarray) -> np.ndarray:
    b = np.einsum("ki,abkl,lj->abij", _DCT, d, _DCT)
    return b.transpose(0, 2, 1, 3).reshape(CANON, CANON)


def _slots(d: np.ndarray) -> np.ndarray:
    return np.stack([d[:, :, u, v] for u, v in COEFS], -1).ravel()


def _mask(d: np.ndarray) -> np.ndarray:
    ac = np.sqrt(np.maximum((d ** 2).sum((2, 3)) - d[:, :, 0, 0] ** 2, 0)) / 8
    m = np.clip((ac / (np.median(ac) + 1e-6)) ** 0.8, 0.15, 4.0)
    return np.repeat(m[:, :, None], len(COEFS), -1).ravel()


def _projections(rgb: np.ndarray, slots, signs) -> np.ndarray:
    h, w = rgb.shape[:2]
    x = _slots(_to_blocks(_canonical(luma(rgb), resize_matrix(h, CANON), resize_matrix(w, CANON))))
    return (x[slots] * signs).sum(1)


def _as_rgb(image) -> np.ndarray:
    if hasattr(image, "convert"):
        image = np.asarray(image.convert("RGB"))
    a = np.asarray(image)
    if a.ndim != 3 or a.shape[2] < 3:
        raise ValueError("expected an RGB image")
    if min(a.shape[:2]) < 64:
        raise ValueError("image is too small (minimum 64 px per side)")
    return a[..., :3].astype(np.uint8)


def embed(image, passphrase: str, message: str, *, strength: float = DEFAULT_STRENGTH,
          iterations: int = 4, simulate=None) -> np.ndarray:
    """Return a uint8 RGB array carrying the encrypted message.

    `simulate`, if given, maps a uint8 RGB array to what the reader will see (for example a
    JPEG round trip) and is used to re-target weak bits between iterations.
    """
    rgb = _as_rgb(image)
    h, w = rgb.shape[:2]
    aes_key, seed = derive_keys(passphrase)
    slots, signs, dither = layout(seed)
    coded = conv_encode(seal(aes_key, message)).astype(np.float64)
    ry, rx = resize_matrix(h, CANON), resize_matrix(w, CANON)
    uy, ux = resize_matrix(CANON, h), resize_matrix(CANON, w)
    d0 = _to_blocks(_canonical(luma(rgb), ry, rx))
    mu = _mask(d0)[slots] * signs
    norm = (mu * signs).sum(1)
    offset = (dither + coded / 2) * strength
    delta_c = np.zeros((CANON, CANON))
    out = rgb
    for it in range(iterations):
        seen = out if (it == 0 or simulate is None) else simulate(out)
        p = _projections(seen, slots, signs)
        t = np.round((p - offset) / strength) * strength + offset - p
        if it:
            t[np.abs(t) < 0.12 * strength] = 0
        dx = np.zeros(SLOTS)
        np.add.at(dx, slots.ravel(), ((t / norm)[:, None] * mu).ravel())
        dd = np.zeros_like(d0)
        for k, (u, v) in enumerate(COEFS):
            dd[:, :, u, v] = dx[k::len(COEFS)].reshape(BLOCKS, BLOCKS)
        delta_c += _from_blocks(dd)
        delta = uy @ delta_c @ ux.T
        out = np.clip(np.round(rgb.astype(np.float64) + delta[..., None]), 0, 255).astype(np.uint8)
    return out


def extract(image, passphrase: str, *, strength: float = DEFAULT_STRENGTH) -> str | None:
    """Return the hidden message, or None if there is none or the passphrase is wrong."""
    rgb = _as_rgb(image)
    aes_key, seed = derive_keys(passphrase)
    slots, signs, dither = layout(seed)
    r = (_projections(rgb, slots, signs) / strength - dither) % 1.0
    return unseal(aes_key, viterbi(np.cos(2 * np.pi * r)))
