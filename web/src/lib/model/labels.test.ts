import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { STANDARD_BUTTONS, type AxisInfo, type DeviceMessage } from '$lib/input/contract';
import { gamepadLayout } from '$lib/input/gamepad';
import { CONTROL_ORDER, controlLabel, deviceLabel, labelSetOf, shownControls } from './labels';

// The engine's declaration of an XInput pad, from the samples every side's tests read.
const devices = new URL('../../../../shared/protocol/messages/devices.jsonl', import.meta.url);
const xinput = readFileSync(devices, 'utf8')
  .split('\n')
  .filter(Boolean)
  .map((line) => JSON.parse(line) as DeviceMessage)
  .find((message) => message.type === 'device' && message.id === 4)!;

const labels = (device: Parameters<typeof shownControls>[0]) =>
  shownControls(device).map(({ control }) => controlLabel(control));

const XBOX_ORDER = [
  'A',
  'B',
  'X',
  'Y',
  'LB',
  'RB',
  'LT',
  'RT',
  'View',
  'Menu',
  'LS',
  'RS',
  '↑',
  '↓',
  '←',
  '→',
  'Xbox'
];

describe('CONTROL_ORDER', () => {
  it('places every standard button and both triggers once', () => {
    expect([...CONTROL_ORDER].sort()).toEqual(
      [...STANDARD_BUTTONS, 'left_trigger', 'right_trigger'].sort()
    );
  });
});

describe('shownControls', () => {
  it('shows an XInput pad from the engine as Xbox prints it, triggers and all', () => {
    expect(xinput.buttons).toHaveLength(15);
    expect(labels(xinput)).toEqual(XBOX_ORDER);
    // Each control is still found by its index in the device's own lists.
    const shown = shownControls(xinput);
    expect(shown[0]).toEqual({ kind: 'button', index: 0, control: xinput.buttons[0] });
    expect(shown[6]).toEqual({ kind: 'trigger', index: 4, control: xinput.axes[4] });
    expect(shown[8]).toEqual({ kind: 'button', index: 4, control: xinput.buttons[4] });
    expect(shown[16]).toEqual({ kind: 'button', index: 14, control: xinput.buttons[14] });
  });

  it('shows the same pad through the Gamepad API in the same order', () => {
    const pad = {
      mapping: 'standard' as GamepadMappingType,
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
      axes: [0, 0, 0, 0]
    };
    const layout = gamepadLayout(pad, 0x045e);
    expect(labels(layout)).toEqual(XBOX_ORDER);
    expect(shownControls(layout).map(({ control }) => control.raw)).toEqual([
      'B0',
      'B1',
      'B2',
      'B3',
      'B4',
      'B5',
      'B6',
      'B7',
      'B8',
      'B9',
      'B10',
      'B11',
      'B12',
      'B13',
      'B14',
      'B15',
      'B16'
    ]);
  });

  it('puts numbered buttons after the named ones, by number, and shows no other axis', () => {
    const numbered = (n: number) => ({ id: `button${n}` as const, raw: `B${n}` });
    const axis: AxisInfo = {
      id: 'axis0',
      raw: 'A0',
      min: -1,
      max: 1,
      center: 0,
      inverted: false
    };
    const device = {
      buttons: [
        numbered(10),
        numbered(2),
        { id: 'misc6' as const },
        numbered(0),
        { id: 'guide' as const }
      ],
      axes: [axis, { ...axis, id: 'leftx' as const }]
    };
    expect(shownControls(device).map(({ control }) => control.id)).toEqual([
      'guide',
      'misc6',
      'button0',
      'button2',
      'button10'
    ]);
  });
});

// When nothing recognises the pad, or before models.json is read, the vendor alone picks the
// label set, the same from every source.
describe('labelSetOf', () => {
  it('gives Sony pads PlayStation labels, Nintendo pads Nintendo labels, and every other Xbox', () => {
    expect(labelSetOf({ vendor: 0x054c })).toBe('playstation');
    expect(labelSetOf({ vendor: 0x057e })).toBe('nintendo');
    expect(labelSetOf({ vendor: 0x045e })).toBe('xbox');
    // XInput gives no ids.
    expect(labelSetOf({})).toBe('xbox');
  });

  it('labels a Sony pad with PlayStation symbols', () => {
    const cross = { id: 'south' as const, raw: 'B0' };
    expect(controlLabel(cross, labelSetOf({ vendor: 0x054c }))).toBe('✕');
  });
});

