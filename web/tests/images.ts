import { inflateSync } from 'node:zlib';
import type { Locator } from '@playwright/test';

// What the 3D games' browser tests read of a view as it is drawn: its pixels, from a screenshot,
// how many colours it holds, how much of it changed, and the colour of a row of it.

/** An image's pixels, four bytes each, from a PNG of 8-bit RGB or RGBA, as screenshots are. */
export interface Image {
  width: number;
  height: number;
  rgba: Uint8Array;
}

function decode(png: Buffer): Image {
  let width = 0;
  let height = 0;
  let channels = 4;
  const compressed: Buffer[] = [];
  for (let at = 8; at < png.length;) {
    const length = png.readUInt32BE(at);
    const kind = png.toString('ascii', at + 4, at + 8);
    const data = png.subarray(at + 8, at + 8 + length);
    if (kind === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      channels = data[9] === 6 ? 4 : 3;
    } else if (kind === 'IDAT') {
      compressed.push(data);
    }
    at += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(compressed));
  const stride = width * channels;
  const rgba = new Uint8Array(width * height * 4);
  let line = new Uint8Array(stride);
  let above = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const start = y * (stride + 1);
    const filter = raw[start];
    for (let x = 0; x < stride; x++) {
      const v = raw[start + 1 + x];
      const a = x >= channels ? line[x - channels] : 0;
      const b = above[x];
      const c = x >= channels ? above[x - channels] : 0;
      line[x] = v + unfilter(filter, a, b, c);
    }
    for (let x = 0; x < width; x++) {
      for (let k = 0; k < 3; k++) rgba[(y * width + x) * 4 + k] = line[x * channels + k];
      rgba[(y * width + x) * 4 + 3] = channels === 4 ? line[x * channels + 3] : 255;
    }
    [line, above] = [above, line];
  }
  return { width, height, rgba };
}

/** What PNG's filter `filter` added to a byte, from the bytes to its left, above, and above
 * left. */
function unfilter(filter: number, a: number, b: number, c: number): number {
  switch (filter) {
    case 1:
      return a;
    case 2:
      return b;
    case 3:
      return (a + b) >> 1;
    case 4: {
      const p = a + b - c;
      const pa = Math.abs(p - a);
      const pb = Math.abs(p - b);
      const pc = Math.abs(p - c);
      return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
    }
    default:
      return 0;
  }
}

/** The view as it is drawn now. */
export async function shot(view: Locator): Promise<Image> {
  return decode(await view.screenshot());
}

/** How many colours an image holds, each channel to 5 bits. */
export function colours(image: Image): number {
  const seen = new Set<number>();
  for (let i = 0; i < image.rgba.length; i += 4) {
    seen.add(
      ((image.rgba[i] >> 3) << 10) | ((image.rgba[i + 1] >> 3) << 5) | (image.rgba[i + 2] >> 3)
    );
  }
  return seen.size;
}

/** The share of two images' pixels that differ plainly. */
export function changed(a: Image, b: Image): number {
  let count = 0;
  for (let i = 0; i < a.rgba.length; i += 4) {
    const d =
      Math.abs(a.rgba[i] - b.rgba[i]) +
      Math.abs(a.rgba[i + 1] - b.rgba[i + 1]) +
      Math.abs(a.rgba[i + 2] - b.rgba[i + 2]);
    if (d > 48) count++;
  }
  return count / (a.rgba.length / 4);
}

/** The average colour of a row of the image, as [r, g, b]. */
export function row(image: Image, y: number): [number, number, number] {
  const sum = [0, 0, 0];
  for (let x = 0; x < image.width; x++) {
    for (let k = 0; k < 3; k++) sum[k] += image.rgba[(y * image.width + x) * 4 + k];
  }
  return [sum[0] / image.width, sum[1] / image.width, sum[2] / image.width];
}
