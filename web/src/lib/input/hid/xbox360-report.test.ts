import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { HidDescription, HidItem } from '../contract';
import { nameControls } from '../control-map';
import type { ModelsFile } from '$lib/model/models';
import { genericModel } from './generic';
import { opensWithPadding, withFirstByte } from './reader';

// The Xbox 360 controller's own report, as a Mac presents a pad that speaks its protocol at
// Microsoft's ids (docs/plan.md, WebHID: opt-in, pad by pad): declared in 20 bytes, passed on in
// 19, and named by the map of `045e:028e` in web/models/overrides.json.

const XBOX_360_REPORT_BYTES = 20;
const models = JSON.parse(
  readFileSync(new URL('../../../../static/models.json', import.meta.url), 'utf8')
) as ModelsFile;
const XBOX_360_REPORT_MAP = models.ids['045e:028e'].controls!.hid!;
const restoreXbox360Report = (data: DataView) => withFirstByte(data, opensWithPadding(device()));

const item = (size: number, count: number, rest: Partial<HidItem>): HidItem => ({
  reportId: 0,
  reportSize: size,
  reportCount: count,
  logicalMinimum: 0,
  logicalMaximum: 1,
  isConstant: false,
  isArray: false,
  isAbsolute: true,
  hasNull: false,
  ...rest
});

/** The items Chrome on a Mac gave, through WebHID, for a Beitong A1N2 in its XInput mode, at
 * Microsoft's `045e:028e`. */
const ITEMS: HidItem[] = [
  item(8, 2, { usages: [0x1_003f, 0x1_003b], logicalMaximum: 0, isConstant: true, isArray: true }),
  item(1, 4, { usageMinimum: 0x9_000c, usageMaximum: 0x9_000f }),
  item(1, 4, { usages: [0x9_0009, 0x9_000a, 0x9_0007, 0x9_0008] }),
  item(1, 3, { usages: [0x9_0005, 0x9_0006, 0x9_000b] }),
  item(1, 1, { isConstant: true, isArray: true }),
  item(1, 4, { usageMinimum: 0x9_0001, usageMaximum: 0x9_0004 }),
  item(8, 2, { usages: [0x1_0032, 0x1_0035], logicalMaximum: 255 }),
  item(16, 2, { usages: [0x1_0030, 0x1_0031], logicalMinimum: -32768, logicalMaximum: 32767 }),
  item(16, 2, { usages: [0x1_0033, 0x1_0034], logicalMinimum: -32768, logicalMaximum: 32767 }),
  item(8, 6, { logicalMinimum: -32768, logicalMaximum: 32767, isConstant: true, isArray: true })
];

const device = (
  items: HidItem[] = ITEMS,
  rest: Partial<HidDescription['collections'][number]> = {}
): HidDescription => ({
  productName: 'BEITONG A1N2 XINPUT GAMEPAD ',
  collections: [{ usagePage: 1, usage: 5, inputReports: [[0, 20]], items, ...rest }]
});

/** A report as the pad sends it over USB, less the 0 it opens with, as Chrome on a Mac passes it
 * on: its length, then the two bytes of buttons, the triggers and the sticks. */
function sent(change: (view: DataView) => void = () => {}): DataView {
  const view = new DataView(new ArrayBuffer(XBOX_360_REPORT_BYTES - 1));
  view.setUint8(0, 0x14);
  change(view);
  return view;
}

