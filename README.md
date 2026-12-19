<div align="center">

# Hushpixel

**Hide an encrypted message inside a photo — invisible to the eye, robust to social-media compression, readable only with the passphrase.**

[![CI](https://github.com/efefdev/hushpixel/actions/workflows/ci.yml/badge.svg)](https://github.com/efefdev/hushpixel/actions/workflows/ci.yml)
[![PyPI](https://img.shields.io/pypi/v/hushpixel?label=PyPI&color=c6f432&labelColor=16171a)](https://pypi.org/project/hushpixel/)
[![npm](https://img.shields.io/npm/v/hushpixel?label=npm&color=c6f432&labelColor=16171a)](https://www.npmjs.com/package/hushpixel)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](https://github.com/efefdev/hushpixel/blob/main/LICENSE)

[**Try it in your browser →**](https://hushpixel.efef.dev/)

<img src="https://raw.githubusercontent.com/efefdev/hushpixel/main/docs/demo.gif" alt="Hiding a message in a photo with Hushpixel and reading it back" width="760">

<sub>The lens is an illustration — the message can only be read with the passphrase.</sub>

</div>

Send a photo over WhatsApp, Instagram or Telegram. To everyone else it is just a photo; the
person who knows the passphrase can open it in Hushpixel and read the hidden message.

- **Encrypted, not just hidden.** AES-256-GCM with a PBKDF2-derived key. A wrong passphrase
  reveals nothing, and tampering is detected.
- **Survives the real world.** Recompression, resizing to 1080/1600 px, JPEG quality 50 and
  screenshot-style rescaling all keep the message readable.
- **Invisible.** Changes are steered into textured regions; typical PSNR is ~41.5 dB, with no
  blocking artifacts and no DCT-histogram fingerprint.
- **Private by design.** The web app runs entirely client-side. Nothing is uploaded.
- **Two interoperable implementations.** A Python library/CLI and a dependency-free JavaScript
  module, kept bit-compatible by cross-language tests and a written [format spec](https://github.com/efefdev/hushpixel/blob/main/docs/FORMAT.md).

## Quick start

### In the browser

Open **[hushpixel.efef.dev](https://hushpixel.efef.dev/)**, drop a photo, set a
passphrase, write up to ~127 characters and download the result. To read, switch to *Reveal*.

### Command line

```bash
pip install hushpixel
hushpixel hide photo.jpg secret.jpg -m "Meet at the north gate at 7"
hushpixel reveal secret.jpg
```

The passphrase is prompted for (or pass `-p`). Output ending in `.png` is lossless; anything
else is written as JPEG quality 95.

### Python

```python
from PIL import Image
import hushpixel

pixels = hushpixel.embed(Image.open("photo.jpg"), "correct horse battery staple", "Meet at 7")
Image.fromarray(pixels).save("secret.jpg", quality=95)

hushpixel.extract(Image.open("secret.jpg"), "correct horse battery staple")  # -> "Meet at 7"
```

### JavaScript

```bash
npm install hushpixel
```

```js
import { embed, extract } from 'hushpixel';

const out = await embed(imageData, passphrase, 'Meet at 7');   // ImageData-like in, RGBA out
const msg = await extract(imageData, passphrase);              // string or null
```

Zero dependencies; works in modern browsers (including Web Workers) and Node 20+. TypeScript
types are included.

## How it works

1. **Encrypt.** The passphrase is stretched with PBKDF2-HMAC-SHA256 (600k iterations). The
   message is padded to a fixed 128 bytes and sealed with AES-256-GCM, so every image carries
   a frame of identical size regardless of message length.
2. **Protect.** The 1216-bit frame is encoded with a rate-½, K=7 convolutional code and later
   decoded with soft-decision Viterbi, which turns many weak, noisy bits into a clean frame.
3. **Spread.** The image's luma is resampled to a fixed 512 × 512 grid and transformed with
   an 8 × 8 DCT. Each coded bit is carried by the projection of ~20 key-selected mid-frequency
   coefficients onto a key-derived ±1 vector, using dithered quantisation (spread-transform
   dither modulation). Changes are weighted by local texture so flat areas stay clean.
4. **Read anywhere.** Because reading happens on the normalised 512 × 512 grid, the decoder
   does not care about the final file size, JPEG grid alignment or quality setting.

Without the key, the slot positions, signs and dither offsets are unknown, so the
modifications are statistically indistinguishable from ordinary image noise. The full
specification is in [docs/FORMAT.md](https://github.com/efefdev/hushpixel/blob/main/docs/FORMAT.md).

## Robustness

`benchmarks/robustness.py` on 64 images (photos, illustrations and UI renders, from 997 × 630 up to
2752 × 1536), each carrying a 112-character Turkish message, at the default strength:

| Transformation | Readable |
|---|---|
| Saved as JPEG 95 | 64/64 |
| JPEG quality 85 / 75 / 60 / 50 | 64/64 each |
| WhatsApp-like: long side 1600 px, JPEG 75, progressive | 64/64 |
| Instagram-like: long side 1080 px, JPEG 70 | 64/64 |
| Telegram-like: long side 1280 px, JPEG 80 | 64/64 |
| Downscale to 50 % + JPEG 75 | 63/64 |
| Long side 800 px + JPEG 70 | 64/64 |
| Double compression (JPEG 80 → 70) | 64/64 |
| Screenshot-like upscale (×1.25, PNG) | 64/64 |
| Brightness +10 | 64/64 |
| Crop 3 % | 0/64 — not supported in v1 |

Mean PSNR against the original: **41.5 dB**. For comparison, a popular steganography app
measured on one of the test photos produced 33.1 dB with visible 8 × 8 blocking and regular
gaps in its DCT histograms that reveal the presence of hidden data.

The platform rows are simulations of each app's published resize limits and typical JPEG
quality. Real apps change their pipelines over time — reports from real round trips are welcome.

## Security model and limitations

- Confidentiality and integrity rest on AES-256-GCM and the strength of your passphrase. Use
  four or more random words and share the passphrase out of band.
- PBKDF2 uses a fixed salt so that no extra data has to survive inside the image. This makes
  precomputed attacks against *weak, common* passphrases feasible — another reason to use a
  strong one.
- Hushpixel resists casual detection, but a determined analyst comparing against the original
  photo, or running targeted steganalysis on many images, may find statistical traces. Use your
  own photos that have not been published elsewhere: anyone holding the original can diff it.
- Cropping, rotation and mirroring break v1. Messages are limited to 127 bytes
  (127 Latin/Turkish characters, fewer for emoji or other scripts).
- It is not a replacement for an end-to-end encrypted messenger.

## Development

```bash
python -m venv .venv && . .venv/bin/activate
pip install -e ".[dev]"
pytest                      # unit tests + Python <-> JavaScript interop (needs Node 18+)
python benchmarks/robustness.py path/to/photos/*.jpg
python -m http.server -d web 8000   # run the web app locally
```

Project layout:

```
src/hushpixel/   Python library (core.py) and CLI (cli.py)
web/             static web app; hushpixel.js is the standalone JS implementation
tests/           pytest suite, including cross-language compatibility tests
benchmarks/      robustness / quality benchmark
docs/FORMAT.md   bit-level format specification
```

## License

[MIT](https://github.com/efefdev/hushpixel/blob/main/LICENSE)
