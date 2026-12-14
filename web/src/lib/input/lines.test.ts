import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  BATTERY_STATUSES,
  BUSES,
  CAPSENSE,
  BUTTON_CHANGE_KINDS,
  EXTRA_SUPPORT,
  KEY_CODES,
  KEYBOARD_CONTROLS,
  LOG_LEVELS,
  RATE_KINDS,
  REASON_CODES,
  REPORT_RATES,
  STREAMS,
  WRITE_SUPPORT,
  type EngineMessage
} from './contract';
import { LineParser, type InvalidReason, type LineResult } from './lines';

// The samples in shared/protocol/ are read in place, so the TypeScript and C# tests check the same
// bytes. See shared/protocol/README.md for what each folder promises.
const protocol = new URL('../../../../shared/protocol/', import.meta.url);

function jsonl(folder: string): { name: string; lines: string[] }[] {
  const dir = new URL(`${folder}/`, protocol);
  return readdirSync(dir)
    .filter((name) => name.endsWith('.jsonl'))
    .map((name) => {
      // Every file ends with a newline, so the last piece after splitting is empty.
      const lines = readFileSync(new URL(name, dir), 'utf8').split('\n');
      expect(lines.pop()).toBe('');
      return { name, lines };
    });
}

const valid = jsonl('messages');
const invalid = jsonl('invalid/messages');

/**
 * Why the last line of each invalid sample is wrong, as its name says: the reason, and for the
 * broad ones a pattern the detail must match, so a line rejected for some other mistake fails.
 */
