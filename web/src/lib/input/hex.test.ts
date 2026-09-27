import { describe, expect, it } from 'vitest';
import { fromHex, toHex } from './hex';

describe('hex', () => {
  it('turns bytes into hexadecimal and back', () => {
    const data = new DataView(Uint8Array.from([0, 9, 0xab, 0xff]).buffer);
    expect(toHex(data)).toBe('0009abff');
    expect([...new Uint8Array(fromHex('0009abff').buffer)]).toEqual([0, 9, 0xab, 0xff]);
    expect(() => fromHex('0g')).toThrow();
    expect(() => fromHex('abc')).toThrow();
  });
});
