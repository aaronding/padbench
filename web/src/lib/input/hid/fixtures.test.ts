import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { captureSteps, type CaptureFile, type CaptureStep } from './capture';
import { checkCapture, modelOf } from './fixtures';

// Guided captures from real pads, in shared/fixtures/hid/<vvvv-pppp-bus>/, read in place, so the
// engine's HID reader is checked against the same bytes later. Captures of pads padbench has no
// decoder for yet wait there for theirs.
const fixtures = new URL('../../../../../shared/fixtures/hid/', import.meta.url);

function captures(): [string, CaptureFile][] {
  const folders = readdirSync(fixtures, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
  return folders.flatMap((folder) =>
    readdirSync(new URL(`${folder}/`, fixtures))
      .filter((name) => name.endsWith('.json'))
      .map((name): [string, CaptureFile] => [
        `${folder}/${name}`,
        JSON.parse(readFileSync(new URL(`${folder}/${name}`, fixtures), 'utf8'))
      ])
  );
}

it('every capture in shared/fixtures/hid decodes as it was held, in the folder for its pad', () => {
  const problems: Record<string, string[]> = {};
  for (const [path, file] of captures()) {
    const { vendor, product, bus } = file.device;
    const found = path.startsWith(`${vendor}-${product}-${bus}/`)
      ? []
      : [`It belongs in ${vendor}-${product}-${bus}/.`];
    if (modelOf(file)) found.push(...checkCapture(file));
    if (found.length > 0) problems[path] = found;
  }
  expect(problems).toEqual({});
});

// The checker itself, against captures made up from the DualSense's layout.

/** A DualSense's USB body: sticks centred, the hat centred, lying flat (1 g on the accelerometer's
 * y), no finger on the touchpad, the battery at 8 and discharging; and `set` applied on top. */
function usb(set: Record<number, number> = {}): string {
  const bytes = new Array<number>(63).fill(0);
  bytes.splice(0, 4, 128, 128, 128, 128);
  bytes[7] = 0x08;
  bytes[24] = 0x20;
  bytes[32] = 0x80;
  bytes[36] = 0x80;
  bytes[52] = 0x08;
  for (const [at, value] of Object.entries(set)) bytes[Number(at)] = value;
  return bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** A Bluetooth DualSense's reduced report, the same way. */
function reduced(set: Record<number, number> = {}): string {
  const bytes = [128, 128, 128, 128, 0x08, 0, 0, 0, 0];
  for (const [at, value] of Object.entries(set)) bytes[Number(at)] = value;
  return bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
}

const step = (key: CaptureStep['key']) => captureSteps({}).find((s) => s.key === key)!;
const mute: CaptureStep = { key: 'misc1', buttons: ['misc1'], axes: {} };

function capture(
  bus: 'usb' | 'bluetooth',
  steps: [CaptureStep, string][],
  inputReports: [number, number][] = bus === 'usb'
    ? [[1, 63]]
    : [
        [1, 9],
        [0x31, 77]
      ]
): CaptureFile {
  return {
    padbench_capture: 1,
    date: '2026-09-27',
    device: {
      vendor: '054c',
      product: '0ce6',
      bus,
      collections: [{ usagePage: 1, usage: 5, inputReports }]
    },
    steps: steps.map(([s, data]) => ({ ...s, reports: [{ id: 1, data }] }))
  };
}

describe('checkCapture', () => {
  it('passes a capture the decoder reads as it was held', () => {
    const file = capture('usb', [
      [step('rest'), usb({ 0: 131, 3: 124 })],
      [step('south'), usb({ 7: 0x28 })],
      [step('dpad_up'), usb({ 7: 0x00 })],
      [step('left_trigger_max'), usb({ 4: 255 })],
      [step('lefty_min'), usb({ 1: 0 })],
      [step('rightx_max'), usb({ 2: 255, 3: 150 })],
      [mute, usb({ 9: 0x04 })]
    ]);
    expect(checkCapture(file)).toEqual([]);
  });

  it('names a button read as the wrong one', () => {
    const file = capture('usb', [[step('east'), usb({ 7: 0x28 })]]);
    expect(checkCapture(file)).toEqual([
      'east, report 1 (0x01): south held.',
      'east, report 1 (0x01): east not held.'
    ]);
  });

  it('names an axis short of the end it was held at, or read as another axis', () => {
    const short = capture('usb', [[step('leftx_max'), usb({ 0: 200 })]]);
    expect(checkCapture(short)).toEqual([
      'leftx_max, report 1 (0x01): leftx at 0.57, not at its max.'
    ]);
    const swapped = capture('usb', [[step('leftx_max'), usb({ 1: 255 })]]);
    expect(checkCapture(swapped)).toEqual([
      'leftx_max, report 1 (0x01): leftx at 0.00, not at its max.',
      'leftx_max, report 1 (0x01): lefty at 1.00.'
    ]);
  });

  it('holds the rest step to rest, with room for a drifting stick', () => {
    const drifting = capture('usb', [[step('rest'), usb({ 0: 150 })]]);
    expect(checkCapture(drifting)).toEqual([]);
    const pushed = capture('usb', [[step('rest'), usb({ 0: 200, 5: 40 })]]);
    expect(checkCapture(pushed)).toEqual([
      'rest, report 1 (0x01): leftx at 0.57, not at rest.',
      'rest, report 1 (0x01): right_trigger at 0.16, not at rest.'
    ]);
  });

  it('holds touch, motion and the battery to how the pad was held', () => {
    const touchpad: CaptureStep = { key: 'touchpad', buttons: ['touchpad'], axes: {} };
    // A finger lands as contact 0, number 5, at 960, 540: the middle of the surface.
    const finger = { 32: 0x05, 33: 0xc0, 34: 0xc3, 35: 0x21 };
    expect(checkCapture(capture('usb', [[touchpad, usb({ 9: 0x02, ...finger })]]))).toEqual([]);
    expect(checkCapture(capture('usb', [[touchpad, usb({ 9: 0x02 })]]))).toEqual([
      'touchpad, report 1 (0x01): no finger on the touchpad.'
    ]);
    expect(checkCapture(capture('usb', [[step('rest'), usb(finger)]]))).toEqual([
      'rest, report 1 (0x01): a finger on contact 0 at rest.'
    ]);
    // The accelerometer read from the wrong bytes, the gyroscope spinning, a status unknown.
    expect(
      checkCapture(capture('usb', [[step('rest'), usb({ 24: 0, 16: 0x40, 52: 0x38 })]]))
    ).toEqual([
      'rest, report 1 (0x01): the accelerometer at 0.00 g.',
      "rest, report 1 (0x01): the gyroscope's axis 0 at 1000°/s.",
      'rest, report 1 (0x01): a battery status it cannot read.'
    ]);
  });

  it('lets a control the report leaves out light nothing else', () => {
    // Mute over Bluetooth's reduced report, which has no Mute: nothing may read as held.
    expect(checkCapture(capture('bluetooth', [[mute, reduced()]]))).toEqual([]);
    expect(checkCapture(capture('bluetooth', [[mute, reduced({ 6: 0x01 })]]))).toEqual([
      'misc1, report 1 (0x01): guide held.'
    ]);
  });

  it('checks the bus against the descriptor, and every report against a format', () => {
    const wrongBus = capture('bluetooth', [[step('rest'), reduced()]], [[1, 63]]);
    expect(checkCapture(wrongBus)).toEqual([
      'The descriptor gives the bus as usb, but it was captured over bluetooth.'
    ]);
    const unknown = capture('usb', [[step('rest'), '0000']]);
    expect(checkCapture(unknown)).toEqual([
      'rest, report 1 (0x01): no format for 2 bytes over usb.'
    ]);
  });

  it('reports a damaged report, and a pad or version it cannot check', () => {
    const full = capture('bluetooth', []);
    full.steps.push({ ...step('rest'), reports: [{ id: 0x31, data: '00'.repeat(77) }] });
    expect(checkCapture(full)).toEqual(['rest, report 1 (0x31): read as damaged.']);
    const other = capture('usb', []);
    other.device.product = '0000';
    expect(checkCapture(other)).toEqual(['No decoder for 054c:0000.']);
    expect(modelOf(other)).toBeUndefined();
    const newer = { ...capture('usb', []), padbench_capture: 2 } as unknown as CaptureFile;
    expect(checkCapture(newer)).toEqual([
      'A capture of version 2, which this checker does not know.'
    ]);
  });
});
