// Generic HID pads: a decoder made from a controller's own report descriptor, for any controller
// padbench has no model decoder for (docs/plan.md, WebHID: opt-in, pad by pad). It reads the
// items of the device's controller collections, its gamepad, joystick or multi-axis controller,
// as WebHID gives them, or the engine from Windows, or a capture keeps them (HidItem):
//   - buttons: the Button page's, and the few pads put elsewhere, Generic Desktop's System Main
//     Menu and the Consumer page's Power, Search, Home and Back;
//   - axes: Generic Desktop's X, Y, Z, Rx, Ry, Rz, slider, dial and wheel, and the values of the
//     other pages pads use, the Simulation page's accelerator and brake among them;
//   - a hat switch, read as the d-pad's four directions;
// in every report the device numbers, each field wherever it starts, on a byte's boundary or not.
// Constants and padding, vendor-defined items, arrays and relative values are left out, and so is
// a usage a report gives twice, after its first.
//
// Controls are numbered as Chrome numbers the same pad's for its Gamepad API on Windows and macOS,
// where it reads HID itself: Button N is `button{N-1}`; X to Wheel are `axis0` to `axis8` by
// usage, with 9 the hat's, which here is the d-pad; any other axis takes the lowest number left,
// in descriptor order; and the buttons off the Button page the lowest numbers left, in the order
// above. A pad then reads with the same numbers through WebHID, through the engine, which decodes
// the same way (engine/Engine.Core/Hid/Generic.cs, both held to the device lines in
// shared/protocol/messages/generic.jsonl), and through Chrome's own Gamepad API where Chrome gives
// it no standard layout, so one map in its record names it everywhere (see ../control-map.ts).

import type { AxisId, AxisInfo, ButtonId, ButtonInfo, HidDescription, HidItem } from '../contract';
import { fieldName, readBits, type AxisSpot, type PadModel, type ReportFormat } from './formats';

const GENERIC_DESKTOP = 0x01;
const BUTTON = 0x09;
const CONTROLLER_USAGES = [0x04, 0x05, 0x08];
/** The pages whose values are axes, as Chrome takes them: Generic Desktop, Simulation, VR, Sport
 * and Game Controls. */
const LAST_AXIS_PAGE = 0x05;
/** Generic Desktop's X, the first of the usages numbered by their place, up to 0x3f. */
const X = 0x30;
const HAT = 0x39;
/** Buttons off the Button page that pads use, in the order Chrome numbers them. */
const SPECIAL_BUTTONS = [
  0x0001_0085, // Generic Desktop's System Main Menu, an Xbox One S's Xbox button over Bluetooth
  0x000c_0030, // Consumer Power, the Guide button of NVIDIA's 2015 Shield controller
  0x000c_0221, // Consumer Search, that of its 2017 one
  0x000c_0223, // Consumer Home
  0x000c_0224 // Consumer Back
];
/** As many buttons and axes as Chrome numbers. */
const BUTTONS = 128;
const AXES = 16;
/** A hat switch with more positions than this is no d-pad. */
const HAT_POSITIONS = 64;
const DPAD = ['dpad_up', 'dpad_right', 'dpad_down', 'dpad_left'] as const;

/** A field's place in its report, counted from the first bit after the report id. */
interface Field {
  report: number;
  bit: number;
  size: number;
}

/** A field that reads a value: an axis's, or a hat's position. */
interface ValueField extends Field {
  usage: number;
  signed: boolean;
  min: number;
  max: number;
}

/**
 * A generic pad's controls, as its descriptor gives them: its numbered buttons and axes, each
 * with its usage, the axes that took a number left over rather than their usage's own, and whether
 * a hat switch gives it a d-pad.
 */
export interface GenericLayout {
  readonly buttons: readonly { readonly id: ButtonId; readonly usage: number }[];
  readonly axes: readonly { readonly id: AxisId; readonly usage: number; readonly free: boolean }[];
  readonly hat: boolean;
}

