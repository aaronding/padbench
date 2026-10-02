// The checksum Sony's pads put at the end of every Bluetooth report: the standard CRC-32 (the
// one zlib and PNG use), taken over a seed byte for the kind of report, input, output or feature,
// then the report id, then the report up to the checksum, stored little-endian in its last four
// bytes.

/** The seed byte of an input report, from the pad to the computer, of an output report, from the
 * computer to the pad, and of a feature report the computer reads. */
export const INPUT_SEED = 0xa1;
export const OUTPUT_SEED = 0xa2;
export const FEATURE_SEED = 0xa3;

const TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  TABLE[n] = c >>> 0;
}

function update(crc: number, byte: number): number {
  return TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
}

/** The CRC-32 of `seed`, `id`, then the first `length` bytes of `data`. */
export function sonyCrc(seed: number, id: number, data: DataView, length: number): number {
  let crc = update(update(0xffffffff, seed), id);
  for (let i = 0; i < length; i++) crc = update(crc, data.getUint8(i));
  return (crc ^ 0xffffffff) >>> 0;
}

/** Whether a report `length` bytes long ends in its checksum: its own length, since Windows may
 * pad a report to the length of the device's longest. An input report, unless `seed` says
 * otherwise. */
export function sonyCrcMatches(
  id: number,
  data: DataView,
  length = data.byteLength,
  seed = INPUT_SEED
): boolean {
  const end = length - 4;
  if (end < 0 || length > data.byteLength) return false;
  return sonyCrc(seed, id, data, end) === data.getUint32(end, true);
}

/** Puts an output report's checksum in its last four bytes, taken over the rest. */
export function signOutput(id: number, data: Uint8Array): void {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const end = data.byteLength - 4;
  view.setUint32(end, sonyCrc(OUTPUT_SEED, id, view, end), true);
}
