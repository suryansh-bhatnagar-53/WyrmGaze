// Not a test: a small PNG reader for the art tests (assets.test.ts compares the Forge's two layouts
// pixel by pixel). No library: a PNG is a list of chunks, and its pixels are zlib-compressed rows,
// each with a one-byte filter. Node's own zlib inflates them (scripts/publicFiles.js, since the
// project has no Node type definitions); this file undoes the filters.
// Handles what the art pipeline (Pillow) writes: 8 bits a channel, not interlaced, grey (0),
// RGB (2), palette (3, expanded to RGB) or RGBA (6).
import { inflateBytes } from '../../scripts/publicFiles.js';

export interface PngPixels {
  readonly width: number;
  readonly height: number;
  /** Values per pixel: 1 (grey), 3 (RGB, palettes too) or 4 (RGBA). */
  readonly channels: number;
  /** Row after row, `channels` bytes a pixel. */
  readonly data: Uint8Array;
}

const BYTES_PER_PIXEL: Readonly<Record<number, number>> = { 0: 1, 2: 3, 3: 1, 6: 4 };

export function decodePng(bytes: Uint8Array): PngPixels {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let width = 0;
  let height = 0;
  let colorType = -1;
  let palette: Uint8Array | null = null;
  const compressed: Uint8Array[] = [];
  // After the 8-byte signature: length (4), type (4), data, CRC (4), until IEND.
  for (let pos = 8; pos < bytes.length; ) {
    const length = view.getUint32(pos);
    const type = String.fromCharCode(...bytes.subarray(pos + 4, pos + 8));
    const data = bytes.subarray(pos + 8, pos + 8 + length);
    if (type === 'IHDR') {
      width = view.getUint32(pos + 8);
      height = view.getUint32(pos + 12);
      const [bitDepth, color, , , interlace] = data.subarray(8, 13);
      if (bitDepth !== 8 || interlace !== 0) throw new Error(`PNG: only 8-bit, non-interlaced images (got ${bitDepth} bits, interlace ${interlace})`);
      colorType = color ?? -1;
    } else if (type === 'PLTE') {
      palette = data;
    } else if (type === 'IDAT') {
      compressed.push(data);
    } else if (type === 'IEND') {
      break;
    }
    pos += 12 + length;
  }
  const bpp = BYTES_PER_PIXEL[colorType];
  if (bpp === undefined) throw new Error(`PNG: colour type ${colorType} is not handled`);

  // The IDAT chunks are one zlib stream, split up: join them, then inflate.
  const joined = new Uint8Array(compressed.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of compressed) {
    joined.set(part, at);
    at += part.length;
  }
  const raw = inflateBytes(joined);
  const stride = width * bpp;
  const rows = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const left = i >= bpp ? (rows[y * stride + i - bpp] ?? 0) : 0;
      const up = y > 0 ? (rows[(y - 1) * stride + i] ?? 0) : 0;
      const upLeft = y > 0 && i >= bpp ? (rows[(y - 1) * stride + i - bpp] ?? 0) : 0;
      rows[y * stride + i] = ((line[i] ?? 0) + predict(filter ?? 0, left, up, upLeft)) & 0xff;
    }
  }
  if (colorType !== 3) return { width, height, channels: bpp, data: rows };
  if (!palette) throw new Error('PNG: a palette image without PLTE');
  const rgb = new Uint8Array(width * height * 3);
  rows.forEach((index, i) => rgb.set(palette.subarray(index * 3, index * 3 + 3), i * 3));
  return { width, height, channels: 3, data: rgb };
}

/** The value a row filter adds back: none, left, up, average, Paeth (the PNG spec's five). */
function predict(filter: number, left: number, up: number, upLeft: number): number {
  switch (filter) {
    case 0:
      return 0;
    case 1:
      return left;
    case 2:
      return up;
    case 3:
      return Math.floor((left + up) / 2);
    case 4: {
      const p = left + up - upLeft;
      const [pa, pb, pc] = [Math.abs(p - left), Math.abs(p - up), Math.abs(p - upLeft)];
      return pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
    }
    default:
      throw new Error(`PNG: unknown row filter ${filter}`);
  }
}

/** The pixels (x, y) where two images of the same size differ in any channel. */
export function differingPixels(a: PngPixels, b: PngPixels): { x: number; y: number }[] {
  if (a.width !== b.width || a.height !== b.height || a.channels !== b.channels) throw new Error('images differ in size or channels');
  const out: { x: number; y: number }[] = [];
  for (let p = 0; p < a.width * a.height; p++) {
    for (let c = 0; c < a.channels; c++) {
      if (a.data[p * a.channels + c] !== b.data[p * b.channels + c]) {
        out.push({ x: p % a.width, y: Math.floor(p / a.width) });
        break;
      }
    }
  }
  return out;
}
