// The report Windows writes for a pad on either of its Xbox drivers (docs/plan.md, WebHID: opt-in,
// pad by pad). Windows makes a HID device for each such pad and writes its report itself, the same
// for every pad: the two sticks on X, Y, Rx and Ry and both triggers on Z, each at 16 bits, ten
// buttons, a hat, and 18 bits of padding, in 14 bytes with no report id, and no guide button. A
// pad on the Xbox One driver has the device at `045e:02ff`; one on the Xbox 360 driver, as most
// third-party pads' XInput modes are, has it at the pad's own ids and under whatever name its
// maker registered, as a GameSir G7 Pro 8K's "Controller (Xbox 360 Controller for Windows)" at
// `3537:10b7` and a Beitong's "Controller (BEITONG A1N2 XINPUT GAMEPAD )" at `045e:028e`. So only
// the report says a device is one, and one map names every such device's controls
// (web/models/overrides.json, `045e:02ff`).

import type { HidDescription } from '../contract';

/** Generic Desktop's X, Y, Z, Rx and Ry, each of which the report declares once, at 16 bits. */
const AXES: readonly number[] = [0x1_0030, 0x1_0031, 0x1_0032, 0x1_0033, 0x1_0034];
const HAT = 0x1_0039;
const FIRST_BUTTON = 0x9_0001;
const BUTTONS = 10;
/** The report's length in bytes, its padding included. */
const BYTES = 14;

/** Whether a HID device's descriptor declares exactly the report Windows writes for a pad on its
 * Xbox drivers, in whatever order its items come. */
export function isXInputReport(hid: HidDescription | undefined): boolean {
  if (hid?.collections.length !== 1) return false;
  const [collection] = hid.collections;
  if (collection.usagePage !== 1 || collection.usage !== 5) return false;
  const reports = collection.inputReports;
  if (reports.length !== 1 || reports[0][0] !== 0 || reports[0][1] !== BYTES) return false;
  const items = (collection.items ?? []).filter((item) => !item.isConstant);
  if (items.length !== AXES.length + 2) return false;
  const axes = new Set<number>();
  let buttons = false;
  let hat = false;
  for (const item of items) {
    const usage = item.usages?.length === 1 ? item.usages[0] : undefined;
    if (usage !== undefined && AXES.includes(usage)) {
      if (item.reportSize !== 16 || item.reportCount !== 1) return false;
      axes.add(usage);
    } else if (usage === HAT) {
      if (item.reportSize !== 4 || item.reportCount !== 1) return false;
      hat = true;
    } else if (
      item.usageMinimum === FIRST_BUTTON &&
      item.usageMaximum === FIRST_BUTTON + BUTTONS - 1 &&
      item.reportSize === 1 &&
      item.reportCount === BUTTONS
    ) {
      buttons = true;
    } else {
      return false;
    }
  }
  return axes.size === AXES.length && buttons && hat;
}