/** What `layoutOf` finds: the layout, and where each control's fields are. */
interface Found {
  layout: GenericLayout;
  buttons: (Field & { index: number })[];
  axes: (ValueField & { index: number })[];
  hats: ValueField[];
  declared: { buttons: ButtonInfo[]; axes: AxisInfo[] };
}

/**
 * A field's logical range in its own width, as Chrome reads it: both ends taken as unsigned in the
 * field's bits, unsigned when that leaves the minimum below the maximum, and otherwise both signed.
 * So a maximum the descriptor wrote as the one byte 0xff, which WebHID gives as −1, reads 255 in an
 * eight-bit field. Undefined for a range that is no range, or is wider than an Int32Array holds.
 */
export function logicalRange(
  item: Pick<HidItem, 'logicalMinimum' | 'logicalMaximum'>,
  size: number
): { min: number; max: number; signed: boolean } | undefined {
  const modulus = 2 ** size;
  const wrap = (value: number) => ((value % modulus) + modulus) % modulus;
  const [low, high] = [wrap(item.logicalMinimum), wrap(item.logicalMaximum)];
  let range = { min: low, max: high, signed: false };
  if (low >= high) {
    const signed = (value: number) => (value >= modulus / 2 ? value - modulus : value);
    range = { min: signed(low), max: signed(high), signed: true };
  }
  if (range.min >= range.max || range.min < -(2 ** 31) || range.max >= 2 ** 31) return undefined;
  return range;
}

/** The usage of an item's `i`th field: its own, the last listed for any after them, or the next
 * of its range, up to the range's last. */
function usageOf(item: HidItem, i: number): number | undefined {
  if (item.usages && item.usages.length > 0)
    return item.usages[Math.min(i, item.usages.length - 1)];
  if (item.usageMinimum === undefined || item.usageMaximum === undefined) return undefined;
  return Math.min(item.usageMinimum + i, item.usageMaximum);
}

/** An axis's raw value at rest: the middle of its range, as a stick rests; a map that names it a
 * trigger rests it at its end instead (see ../control-map.ts). */
function middle(min: number, max: number): number {
  return Math.min(Math.floor((min + max + 1) / 2), max - 1);
}

