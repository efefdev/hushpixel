# Hushpixel format, version 1

This document specifies everything needed to write or read a Hushpixel v1 image. The Python
(`src/hushpixel/core.py`) and JavaScript (`web/hushpixel.js`) implementations follow it exactly
and are checked against each other in `tests/test_interop.py`.

Only the **reader** side is normative for compatibility. Embedders may choose different
perceptual shaping, strength or iteration counts as long as the reader recovers the frame.

## 1. Keys

```
k = PBKDF2-HMAC-SHA256(password = UTF-8(NFC(passphrase)),
                       salt = "hushpixel/v1", iterations = 600000, length = 64)
aes_key     = k[0:32]
layout_seed = k[32:64]
```

## 2. Payload and frame

The message is normalised to NFC and encoded as ISO-8859-9 (Latin-5) if every character fits,
otherwise as UTF-8. The encoded length `n` must be ≤ 127 bytes.

```
payload (128 bytes) = header || text || random padding
header              = (mode << 7) | n        mode: 0 = ISO-8859-9, 1 = UTF-8
nonce               = 8 random bytes
ciphertext          = AES-256-GCM(aes_key, iv = nonce || 00 00 00 00,
                                  aad = "hushpixel/v1", plaintext = payload)   # 128 + 16-byte tag
frame (152 bytes)   = nonce || ciphertext
```

The frame is expanded to 1216 bits, most significant bit of each byte first.

## 3. Channel code

Rate-1/2 convolutional code, constraint length 7, generators `0o171` and `0o133`.
Six zero tail bits are appended. For each input bit `b`:

```
state = ((state << 1) | b) & 0x7F
emit parity(state & 0o171), parity(state & 0o133)
```

This yields 2444 coded bits. Readers decode with soft-decision Viterbi starting and ending in
state 0.

## 4. Layout

A xoshiro128** generator is seeded with the first 16 bytes of `layout_seed` read as four
little-endian `uint32` words (if all are zero, the first is set to 1).

```
SLOTS  = 64 * 64 * 12 = 49152
SPREAD = floor(SLOTS / 2444) = 20
perm   = Fisher–Yates over [0, SLOTS): for i = SLOTS-1 down to 1: j = next() mod (i+1); swap
slots[c][k] = perm[c * SPREAD + k]                      for c < 2444, k < 20
signs[c][k] = (+1 if next() & 1 else -1) / sqrt(20)     drawn in the same (c, k) order
dither[c]   = next() / 2^32                             for c < 2444
```

## 5. Measuring the image

1. Luma, in floating point: `Y = 0.299 R + 0.587 G + 0.114 B`.
2. Resample `Y` (height `H`, width `W`) to 512 × 512 with the separable triangle filter below,
   first along rows then along columns.
3. Split into 64 × 64 blocks of 8 × 8 and take the orthonormal 2-D DCT-II of each block.
4. From each block take, in this order, the coefficients
   `(2,0) (1,1) (0,2) (0,3) (1,2) (2,1) (3,0) (4,0) (3,1) (2,2) (1,3) (0,4)` (row, column).
   Slot index = `(block_row * 64 + block_col) * 12 + coefficient_index`.

Resampling from `n_in` to `n_out` samples, for each output `i`:

```
scale = n_in / n_out;  support = max(scale, 1);  c = (i + 0.5) * scale
for j in [max(0, floor(c - support)), min(n_in, ceil(c + support))):
    w_j = max(0, 1 - |(j + 0.5 - c) / support|)
out[i] = Σ w_j in[j] / Σ w_j        (if Σ w_j = 0, use in[clamp(trunc(c))])
```

## 6. Reading

```
p[c]    = Σ_k x[slots[c][k]] * signs[c][k]
r[c]    = (p[c] / Δ - dither[c]) mod 1           Δ = 50
soft[c] = cos(2π r[c])                           > 0 favours coded bit 0
```

Viterbi-decode `soft`, pack the 1216 bits into bytes and open the AES-GCM frame. An
authentication failure means "no message or wrong passphrase".

## 7. Writing (reference embedder)

Bit `c` is represented by the lattice `Δ·ℤ + (dither[c] + coded[c]/2)·Δ`. The embedder moves
each projection `p[c]` to its nearest lattice point by adding `t · (m ⊙ s) / ((m ⊙ s) · s)` to
the slot coefficients, where `m` is a per-block masking weight
`clip((AC energy / median AC energy)^0.8, 0.15, 4)` that steers changes into textured areas. The
coefficient change is inverse-transformed, resampled back to `H × W` with the same filter and
added equally to R, G and B. The reference embedder repeats this four times, each time
re-measuring the rounded (and optionally JPEG-encoded) result and correcting bits whose
projection drifted by more than 0.12 Δ.
