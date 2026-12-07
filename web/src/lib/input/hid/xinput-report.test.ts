import { describe, expect, it } from 'vitest';
import type { HidDescription, HidItem } from '../contract';
import { isXInputReport } from './xinput-report';

const item = (size: number, count: number, rest: Partial<HidItem>): HidItem => ({
  reportId: 0,
  reportSize: size,
  reportCount: count,
  logicalMinimum: 0,
  logicalMaximum: -1,
  isConstant: false,
  isArray: false,
  isAbsolute: true,
  hasNull: false,
  ...rest
});

/** The items Chrome and Edge on Windows gave, through WebHID, for three pads in their XInput
 * modes on Windows' Xbox 360 driver, alike but for their names and ids: a GameSir G7 Pro 8K
 * (`3537:10b7`), a GameSir Tarantula Pro (`3537:1050`) and a Beitong (`045e:028e`). */
const ITEMS: HidItem[] = [
  item(16, 1, { usages: [0x1_0030] }),
  item(16, 1, { usages: [0x1_0031] }),
  item(16, 1, { usages: [0x1_0033] }),
  item(16, 1, { usages: [0x1_0034] }),
  item(16, 1, { usages: [0x1_0032] }),
  item(1, 10, { usageMinimum: 0x9_0001, usageMaximum: 0x9_000a, logicalMaximum: 0 }),
  item(4, 1, { usages: [0x1_0039], logicalMinimum: 1, logicalMaximum: 8, hasNull: true }),
  item(18, 1, { logicalMaximum: 0, isConstant: true, isArray: true })
];

const device = (
  items: HidItem[] = ITEMS,
  rest: Partial<HidDescription['collections'][number]> = {}
): HidDescription => ({
  productName: 'Controller (Xbox 360 Controller for Windows)',
  collections: [{ usagePage: 1, usage: 5, inputReports: [[0, 14]], items, ...rest }]
});

describe('the report Windows writes for a pad on its Xbox drivers', () => {
  it('is known by what it declares, whatever the device is named', () => {
    expect(isXInputReport(device())).toBe(true);
    expect(
      isXInputReport({ ...device(), productName: 'Controller (BEITONG A1N2 XINPUT GAMEPAD )' })
    ).toBe(true);
  });

  it('is known with its items in another order', () => {
    expect(isXInputReport(device([...ITEMS].reverse()))).toBe(true);
  });

  it('is not a pad that declares other controls, or the same in another report', () => {
    expect(isXInputReport(undefined)).toBe(false);
    // An eleventh button, as a pad with a guide button declares.
    const eleven = ITEMS.map((i) =>
      i.usageMinimum ? { ...i, reportCount: 11, usageMaximum: 0x9_000b } : i
    );
    expect(isXInputReport(device(eleven))).toBe(false);
    // Rz beside the rest, or in place of Z.
    expect(isXInputReport(device([...ITEMS, item(16, 1, { usages: [0x1_0035] })]))).toBe(false);
    const rz = ITEMS.map((i) => (i.usages?.[0] === 0x1_0032 ? { ...i, usages: [0x1_0035] } : i));
    expect(isXInputReport(device(rz))).toBe(false);
    // Axes of 8 bits, as most pads' own descriptors declare.
    const narrow = ITEMS.map((i) => (i.reportSize === 16 ? { ...i, reportSize: 8 } : i));
    expect(isXInputReport(device(narrow))).toBe(false);
    // A report with an id, of another length, or a joystick's.
    expect(isXInputReport(device(ITEMS, { inputReports: [[1, 14]] }))).toBe(false);
    expect(isXInputReport(device(ITEMS, { inputReports: [[0, 12]] }))).toBe(false);
    expect(isXInputReport(device(ITEMS, { usage: 4 }))).toBe(false);
    // A second collection, as a pad with a keyboard or vendor interface has.
    const two = device();
    expect(isXInputReport({ ...two, collections: [...two.collections, ...two.collections] })).toBe(
      false
    );
  });
});
