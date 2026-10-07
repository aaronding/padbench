import { describe, expect, it } from 'vitest';
import type { Recognition } from '$lib/model/models';
import { presentsAsXbox, xboxMotorsShow } from './xbox';

const known = (id?: string) => ({ model: id ? ({ id } as Recognition['model']) : undefined });

describe("Xbox's stage", () => {
  it('is for a pad with the ids Chrome offers trigger-rumble to, whoever made it', () => {
    for (const product of [0x02d1, 0x02dd, 0x02e3, 0x02ea, 0x02e0, 0x02fd, 0x0b06, 0x0b20]) {
      expect(presentsAsXbox({ vendor: 0x045e, product }, known(), false)).toBe(true);
    }
    for (const product of [0x0b00, 0x0b05, 0x0b22, 0x0b12, 0x0b13]) {
      expect(presentsAsXbox({ vendor: 0x045e, product }, known(), false)).toBe(true);
    }
    // 8BitDo's Pro 2 presents an Xbox One S pad's Bluetooth ids in its X-input mode.
    expect(presentsAsXbox({ vendor: 0x045e, product: 0x02e0 }, known('8bitdo-pro-2'), false)).toBe(
      true
    );
  });

  it('is for the device Windows makes for a wired one, as WebHID reads it', () => {
    expect(presentsAsXbox({ vendor: 0x045e, product: 0x02ff }, known(), false)).toBe(true);
  });

  it("is for no other pad's ids, whatever it is recognised as or its actuator lists", () => {
    expect(presentsAsXbox({ vendor: 0x045e, product: 0x028e }, known(), true)).toBe(false);
    expect(
      presentsAsXbox(
        { vendor: 0x0e6f, product: 0x02a4 },
        known('microsoft-xbox-one-controller'),
        true
      )
    ).toBe(false);
  });

  it('is, for a pad with no ids, for the models with trigger motors, or an actuator listing them', () => {
    expect(presentsAsXbox({}, known('microsoft-xbox-wireless-controller'), false)).toBe(true);
    expect(presentsAsXbox({}, known('microsoft-xbox-elite-series-2'), false)).toBe(true);
    // Chrome on Windows reads a wired one as an XInput pad, as it reads an Xbox 360 pad, whose
    // actuator lists only the dual rumble.
    expect(presentsAsXbox({}, known('microsoft-xbox-360-controller'), true)).toBe(true);
    expect(presentsAsXbox({}, known('microsoft-xbox-360-controller'), false)).toBe(false);
    expect(presentsAsXbox({}, known(), false)).toBe(false);
    const presenting = {
      presenting: { id: 'microsoft-xbox-one-controller' } as Recognition['model']
    };
    expect(presentsAsXbox({}, presenting, false)).toBe(true);
  });
});

describe("Xbox's motor test", () => {
  it('shows wherever the source plays any of its motors, never for a recording', () => {
    expect(xboxMotorsShow({}, true)).toBe(true);
    expect(xboxMotorsShow({}, false)).toBe(false);
    expect(xboxMotorsShow({ recording: 'recorded.jsonl' }, true)).toBe(false);
  });
});