/** Finds a pad's controls in its controller collections' items, or undefined where it has none. */
function layoutOf(collections: HidDescription['collections']): Found | undefined {
  // Every item, by report, in each report's order. Chromium gives a top-level collection every
  // item of its child collections too, in descriptor order, so the top level alone is complete.
  const reports = new Map<number, HidItem[]>();
  for (const collection of collections) {
    if (collection.usagePage !== GENERIC_DESKTOP) continue;
    if (!CONTROLLER_USAGES.includes(collection.usage)) continue;
    for (const item of collection.items ?? []) {
      const items = reports.get(item.reportId) ?? [];
      items.push(item);
      reports.set(item.reportId, items);
    }
  }

  const buttonFields: (Field & { usage: number })[] = [];
  const axisFields: ValueField[] = [];
  const hats: ValueField[] = [];
  for (const [report, items] of [...reports].sort(([a], [b]) => a - b)) {
    const seen = new Set<string>();
    let bit = 0;
    for (const item of items) {
      const { reportSize: size, reportCount: count } = item;
      const start = bit;
      bit += size * count;
      if (item.isConstant || item.isArray || !item.isAbsolute || size > 32) continue;
      const range = size > 1 ? logicalRange(item, size) : undefined;
      for (let i = 0; i < count; i++) {
        const usage = usageOf(item, i);
        if (usage === undefined) continue;
        const [page, id] = [usage >>> 16, usage & 0xffff];
        const field = { report, bit: start + i * size, size };
        const kind =
          size === 1
            ? page === BUTTON || SPECIAL_BUTTONS.includes(usage)
              ? 'button'
              : undefined
            : page === GENERIC_DESKTOP && id === HAT
              ? 'hat'
              : page >= GENERIC_DESKTOP && page <= LAST_AXIS_PAGE
                ? 'axis'
                : undefined;
        // A usage a report gives twice is read from its first field, as Windows reads it.
        const key = kind === 'hat' ? kind : `${kind}:${usage}`;
        if (!kind || seen.has(key) || (page === BUTTON && id === 0)) continue;
        seen.add(key);
        if (kind === 'button') buttonFields.push({ ...field, usage });
        else if (range) (kind === 'hat' ? hats : axisFields).push({ ...field, usage, ...range });
      }
    }
  }

  // Numbers, as Chrome gives them. The same usage in several reports is one control.
  const buttonNumbers = new Map<number, number>();
  for (const { usage } of buttonFields) {
    if (usage >>> 16 === BUTTON && (usage & 0xffff) <= BUTTONS) {
      buttonNumbers.set(usage, (usage & 0xffff) - 1);
    }
  }
  const takenButtons = new Set(buttonNumbers.values());
  for (const usage of SPECIAL_BUTTONS) {
    if (!buttonFields.some((field) => field.usage === usage)) continue;
    let number = 0;
    while (takenButtons.has(number)) number++;
    if (number >= BUTTONS) break;
    buttonNumbers.set(usage, number);
    takenButtons.add(number);
  }
  // Usages 0x30 to 0x3f of these pages have their own numbers, the hat's 9 among them; the rest
  // take what is left. One with its own number that another usage took first is left out, as
  // Chrome leaves it.
  const axisNumbers = new Map<number, { number: number; free: boolean }>();
  const takenAxes = new Set<number>(hats.length > 0 ? [HAT - X] : []);
  const ownSlot = (usage: number) => {
    const slot = (usage & 0xffff) - X;
    return slot >= 0 && slot < AXES ? slot : undefined;
  };
  for (const { usage } of axisFields) {
    const slot = ownSlot(usage);
    if (slot === undefined || axisNumbers.has(usage) || takenAxes.has(slot)) continue;
    axisNumbers.set(usage, { number: slot, free: false });
    takenAxes.add(slot);
  }
  for (const { usage } of axisFields) {
    if (axisNumbers.has(usage) || ownSlot(usage) !== undefined) continue;
    let number = 0;
    while (takenAxes.has(number)) number++;
    if (number >= AXES) break;
    axisNumbers.set(usage, { number, free: true });
    takenAxes.add(number);
  }

  const buttons = [...buttonNumbers].sort(([, a], [, b]) => a - b);
  const axes = [...axisNumbers].sort(([, a], [, b]) => a.number - b.number);
  const hat = hats[0];
  if (buttons.length === 0 && axes.length === 0 && !hat) return undefined;

  const first = <T extends Field & { usage: number }>(fields: T[], usage: number) =>
    fields.find((field) => field.usage === usage)!;
  const declared = {
    buttons: [
      ...buttons.map(([usage, number]): ButtonInfo => {
        const { bit, size } = first(buttonFields, usage);
        return { id: `button${number}`, raw: fieldName(bit, size) };
      }),
      ...(hat ? DPAD.map((id): ButtonInfo => ({ id, raw: fieldName(hat.bit, hat.size) })) : [])
    ],
    axes: axes.map(([usage, { number }]): AxisInfo => {
      const { bit, size, min, max } = first(axisFields, usage);
      return {
        id: `axis${number}`,
        raw: fieldName(bit, size),
        min,
        max,
        center: middle(min, max),
        inverted: false
      };
    })
  };
  const buttonIndex = new Map(buttons.map(([usage], i) => [usage, i]));
  const axisIndex = new Map(axes.map(([usage], i) => [usage, i]));
  return {
    layout: {
      buttons: buttons.map(([usage, number]) => ({ id: `button${number}`, usage })),
      axes: axes.map(([usage, { number, free }]) => ({ id: `axis${number}`, usage, free })),
      hat: hat !== undefined
    },
    buttons: buttonFields
      .filter(({ usage }) => buttonIndex.has(usage))
      .map((field) => ({ ...field, index: buttonIndex.get(field.usage)! })),
    axes: axisFields
      .filter(({ usage }) => axisIndex.has(usage))
      .map((field) => ({ ...field, index: axisIndex.get(field.usage)! })),
    hats: hat ? hats.filter((field) => field.usage === hat.usage) : [],
    declared
  };
}