const rejections: Record<string, [InvalidReason, RegExp?]> = {
  'ack-not-ok.jsonl': ['bad_field', /^ok is true with code/],
  'after-removed.jsonl': ['removed_device'],
  'axis-assumed-and-calibrated.jsonl': [
    'bad_field',
    /^axes\[0\] is not both assumed and calibrated$/
  ],
  'axis-assumed-false.jsonl': ['bad_field', /^axes\[0\]\.assumed is true when present$/],
  'axis-calibrated-false.jsonl': ['bad_field', /^axes\[0\]\.calibrated is true when present$/],
  'axis-center-at-max.jsonl': ['bad_field', /center .* \+1 end/],
  'axis-center-at-min-inverted.jsonl': ['bad_field', /center .* \+1 end/],
  'axis-center-outside.jsonl': ['bad_field', /center .* is outside/],
  'axis-range-reversed.jsonl': ['bad_field', /min .* not below max/],
  'axis-without-range.jsonl': ['bad_field', /min .* not below max/],
  'battery-before-device.jsonl': ['out_of_order', /^p at /],
  'battery-level-above-max.jsonl': ['bad_field', /^p\.level /],
  'battery-unknown-status.jsonl': ['bad_field', /^p\.status /],
  'battery-without-declaration.jsonl': ['bad_field', /^p on device 2/],
  'capsense-above-sensors.jsonl': ['bad_field', /^k\[0\]\[1\] /],
  'capsense-declared-not-read.jsonl': [
    'bad_field',
    /^capsense is declared only when caps\.capsense is read/
  ],
  'capsense-row-length.jsonl': ['bad_field', /^k\[0\] has 3 items, not 2$/],
  'capsense-rows-out-of-order.jsonl': ['out_of_order', /^k\[1\] at /],
  'capsense-sensor-twice.jsonl': ['bad_field', /^capsense\.sensors lists left_grip twice$/],
  'capsense-unknown-sensor.jsonl': ['bad_field', /^capsense\.sensors\[0\] /],
  'capsense-without-declaration.jsonl': ['bad_field', /^k on device 1, which declares no touch/],
  'button-change-length.jsonl': ['bad_field', /^b\[0\] has 2 items/],
  'button-id-negative.jsonl': ['bad_field', /is not a button id/],
  'button-index.jsonl': ['bad_field', /^b\[0\]\[1\] /],
  'button-value.jsonl': ['bad_field', /^b\[0\]\[2\] /],
  'change-before-device.jsonl': ['out_of_order', /^b\[0\]/],
  'change-count-behind.jsonl': ['change_count_behind'],
  'changes-out-of-order.jsonl': ['out_of_order', /^b\[1\]/],
  'colours-one-grip.jsonl': ['bad_field', /^colours\.grips has 1 items/],
  'colours-out-of-range.jsonl': ['bad_field', /^colours\.body\[0\] /],
  'device-after-removed.jsonl': ['removed_device'],
  'duplicate-control-id.jsonl': ['bad_field', /declared twice/],
  'gap-reversed.jsonl': ['out_of_order', /^gap from/],
  'held-index.jsonl': ['bad_field', /^state\.held\[0\] /],
  'held-twice.jsonl': ['bad_field', /^state\.held lists .* twice/],
  'hid-report-length.jsonl': ['bad_field', /^hid\.collections\[0\]\.inputReports\[0\] has 1 items/],
  'id-negative.jsonl': ['bad_field', /^id /],
  'keyboard-flag-false.jsonl': ['bad_field', /keyboard/],
  'keyboard-on-not-a-boolean.jsonl': ['bad_field', /\bon\b/],
  'missing-field.jsonl': ['bad_field', /^caps /],
  'motion-row-length.jsonl': ['bad_field', /^m\[0\] has 8 items, not 7/],
  'motion-rows-out-of-order.jsonl': ['out_of_order', /^m\[1\] /],
  'motion-without-declaration.jsonl': ['bad_field', /^m on device 2/],
  'negative-time.jsonl': ['bad_field', /^t /],
  'not-an-object.jsonl': ['not_an_object'],
  'not-json.jsonl': ['not_json'],
  'null-optional.jsonl': ['bad_field', /^name /],
  'player-lights-above-count.jsonl': ['bad_field', /^l\.lit /],
  'player-lights-before-device.jsonl': ['out_of_order', /^l at /],
  'player-lights-declared-not-read.jsonl': [
    'bad_field',
    /^playerLights is declared only when caps\.playerLights is read/
  ],
  'player-lights-lit-and-flashing.jsonl': ['bad_field', /both lit and flashing/],
  'player-lights-without-declaration.jsonl': ['bad_field', /^l on device 1/],
  'press-while-held.jsonl': ['alternation', /presses/],
  'protocol-not-a-version.jsonl': ['bad_field', /^protocol .* major\.minor/],
  'redeclared-buttons.jsonl': ['redeclared'],
  'redeclared-colours.jsonl': ['redeclared'],
  'redeclared-hid.jsonl': ['redeclared'],
  'redeclared-motion.jsonl': ['redeclared'],
  'redeclared-player-lights.jsonl': ['redeclared'],
  'release-while-released.jsonl': ['alternation', /releases/],
  'report-before-device.jsonl': ['out_of_order', /^r\[0\] /],
  'report-id-out-of-range.jsonl': ['bad_field', /^r\[0\]\.id /],
  'report-id-twice.jsonl': ['bad_field', /^r\[1\] is report 1's second/],
  'report-not-hex.jsonl': ['bad_field', /^r\[0\]\.data /],
  'reports-out-of-order.jsonl': ['out_of_order', /^r\[1\] /],
  'row-before-device.jsonl': ['out_of_order', /^a\[0\]/],
  'row-length.jsonl': ['bad_field', /^a\[0\] has 6 items/],
  'row-not-a-number.jsonl': ['bad_field', /^a\[0\]\[6\] /],
  'rows-back-across-batches.jsonl': ['out_of_order', /^a\[0\]/],
  'rows-out-of-order.jsonl': ['out_of_order', /^a\[1\]/],
  'same-session-seq-back.jsonl': ['seq_back', /same session/],
  'seq-not-an-integer.jsonl': ['bad_field', /^seq /],
  'seq-repeated.jsonl': ['seq_back'],
  'state-battery-above-max.jsonl': ['bad_field', /^state\.battery\.level /],
  'state-capsense-missing.jsonl': ['bad_field', /^state\.capsense is there exactly when/],
  'state-capsense-undeclared.jsonl': ['bad_field', /^state\.capsense is there exactly when/],
  'state-length.jsonl': ['bad_field', /^state\.axes has/],
  'state-motion-missing.jsonl': ['bad_field', /^state\.motion is there/],
  'state-player-lights-undeclared.jsonl': ['bad_field', /^state\.playerLights /],
  'state-touch-length.jsonl': ['bad_field', /^state\.touch has 3 items, not 6/],
  'time-fraction.jsonl': ['bad_field', /^t /],
  'touch-before-device.jsonl': ['out_of_order', /^c\[0\] /],
  'touch-declared-not-read.jsonl': [
    'bad_field',
    /^touch is declared only when caps\.touch is read/
  ],
  'touch-id-below-lifted.jsonl': ['bad_field', /^c\[0\]\[1\] /],
  'touch-read-undeclared.jsonl': ['bad_field', /^touch is declared only when caps\.touch is read/],
  'touch-row-length.jsonl': ['bad_field', /^c\[0\] has 4 items, not 7/],
  'touch-rows-out-of-order.jsonl': ['out_of_order', /^c\[1\] /],
  'touch-surfaces-uneven.jsonl': ['bad_field', /^touch\.contacts per surface /],
  'touch-without-contacts.jsonl': ['bad_field', /^touch\.contacts /],
  'touch-without-declaration.jsonl': ['bad_field', /^c on device 2/],
  'unknown-bus.jsonl': ['bad_field', /^bus /],
  'unknown-button-id.jsonl': ['bad_field', /is not a button id/],
  'unknown-code.jsonl': ['bad_field', /^code /],
  'unknown-device.jsonl': ['unknown_device'],
  'unknown-extra-support.jsonl': ['bad_field', /^caps\.motion /],
  'unknown-major.jsonl': ['unknown_major'],
  'unknown-write-support.jsonl': ['bad_field', /^caps\.light /],
  'vendor-out-of-range.jsonl': ['bad_field', /^vendor /],
  'vendor-without-product.jsonl': ['bad_field', /^vendor and product/],
  'wrong-field-type.jsonl': ['bad_field', /^ok is not a boolean/]
};

function parseAll(lines: string[]): LineResult[] {
  const parser = new LineParser();
  return lines.map((line) => parser.parse(line));
}

describe('the samples in shared/protocol', () => {
  it('has samples to read', () => {
    expect(valid.length).toBeGreaterThan(0);
    expect(invalid.length).toBeGreaterThan(0);
  });

  describe.each(valid)('messages/$name', ({ lines }) => {
    it('is accepted whole, with no line missed', () => {
      for (const [i, result] of parseAll(lines).entries()) {
        expect(result, `line ${i + 1}`).toMatchObject({ kind: 'message', missed: 0 });
      }
    });
  });

  it('knows why each invalid sample is wrong', () => {
    expect(invalid.map(({ name }) => name).sort()).toEqual(Object.keys(rejections).sort());
  });

  describe.each(invalid)('invalid/messages/$name', ({ name, lines }) => {
    it('is accepted up to its last line, which is rejected for the reason its name gives', () => {
      const results = parseAll(lines);
      const last = results.pop();
      for (const [i, result] of results.entries()) {
        expect(result, `line ${i + 1}`).toMatchObject({ kind: 'message', missed: 0 });
      }
      const [reason, detail] = rejections[name] ?? [];
      expect(last).toMatchObject({ kind: 'invalid', reason });
      if (detail) expect(last).toMatchObject({ detail: expect.stringMatching(detail) });
    });
  });

  // Each closed list, and where the samples use it: they must use exactly the contract's values,
  // so a value added on one side and not the other fails here.
  const closedLists: [string, readonly string[], (message: EngineMessage) => string | undefined][] =
    [
      ['bus', BUSES, (m) => (m.type === 'device' ? m.bus : undefined)],
      ['reportRate', REPORT_RATES, (m) => (m.type === 'device' ? m.caps.reportRate : undefined)],
      [
        'buttonChanges kind',
        BUTTON_CHANGE_KINDS,
        (m) => (m.type === 'device' ? m.caps.buttonChanges.kind : undefined)
      ],
      ['stream', STREAMS, (m) => (m.type === 'device' ? m.stream : undefined)],
      ['touch support', EXTRA_SUPPORT, (m) => (m.type === 'device' ? m.caps.touch : undefined)],
      ['motion support', EXTRA_SUPPORT, (m) => (m.type === 'device' ? m.caps.motion : undefined)],
      ['battery support', EXTRA_SUPPORT, (m) => (m.type === 'device' ? m.caps.battery : undefined)],
      ['rumble support', WRITE_SUPPORT, (m) => (m.type === 'device' ? m.caps.rumble : undefined)],
      ['light support', WRITE_SUPPORT, (m) => (m.type === 'device' ? m.caps.light : undefined)],
      ['players support', WRITE_SUPPORT, (m) => (m.type === 'device' ? m.caps.players : undefined)],
      [
        'triggers support',
        WRITE_SUPPORT,
        (m) => (m.type === 'device' ? m.caps.triggers : undefined)
      ],
      [
        'battery status',
        BATTERY_STATUSES,
        (m) =>
          m.type === 'device'
            ? m.state.battery?.status
            : m.type === 'batch'
              ? m.p?.status
              : undefined
      ],
      ['rate kind', RATE_KINDS, (m) => (m.type === 'rate' ? m.kind : undefined)],
      ['log level', LOG_LEVELS, (m) => (m.type === 'log' ? m.level : undefined)],
      [
        'reason code',
        REASON_CODES,
        (m) => (m.type === 'ack' || m.type === 'log' ? m.code : undefined)
      ]
    ];

  it.each(closedLists)(
    'uses exactly the values of the %s list in the contract',
    (_, list, read) => {
      const seen = new Set<string>();
      for (const { lines } of valid) {
        for (const line of lines) {
          const value = read(JSON.parse(line));
          if (value !== undefined) seen.add(value);
        }
      }
      expect([...seen].sort()).toEqual([...list].sort());
    }
  );

  it('declares exactly the touch sensors in the contract', () => {
    const seen = new Set<string>();
    for (const { lines } of valid) {
      for (const line of lines) {
        const message = JSON.parse(line) as EngineMessage;
        if (message.type !== 'device') continue;
        for (const sensor of message.capsense?.sensors ?? []) seen.add(sensor);
      }
    }
    expect([...seen].sort()).toEqual([...CAPSENSE].sort());
  });

  // The keys and controls a keyboard command may name are closed lists the engine and the host
  // read: the commands must use exactly the contract's, so a key added on one side only fails.
  it('maps exactly the contract keys and controls in its keyboard commands', () => {
    const keys = new Set<string>();
    const controls = new Set<string>();
    for (const { lines } of jsonl('commands')) {
      for (const line of lines) {
        const command = JSON.parse(line) as { type: string; keys?: Record<string, string> };
        if (command.type !== 'keyboard') continue;
        for (const [control, key] of Object.entries(command.keys!)) {
          controls.add(control);
          keys.add(key);
        }
      }
    }
    expect([...keys].sort()).toEqual([...KEY_CODES].sort());
    expect([...controls].sort()).toEqual([...KEYBOARD_CONTROLS].sort());
  });
});

// Lines built from one recorded session, so the tolerance cases below start from real lines.
const session = valid.find((file) => file.name === 'session.jsonl')!.lines;
const [helloLine, deviceLine, ackLine] = session;

function line(base: string, changes: Record<string, unknown>): string {
  return JSON.stringify({ ...JSON.parse(base), ...changes });
}

function batch(seq: number, fields: Record<string, unknown> = {}): string {
  return JSON.stringify({ type: 'batch', seq, id: 1, n: 0, b: [], a: [], ...fields });
}

/** A parser that has read the recorded hello, device and ack, at seq 1 to 3. */
function attached(): LineParser {
  const parser = new LineParser();
  for (const l of [helloLine, deviceLine, ackLine]) expect(parser.parse(l).kind).toBe('message');
  return parser;
}

describe('LineParser', () => {
  it('skips every line before the first hello', () => {
    const parser = new LineParser();
    expect(parser.parse(batch(40))).toEqual({ kind: 'skipped', reason: 'before_hello', missed: 0 });
    expect(parser.parse('not json')).toMatchObject({ kind: 'skipped', reason: 'before_hello' });
    expect(parser.parse('[1]')).toMatchObject({ kind: 'skipped', reason: 'before_hello' });
    expect(parser.parse(helloLine)).toMatchObject({ kind: 'message', missed: 0 });
  });

  it('skips an unknown type, and counts its seq', () => {
    const parser = attached();
    expect(parser.parse('{"type":"touch","seq":4,"id":1,"p":[]}')).toEqual({
      kind: 'skipped',
      reason: 'unknown_type',
      missed: 0
    });
    expect(parser.parse(batch(5))).toMatchObject({ kind: 'message', missed: 0 });
    expect(parser.parse('{"type":"touch","seq":5}')).toMatchObject({ reason: 'seq_back' });
  });

  it('ignores unknown fields', () => {
    const parser = new LineParser();
    expect(parser.parse(line(helloLine, { later: { x: 1 } }))).toMatchObject({ kind: 'message' });
    const device = JSON.parse(deviceLine);
    device.caps.later = true;
    device.axes[0].later = 'x';
    expect(parser.parse(JSON.stringify({ ...device, later: null }))).toMatchObject({
      kind: 'message'
    });
    expect(parser.parse(batch(4, { later: [] }))).toMatchObject({ kind: 'message' });
  });

  it('reports lines lost to a jump in seq', () => {
    const parser = attached();
    expect(parser.parse(batch(7))).toMatchObject({ kind: 'message', missed: 3 });
    expect(parser.parse(batch(8))).toMatchObject({ kind: 'message', missed: 0 });
  });

  it('reports button changes lost with lost lines, and takes each button as its next change says', () => {
    const parser = attached();
    // A lost line held two changes, so whether any button is held is unknown: a release is taken.
    expect(parser.parse(batch(5, { n: 2, b: [[1600000, 0, 0]] }))).toMatchObject({
      kind: 'message',
      missed: 1,
      lost: 2
    });
    expect(parser.parse(batch(6, { n: 3, b: [[1600001, 0, 1]] }))).toMatchObject({ lost: 0 });
    expect(parser.parse(batch(7, { n: 4, b: [[1600002, 0, 1]] }))).toMatchObject({
      reason: 'alternation'
    });
    // Button 1, untouched since the loss, may still go either way.
    expect(parser.parse(batch(7, { n: 4, b: [[1600002, 1, 0]] }))).toMatchObject({
      kind: 'message'
    });
  });

  it('refuses a batch ahead of the changes seen when no line was lost', () => {
    const parser = attached();
    expect(parser.parse(batch(4, { n: 5, b: [[1600000, 0, 1]] }))).toMatchObject({
      kind: 'invalid',
      reason: 'change_count_ahead'
    });
    // A line lost before another device's line still explains it.
    const other = attached();
    expect(other.parse(line(deviceLine, { seq: 5, id: 2 }))).toMatchObject({ missed: 1 });
    expect(other.parse(batch(6, { n: 2 }))).toMatchObject({ kind: 'message', lost: 2 });
    // Once caught up, the next batch must follow on again.
    expect(other.parse(batch(7, { n: 3 }))).toMatchObject({ reason: 'change_count_ahead' });
  });

  it('checks alternation within a batch that follows lost changes', () => {
    const parser = attached();
    const twice = batch(5, {
      n: 1,
      b: [
        [1600000, 0, 1],
        [1600001, 0, 1]
      ]
    });
    expect(parser.parse(twice)).toMatchObject({ kind: 'invalid', reason: 'alternation' });
  });

  it('refuses a number written with a fraction or an exponent', () => {
    for (const written of ['4.0', '4e0', '4E0', '0.4e1']) {
      const parser = attached();
      expect(parser.parse(batch(4).replace('"seq":4', `"seq":${written}`))).toMatchObject({
        kind: 'invalid',
        reason: 'bad_field',
        detail: expect.stringMatching(/^seq /)
      });
    }
    const parser = attached();
    const exponent = '{"type":"batch","seq":4,"id":1,"n":0,"b":[[1.6e6,0,1]],"a":[]}';
    expect(parser.parse(exponent)).toMatchObject({ reason: 'bad_field' });
    // Digits followed by an e inside a string, and an unknown field's fraction, are fine.
    const fine = '{"type":"log","seq":4,"level":"info","message":"1e3 2.5","later":0.5}';
    expect(parser.parse(fine)).toMatchObject({ kind: 'message' });
  });

  it('changes nothing for an invalid line', () => {
    const parser = attached();
    expect(
      parser.parse(
        batch(4, {
          b: [
            [1600000, 0, 1],
            [1600001, 0, 1]
          ]
        })
      )
    ).toMatchObject({
      kind: 'invalid',
      reason: 'alternation'
    });
    // The same seq and the first press are still to come.
    expect(parser.parse(batch(4, { b: [[1600000, 0, 1]] }))).toMatchObject({ kind: 'message' });
  });

  it('keeps a session across a same-session attach, and forgets devices its snapshot left out', () => {
    const parser = attached();
    expect(parser.parse(batch(4, { b: [[1600000, 0, 1]] }))).toMatchObject({ kind: 'message' });
    expect(parser.parse(line(helloLine, { seq: 9, req: 20 }))).toMatchObject({ kind: 'message' });
    // The first snapshot's device, declared again with the change it has made since.
    const device = line(deviceLine, { seq: 10, t: 1700000, n: 1 });
    expect(parser.parse(device)).toMatchObject({ kind: 'message', lost: 0 });
    expect(parser.parse(line(ackLine, { seq: 11, req: 20 }))).toMatchObject({ kind: 'message' });
    expect(parser.parse(batch(12, { n: 1 }))).toMatchObject({ kind: 'message' });

    // A snapshot without it: the device went away while no page was attached.
    expect(parser.parse(line(helloLine, { seq: 20, req: 21 }))).toMatchObject({ kind: 'message' });
    expect(parser.parse(line(ackLine, { seq: 21, req: 21 }))).toMatchObject({ kind: 'message' });
    expect(parser.parse(batch(22, { n: 1 }))).toMatchObject({ reason: 'removed_device' });
  });

  it('refuses a same-session hello that goes back in seq', () => {
    const parser = attached();
    expect(parser.parse(line(helloLine, { seq: 3, req: 20 }))).toMatchObject({
      reason: 'seq_back'
    });
  });

  it('starts over for a new session', () => {
    const parser = attached();
    const restart = line(helloLine, { seq: 1, req: 20, session: 'ffff0000', t: 10 });
    expect(parser.parse(restart)).toMatchObject({ kind: 'message', missed: 0 });
    // The old session's device is unknown in the new one, and its id is free to declare.
    expect(parser.parse(batch(2))).toMatchObject({ reason: 'unknown_device' });
    expect(parser.parse(line(deviceLine, { seq: 2, t: 5 }))).toMatchObject({ kind: 'message' });
  });

  it('tells an unknown major apart from a bad protocol', () => {
    const parser = new LineParser();
    expect(parser.parse(line(helloLine, { protocol: '1.0' }))).toMatchObject({
      reason: 'unknown_major'
    });
    expect(parser.parse(line(helloLine, { protocol: 'v0' }))).toMatchObject({
      reason: 'bad_field'
    });
    expect(parser.parse(line(helloLine, { protocol: '0.7' }))).toMatchObject({ kind: 'message' });
  });

  it('reads the protocol before any other field of a hello', () => {
    const parser = attached();
    const changed = line(helloLine, { protocol: '1.0', seq: 'x', req: -1, t: 0.5 });
    expect(parser.parse(changed)).toMatchObject({ reason: 'unknown_major' });
  });

  it("reads the items of a HID device's descriptor, which are part of its declaration", () => {
    const sample = new URL('../../../../shared/protocol/messages/hid.jsonl', import.meta.url);
    const [hello, usb] = readFileSync(sample, 'utf8').split('\n');
    const device = JSON.parse(usb);
    device.hid.collections[0].items = [
      {
        reportId: 1,
        reportSize: 8,
        reportCount: 4,
        usages: [0x1_0030, 0x1_0031, 0x1_0032, 0x1_0035],
        logicalMinimum: 0,
        logicalMaximum: 255,
        isConstant: false,
        isArray: false,
        isAbsolute: true,
        hasNull: false
      },
      {
        reportId: 1,
        reportSize: 1,
        reportCount: 15,
        usageMinimum: 0x9_0001,
        usageMaximum: 0x9_000f,
        logicalMinimum: 0,
        logicalMaximum: 1,
        isConstant: false,
        isArray: false,
        isAbsolute: true,
        hasNull: false
      }
    ];
    const parser = new LineParser();
    parser.parse(hello);
    expect(parser.parse(JSON.stringify(device))).toMatchObject({ kind: 'message' });
    // Declared again with the same items, and then with others.
    expect(parser.parse(JSON.stringify({ ...device, seq: 3 }))).toMatchObject({ kind: 'message' });
    const other = structuredClone(device);
    other.seq = 4;
    other.hid.collections[0].items[1].usageMaximum = 0x9_000e;
    expect(parser.parse(JSON.stringify(other))).toMatchObject({ reason: 'redeclared' });
    // A list and a range at once, half a range, a usage past 32 bits, and a flag no boolean.
    for (const change of [
      { usages: [0x9_0001] },
      { usageMaximum: undefined },
      { usageMinimum: 2 ** 32 },
      { isConstant: 0 }
    ]) {
      const fresh = new LineParser();
      fresh.parse(hello);
      const wrong = structuredClone(device);
      Object.assign(wrong.hid.collections[0].items[1], change);
      expect(fresh.parse(JSON.stringify(wrong)), JSON.stringify(change)).toMatchObject({
        reason: 'bad_field'
      });
    }
  });

  it('compares the colours a device stores by what they hold when it is declared again', () => {
    const [hello, coloured] = valid.find((file) => file.name === 'switch-pro.jsonl')!.lines;
    const parser = new LineParser();
    parser.parse(hello);
    expect(parser.parse(coloured)).toMatchObject({ kind: 'message' });
    // Its full stream asked for: the same colours in lists parsed anew, then with their keys in
    // another order.
    expect(parser.parse(line(coloured, { seq: 3, stream: 'full' }))).toMatchObject({
      kind: 'message'
    });
    const { body, buttons, grips } = JSON.parse(coloured).colours;
    const reordered = line(coloured, { seq: 4, colours: { grips, buttons, body } });
    expect(parser.parse(reordered)).toMatchObject({ kind: 'message' });
    // Its grips the other way round, or no colours at all, are another pad.
    for (const colours of [{ body, buttons, grips: [grips[1], grips[0]] }, undefined]) {
      expect(parser.parse(line(coloured, { seq: 5, colours }))).toMatchObject({
        reason: 'redeclared'
      });
    }
  });

  it('refuses null for an optional field', () => {
    const parser = attached();
    expect(parser.parse(line(deviceLine, { seq: 4, id: 2, name: null }))).toMatchObject({
      reason: 'bad_field'
    });
    expect(parser.parse(line(deviceLine, { seq: 4, id: 2, name: 'Pad' }))).toMatchObject({
      kind: 'message'
    });
  });
});
