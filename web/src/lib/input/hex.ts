// Bytes as lowercase hexadecimal, two digits each: how raw reports cross the engine's pipe and
// how the guided capture saves them.

export function toHex(data: DataView): string {
  let hex = '';
  for (let i = 0; i < data.byteLength; i++) hex += data.getUint8(i).toString(16).padStart(2, '0');
  return hex;
}

/** The bytes of `hex`, which must be lowercase hexadecimal, two digits to a byte. */
export function fromHex(hex: string): DataView {
  if (!HEX.test(hex)) throw new Error(`Not bytes in hexadecimal: ${hex}`);
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return new DataView(bytes.buffer);
}

export const HEX = /^(?:[0-9a-f]{2})*$/;
