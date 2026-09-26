import { describe, expect, it } from 'vitest';
import { INPUT_SEED, sonyCrc, sonyCrcMatches } from './crc32';

const bytes = (...values: number[]) => new DataView(new Uint8Array(values).buffer);

describe('sonyCrc', () => {
  it('is the standard CRC-32 of the seed, the id and the data', () => {
    // CRC-32's check value: the CRC of the ASCII digits 1 to 9 is cbf43926.
    const digits = [...'3456789'].map((c) => c.charCodeAt(0));
    expect(sonyCrc(0x31, 0x32, bytes(...digits), digits.length)).toBe(0xcbf43926);
  });

  it('matches a report whose last four bytes are its checksum, little-endian', () => {
    const report = new DataView(new ArrayBuffer(12));
    for (let i = 0; i < 8; i++) report.setUint8(i, i * 17);
    report.setUint32(8, sonyCrc(INPUT_SEED, 0x31, report, 8), true);
    expect(sonyCrcMatches(0x31, report)).toBe(true);

    // One flipped bit, or another report id, and it no longer matches.
    report.setUint8(3, report.getUint8(3) ^ 1);
    expect(sonyCrcMatches(0x31, report)).toBe(false);
    report.setUint8(3, report.getUint8(3) ^ 1);
    expect(sonyCrcMatches(0x11, report)).toBe(false);
  });

  it('never matches a report too short to hold one', () => {
    expect(sonyCrcMatches(0x31, bytes(1, 2, 3))).toBe(false);
  });
});
