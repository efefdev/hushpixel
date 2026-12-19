// Node side of the Python <-> JavaScript compatibility test (driven by tests/test_interop.py).
// Raw image files: 8-byte header (uint32 LE width, height) followed by RGB bytes.
import { readFileSync, writeFileSync } from 'node:fs';
import { embed, extract } from '../web/hushpixel.js';

const [, , cmd, path, passphrase, arg] = process.argv;

function readRaw(p) {
  const b = readFileSync(p);
  const width = b.readUInt32LE(0), height = b.readUInt32LE(4);
  return { width, height, data: new Uint8Array(b.buffer, b.byteOffset + 8, width * height * 3) };
}

function writeRaw(p, img) {
  const out = Buffer.alloc(8 + img.width * img.height * 3);
  out.writeUInt32LE(img.width, 0); out.writeUInt32LE(img.height, 4);
  for (let i = 0; i < img.width * img.height; i++) {
    out[8 + i * 3] = img.data[i * 4]; out[9 + i * 3] = img.data[i * 4 + 1]; out[10 + i * 3] = img.data[i * 4 + 2];
  }
  writeFileSync(p, out);
}

if (cmd === 'extract') {
  const msg = await extract(readRaw(path), passphrase);
  process.stdout.write(JSON.stringify({ message: msg }));
} else if (cmd === 'embed') {
  const out = await embed(readRaw(path), passphrase, arg);
  writeRaw(path + '.out', out);
  process.stdout.write(JSON.stringify({ ok: true }));
}
