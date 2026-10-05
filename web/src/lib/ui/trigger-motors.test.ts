import { describe, expect, it } from 'vitest';
import { noTriggers, overBluetooth } from './trigger-motors';

describe("an Xbox pad's trigger motors", () => {
  it('tells a pad over Bluetooth by its ids', () => {
    for (const product of [0x02e0, 0x02fd, 0x0b20, 0x0b05, 0x0b22, 0x0b13]) {
      expect(overBluetooth({ vendor: 0x045e, product })).toBe(true);
    }
    expect(overBluetooth({ vendor: 0x045e, product: 0x0b12 })).toBe(false);
    expect(overBluetooth({})).toBe(false);
  });

  const usb = { vendor: 0x045e, product: 0x0b12 };
  const bluetooth = { vendor: 0x045e, product: 0x0b13 };

  it('run wherever their source can play them, but over Bluetooth on Windows', () => {
    expect(noTriggers({ source: 'gamepad', ...usb }, 'write', true)).toBeUndefined();
    expect(noTriggers({ source: 'gamepad' }, 'write', true)).toBeUndefined();
    expect(noTriggers({ source: 'engine', ...usb }, 'write', true)).toBeUndefined();
    // Chrome still offers them over Bluetooth on Windows, which leaves them still; a Mac runs
    // them there.
    expect(noTriggers({ source: 'gamepad', ...bluetooth }, 'write', true)).toBe('bluetooth');
    expect(noTriggers({ source: 'gamepad', ...bluetooth }, 'write', false)).toBeUndefined();
    expect(noTriggers({ source: 'engine', ...bluetooth }, 'none', false)).toBe('bluetooth');
  });

  it('wait for a press in the app, and say the browser cannot play them elsewhere', () => {
    expect(noTriggers({ source: 'engine', ...usb }, 'none', true)).toBe('press');
    expect(noTriggers({ source: 'gamepad', ...usb }, 'none', false)).toBe('browser');
    expect(noTriggers({ source: 'gamepad', ...bluetooth }, 'none', false)).toBe('browser');
  });
});