describe('controlLabel, for a control with nothing printed on it', () => {
  it('calls the touchpad by name rather than by where it sits in a report', () => {
    expect(controlLabel({ id: 'touchpad', raw: '[9].1' }, 'playstation')).toBe('Touchpad');
  });
});

// The PlayStation set's words are the DualSense's; the pads before it printed others.
describe('deviceLabel', () => {
  const back = { id: 'back' as const, raw: 'B8' };
  const start = { id: 'start' as const, raw: 'B9' };

  it('calls a PS4 pad’s Share button Share, and a PS5 pad’s Create', () => {
    expect(deviceLabel(back, { labels: 'playstation', printed: 'ps4' })).toBe('Share');
    expect(deviceLabel(start, { labels: 'playstation', printed: 'ps4' })).toBe('Options');
    expect(deviceLabel(back, { labels: 'playstation', printed: 'ps5' })).toBe('Create');
    expect(deviceLabel(back, { labels: 'playstation' })).toBe('Create');
  });

  it('calls a PS3 pad’s Select and Start by those names', () => {
    expect(deviceLabel(back, { labels: 'playstation', printed: 'ps3' })).toBe('Select');
    expect(deviceLabel(start, { labels: 'playstation', printed: 'ps3' })).toBe('Start');
  });

  it('calls a Switch 2 pad’s back buttons GL and GR, and its C button C', () => {
    const switch2 = { labels: 'nintendo', printed: 'switch-2' } as const;
    expect(deviceLabel({ id: 'left_paddle1', raw: '[4].3' }, switch2)).toBe('GL');
    expect(deviceLabel({ id: 'right_paddle1', raw: '[4].2' }, switch2)).toBe('GR');
    expect(deviceLabel({ id: 'misc2', raw: '[4].4' }, switch2)).toBe('C');
    expect(deviceLabel({ id: 'misc1', raw: '[4].1' }, switch2)).toBe('Capture');
    // Another pad keeps the Elite's numbers.
    expect(deviceLabel({ id: 'left_paddle1', raw: 'B19' }, { labels: 'nintendo' })).toBe('P3');
  });

  it('calls a Steam pad’s back buttons L4 to R5, its trackpads by side, and Steam and Quick Access by name', () => {
    const steam = { labels: 'xbox', printed: 'steam' } as const;
    expect(deviceLabel({ id: 'left_paddle1', raw: 'B19' }, steam)).toBe('L4');
    expect(deviceLabel({ id: 'left_paddle2', raw: 'B21' }, steam)).toBe('L5');
    expect(deviceLabel({ id: 'right_paddle1', raw: 'B18' }, steam)).toBe('R4');
    expect(deviceLabel({ id: 'right_paddle2', raw: 'B20' }, steam)).toBe('R5');
    expect(deviceLabel({ id: 'touchpad', raw: 'B22' }, steam)).toBe('Left trackpad');
    expect(deviceLabel({ id: 'misc2', raw: 'B16' }, steam)).toBe('Right trackpad');
    expect(deviceLabel({ id: 'guide', raw: 'B10' }, steam)).toBe('Steam');
    expect(deviceLabel({ id: 'misc1', raw: 'B15' }, steam)).toBe('Quick Access');
    expect(deviceLabel(back, steam)).toBe('View');
    // In another set the player chose, its words give way to the set's.
    expect(deviceLabel({ id: 'left_paddle1', raw: 'B19' }, { ...steam, labels: 'nintendo' })).toBe(
      'P3'
    );
  });

  it('keeps Xbox’s labels for a lone Joy-Con, which Chrome turns sideways', () => {
    expect(labelSetOf({ vendor: 0x057e, product: 0x2006 })).toBe('xbox');
    expect(labelSetOf({ vendor: 0x057e, product: 0x2007 })).toBe('xbox');
    expect(labelSetOf({ vendor: 0x057e, product: 0x2009 })).toBe('nintendo');
  });

  it('labels a pad in the set the player chose, without its family’s own words', () => {
    const south = { id: 'south' as const, raw: 'B0' };
    expect(deviceLabel(south, { labels: 'xbox', printed: 'ps4' })).toBe('A');
    expect(deviceLabel(back, { labels: 'xbox', printed: 'ps4' })).toBe('View');
  });
});