/** A generic pad's controls, or undefined where its descriptor gives it none padbench reads. */
export function genericLayout(
  collections: HidDescription['collections']
): GenericLayout | undefined {
  return layoutOf(collections)?.layout;
}

/** The four d-pad directions a hat's position gives, as bits up, right, down and left, by its
 * place in the hat's range, clockwise from up: 8 positions take 45° each and 4 take 90°, and a
 * value outside the range, as a hat sends while nothing is held, gives none. */
function hatDirections(positions: number): Uint8Array {
  const directions = new Uint8Array(positions);
  for (let p = 0; p < positions; p++) {
    const angle = (p * 360) / positions;
    if (angle <= 67.5 || angle >= 292.5) directions[p] |= 1;
    if (angle >= 22.5 && angle <= 157.5) directions[p] |= 2;
    if (angle >= 112.5 && angle <= 247.5) directions[p] |= 4;
    if (angle >= 202.5 && angle <= 337.5) directions[p] |= 8;
  }
  return directions;
}

/**
 * The decoder a generic pad's descriptor makes, or undefined where it gives the pad no control
 * padbench reads. Each report id that carries a control is a format of its own, and every format
 * declares the same controls, the pad's whole set, reading only those its report carries: a pad is
 * declared once, whichever of its reports comes first. A format needs only the bytes up to its last
 * control, so a report Windows pads to its longest is read, and so is one a pad sends shorter than
 * its descriptor says, with its controls all in it. The bus is not one a descriptor tells, and such
 * a pad is not taken for gone when it goes quiet: many send only on a change.
 */
export function genericModel(
  vendor: number,
  product: number,
  collections: HidDescription['collections']
): PadModel | undefined {
  const found = layoutOf(collections);
  if (!found) return undefined;
  const { buttons, axes } = found.declared;
  const hatAt = buttons.length - (found.layout.hat ? DPAD.length : 0);
  const reports = new Set([...found.buttons, ...found.axes, ...found.hats].map((f) => f.report));
  const formats = [...reports].map((report): ReportFormat => {
    const own = <T extends Field>(fields: T[]) => fields.filter((field) => field.report === report);
    const buttonFields = own(found.buttons);
    const axisFields = own(found.axes);
    const hat = own(found.hats)[0];
    const positions = hat ? hat.max - hat.min + 1 : 0;
    const directions = hatDirections(positions <= HAT_POSITIONS ? positions : 0);
    const fields: Field[] = [...buttonFields, ...axisFields, ...(hat ? [hat] : [])];
    const bits = new Uint8Array(Math.ceil(Math.max(...fields.map((f) => f.bit + f.size)) / 8));
    const mark = ({ bit, size }: Field) => {
      for (let b = bit; b < bit + size; b++) bits[b >> 3] |= 1 << (b & 7);
    };
    buttonFields.forEach(mark);
    if (hat) mark(hat);
    const spotsAxes: AxisSpot[] = axisFields.map(({ bit, size, signed, min, max }) => ({
      bit,
      size,
      signed,
      travel: Math.ceil((max - min) / 4)
    }));
    return {
      id: report,
      length: bits.length,
      bus: 'unknown',
      reduced: false,
      afterSwitch: false,
      continuous: false,
      buttons,
      axes,
      spots: { bits, axes: spotsAxes },
      read(data, held, values) {
        for (const { bit, index } of buttonFields) held[index] = readBits(data, bit, 1);
        for (const { bit, size, signed, index } of axisFields) {
          values[index] = readBits(data, bit, size, signed);
        }
        if (hat) {
          const p = readBits(data, hat.bit, hat.size, hat.signed) - hat.min;
          const pressed = p >= 0 && p < directions.length ? directions[p] : 0;
          for (let i = 0; i < DPAD.length; i++) held[hatAt + i] = (pressed >> i) & 1;
        }
        return true;
      }
    };
  });
  return {
    vendor,
    product,
    formats,
    busOf: () => 'unknown'
  };
}