describe("the Xbox 360 controller's own report, as a Mac presents it", () => {
  it('is one that can come without its first byte, by what its descriptor opens with', () => {
    expect(opensWithPadding(device())).toBe(20);
    // A report that opens with a control, or with less than a byte of padding.
    expect(opensWithPadding(device(ITEMS.slice(1)))).toBeUndefined();
    const bits = [item(4, 1, { isConstant: true, isArray: true }), ...ITEMS.slice(1)];
    expect(opensWithPadding(device(bits))).toBeUndefined();
    // A report with an id, a second report, or a second collection.
    expect(opensWithPadding(device(ITEMS, { inputReports: [[1, 20]] }))).toBeUndefined();
    expect(
      opensWithPadding(
        device(ITEMS, {
          inputReports: [
            [0, 20],
            [2, 8]
          ]
        })
      )
    ).toBeUndefined();
    const two = device();
    expect(
      opensWithPadding({ ...two, collections: [...two.collections, ...two.collections] })
    ).toBeUndefined();
    expect(opensWithPadding({ ...two, collections: [] })).toBeUndefined();
  });

  it('gets back the byte it came without, and is left alone at any other length', () => {
    const whole = restoreXbox360Report(sent((view) => view.setUint8(3, 0xff)));
    expect(whole.byteLength).toBe(20);
    expect([whole.getUint8(0), whole.getUint8(1), whole.getUint8(4)]).toEqual([0, 0x14, 0xff]);
    // A view into a longer buffer is read from where it starts.
    const inside = new Uint8Array(24);
    inside.set([0x14, 0x01], 2);
    const from = restoreXbox360Report(new DataView(inside.buffer, 2, 19));
    expect([from.getUint8(1), from.getUint8(2)]).toEqual([0x14, 0x01]);
    const full = new DataView(new ArrayBuffer(20));
    expect(restoreXbox360Report(full)).toBe(full);
    const short = new DataView(new ArrayBuffer(18));
    expect(restoreXbox360Report(short)).toBe(short);
    // A device whose report does not open with padding keeps a short report as it came.
    const sentShort = sent();
    expect(withFirstByte(sentShort, undefined)).toBe(sentShort);
  });

  it('reads each control where the pad put it, named by its one map', () => {
    const model = genericModel(0x045e, 0x028e, device().collections)!;
    const [format] = model.formats;
    const naming = nameControls(format, XBOX_360_REPORT_MAP)!;
    const buttons = naming.buttons.map(({ id }) => id);
    const axes = naming.axes.map(({ id }) => id);
    expect(buttons).toHaveLength(15);
    expect(buttons.every((id) => !id.startsWith('button'))).toBe(true);
    expect([...axes].sort()).toEqual(
      ['left_trigger', 'leftx', 'lefty', 'right_trigger', 'rightx', 'righty'].sort()
    );
    // Both sticks' y turned round: the pad's runs up.
    const inverted = naming.axes.filter((axis) => axis.inverted).map(({ id }) => id);
    expect(inverted.sort()).toEqual(['lefty', 'righty']);

    const read = (change: (view: DataView) => void) => {
      const held = new Uint8Array(format.buttons.length);
      const values = new Int32Array(format.axes.length);
      expect(format.read(restoreXbox360Report(sent(change)), held, values)).toBe(true);
      const names = format.buttons.flatMap(({ id }, i) =>
        held[i] ? [XBOX_360_NAMES.get(id) ?? id] : []
      );
      const value = (named: string) =>
        values[format.axes.findIndex(({ id }) => XBOX_360_NAMES.get(id) === named)];
      return { names, value };
    };
    // The left trigger pulled all the way holds no button, and moves no other axis.
    const lt = read((view) => view.setUint8(3, 0xff));
    expect(lt.names).toEqual([]);
    expect(lt.value('left_trigger')).toBe(255);
    expect(lt.value('right_trigger')).toBe(0);
    expect(read((view) => view.setUint8(4, 0xff)).value('right_trigger')).toBe(255);
    // Up on the d-pad, Start, the right shoulder button, Guide and A, each alone.
    expect(read((view) => view.setUint8(1, 0x01)).names).toEqual(['dpad_up']);
    expect(read((view) => view.setUint8(1, 0x10)).names).toEqual(['start']);
    expect(read((view) => view.setUint8(2, 0x02)).names).toEqual(['right_shoulder']);
    expect(read((view) => view.setUint8(2, 0x04)).names).toEqual(['guide']);
    expect(read((view) => view.setUint8(2, 0x10)).names).toEqual(['south']);
    // Each stick alone, pushed right and up.
    const left = read((view) => {
      view.setInt16(5, 32767, true);
      view.setInt16(7, 32767, true);
    });
    expect([left.value('leftx'), left.value('lefty')]).toEqual([32767, 32767]);
    expect([left.value('rightx'), left.value('righty'), left.value('right_trigger')]).toEqual([
      0, 0, 0
    ]);
    const right = read((view) => view.setInt16(9, -32768, true));
    expect([right.value('rightx'), right.value('leftx'), right.value('lefty')]).toEqual([
      -32768, 0, 0
    ]);
  });
});

/** The map's names, by the numbered control each stands for. */
const XBOX_360_NAMES = new Map(
  Object.entries(XBOX_360_REPORT_MAP.map).map(([named, numbered]) => [
    (numbered ?? '').replace('~', ''),
    named
  ])
);
