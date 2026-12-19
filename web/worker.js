import { embed, extract } from './hushpixel.js';

async function decode(blob) {
  const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0);
  bmp.close();
  return g.getImageData(0, 0, c.width, c.height);
}

async function encode(img, type, quality) {
  const c = new OffscreenCanvas(img.width, img.height);
  c.getContext('2d').putImageData(new ImageData(img.data, img.width, img.height), 0, 0);
  return c.convertToBlob({ type, quality });
}

function psnr(a, b) {
  let s = 0, n = 0;
  for (let i = 0; i < a.length; i += 4) {
    for (let k = 0; k < 3; k++) { const d = a[i + k] - b[i + k]; s += d * d; }
    n += 3;
  }
  return s === 0 ? Infinity : 10 * Math.log10((255 * 255) / (s / n));
}

const progress = (stage, value) => self.postMessage({ progress: stage, value });

self.onmessage = async ({ data: job }) => {
  try {
    if (job.op === 'embed') {
      const src = await decode(job.file);
      const type = job.format === 'png' ? 'image/png' : 'image/jpeg';
      const simulate = type === 'image/jpeg' ? async (im) => decode(await encode(im, type, 0.95)) : undefined;
      const out = await embed(src, job.passphrase, job.message, { simulate, onProgress: progress });
      const blob = await encode(out, type, 0.95);
      progress('verify');
      const back = await decode(blob);
      const verified = (await extract(back, job.passphrase)) === job.message.normalize('NFC');
      self.postMessage({ ok: true, blob, verified, psnr: psnr(src.data, back.data), width: src.width, height: src.height });
    } else {
      const img = await decode(job.file);
      const message = await extract(img, job.passphrase, { onProgress: progress });
      self.postMessage({ ok: true, message, width: img.width, height: img.height });
    }
  } catch (e) {
    self.postMessage({ ok: false, error: e.message || String(e) });
  }
};
