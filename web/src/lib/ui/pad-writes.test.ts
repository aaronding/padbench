import { describe, expect, it } from 'vitest';
import type { DeviceInfo, WriteSupport } from '$lib/input/contract';
import type { EngineSource } from '$lib/input/engine';
import { TRIGGER_OFF } from '$lib/input/hid/formats';
import type { SwitchResult } from '$lib/input/hid/reader';
import type { WebHidSource } from '$lib/input/webhid';
import { DEFAULT_EFFECTS, triggerEffect } from '$lib/model/trigger-effects';
import { PadWrites } from './pad-writes.svelte';

/** A WebHID source that records each write, and answers each when the test says. */
function fakeWebHid() {
  const asked: {
    kind: 'lights' | 'triggers';
    device: string;
    what: unknown;
    answer: (ok: boolean) => void;
  }[] = [];
  const write =
    (kind: 'lights' | 'triggers') =>
    (device: string, what: unknown): Promise<boolean> =>
      new Promise((answer) => asked.push({ kind, device, what, answer }));
  const source = { setLights: write('lights'), setTriggers: write('triggers') };
  return { source: source as unknown as WebHidSource, asked };
}

/** The engine's source, which writes as WebHID's does. */
function fakeEngine() {
  const { source, asked } = fakeWebHid();
  return { source: source as unknown as EngineSource, asked };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function pad(support: WriteSupport = 'write', source: DeviceInfo['source'] = 'webhid'): DeviceInfo {
  return {
    id: `${source}:0`,
    source,
    key: '054c:0ce6',
    bus: 'usb',
    buttons: [],
    axes: [],
    capabilities: {
      buttonChanges: { kind: 'complete' },
      reportRate: 'reports',
      light: support,
      players: support,
      triggers: support
    }
  };
}

describe('PadWrites', () => {
  it('sets a light at once, and keeps what it set for the drawing and the panel', async () => {
    const { source, asked } = fakeWebHid();
    const writes = new PadWrites(source);
    const info = pad();
    writes.setLights(info, { light: [255, 0, 64] });
    expect(writes.of(info.id)).toEqual({ light: [255, 0, 64] });
    expect(asked.map(({ kind, what }) => [kind, what])).toEqual([
      ['lights', { light: [255, 0, 64] }]
    ]);
    asked[0].answer(false);
    await settle();
    expect(writes.failedOn(info.id, 'lights')).toBe(true);
    expect(writes.failedOn(info.id, 'triggers')).toBe(false);
  });

  it('says a refused write only in the panel of what it set', async () => {
    const { source, asked } = fakeWebHid();
    const writes = new PadWrites(source);
    const info = pad();
    writes.setLights(info, { light: [1, 2, 3] });
    asked[0].answer(false);
    await settle();
    // A trigger effect the pad takes neither clears the lights' failure nor makes one of its own.
    writes.setEffect(info, 'left', DEFAULT_EFFECTS.feedback);
    asked[1].answer(true);
    await settle();
    expect(writes.failedOn(info.id, 'lights')).toBe(true);
    expect(writes.failedOn(info.id, 'triggers')).toBe(false);
    // One it refuses is said in the trigger test, and the lights' is then no longer.
    writes.setEffect(info, 'left', DEFAULT_EFFECTS.weapon);
    asked[2].answer(false);
    await settle();
    expect(writes.failedOn(info.id, 'triggers')).toBe(true);
    expect(writes.failedOn(info.id, 'lights')).toBe(false);
  });

  it('writes the latest of what changes faster than the pad takes it, dropping those between', async () => {
    const { source, asked } = fakeWebHid();
    const writes = new PadWrites(source);
    const info = pad();
    writes.setLights(info, { light: [1, 0, 0] });
    writes.setLights(info, { light: [2, 0, 0] });
    writes.setLights(info, { light: [3, 0, 0] });
    expect(asked).toHaveLength(1);
    asked[0].answer(true);
    await settle();
    expect(asked.map(({ what }) => what)).toEqual([{ light: [1, 0, 0] }, { light: [3, 0, 0] }]);
    expect(writes.of(info.id).light).toEqual([3, 0, 0]);
  });

  it('puts back only what it set: the lights out, and the triggers off', async () => {
    const { source, asked } = fakeWebHid();
    const writes = new PadWrites(source);
    const info = pad();
    writes.setLights(info, { light: [9, 9, 9] });
    writes.setEffect(info, 'right', DEFAULT_EFFECTS.feedback);
    for (const write of asked) write.answer(true);
    await settle();
    asked.length = 0;
    writes.putBackLights(info.id);
    writes.putBackTriggers(info.id);
    expect(asked.map(({ kind, what }) => [kind, what])).toEqual([
      ['lights', { light: [0, 0, 0] }],
      ['triggers', { right: TRIGGER_OFF }]
    ]);
    expect(writes.of(info.id)).toEqual({});
    // Nothing set, nothing put back.
    writes.putBackLights(info.id);
    writes.putBackAll();
    expect(asked).toHaveLength(2);
  });

  it('gives both triggers the effect while the test sets the same on both', () => {
    const { source, asked } = fakeWebHid();
    const writes = new PadWrites(source);
    const info = pad();
    writes.setSame(info.id, true);
    writes.setEffect(info, 'left', DEFAULT_EFFECTS.weapon);
    const bytes = triggerEffect(DEFAULT_EFFECTS.weapon);
    expect(asked[0].what).toEqual({ left: bytes, right: bytes });
    expect(writes.of(info.id)).toEqual({
      left: DEFAULT_EFFECTS.weapon,
      right: DEFAULT_EFFECTS.weapon
    });
  });

  it('holds a write that would switch a Bluetooth pad for the warning, and writes the rest', () => {
    const { source, asked } = fakeWebHid();
    const writes = new PadWrites(source);
    const reduced = pad('after_switch');
    let written = 0;
    expect(writes.ask(reduced, 'light', () => written++)).toBe(true);
    expect([written, writes.pending?.device, writes.pending?.what]).toEqual([
      0,
      reduced.id,
      'light'
    ]);
    writes.pending?.run();
    expect(written).toBe(1);
    expect(writes.ask(pad(), 'light', () => written++)).toBe(false);
    expect(written).toBe(2);
    expect(asked).toEqual([]);
  });

  it('sets nothing through a source that cannot, the Gamepad API, or on a pad that cannot', () => {
    const writes = new PadWrites(fakeWebHid().source);
    expect(writes.support(pad('write', 'gamepad'), 'light')).toBe('none');
    expect(writes.support(pad('none'), 'players')).toBe('none');
    // Nor through the engine where there is none to write through, as in a browser.
    expect(writes.support(pad('write', 'engine'), 'triggers')).toBe('none');
  });

  it("writes an engine pad's lights and triggers through the engine, as its capabilities say", async () => {
    const webhid = fakeWebHid();
    const engine = fakeEngine();
    const writes = new PadWrites(webhid.source, engine.source);
    const info = pad('write', 'engine');
    expect(writes.support(info, 'light')).toBe('write');
    expect(writes.support(pad('after_switch', 'engine'), 'triggers')).toBe('after_switch');
    expect(writes.support(pad('none', 'engine'), 'players')).toBe('none');
    writes.setLights(info, { players: 4 });
    writes.setEffect(info, 'left', DEFAULT_EFFECTS.feedback);
    const asked = () => engine.asked.map(({ kind, device, what }) => [kind, device, what]);
    expect(asked()).toEqual([
      ['lights', info.id, { players: 4 }],
      ['triggers', info.id, { left: triggerEffect(DEFAULT_EFFECTS.feedback) }]
    ]);
    for (const write of engine.asked) write.answer(true);
    await settle();
    expect(writes.failed).toBeUndefined();
    // And puts them back through it.
    writes.putBackAll();
    expect(asked().slice(2)).toEqual([
      ['lights', info.id, { players: 0 }],
      ['triggers', info.id, { left: TRIGGER_OFF }]
    ]);
    expect(webhid.asked).toEqual([]);
  });

  it('keeps how the player answered each light’s test', () => {
    const writes = new PadWrites(fakeWebHid().source);
    writes.answer('webhid:0', 'light', true);
    writes.answer('webhid:0', 'players', false);
    expect(writes.answers('webhid:0')).toEqual({ light: true, players: false });
    expect(writes.answers('webhid:1')).toEqual({});
  });
});

describe('PadWrites, the switch to the full report', () => {
  const reduced = (info: DeviceInfo): DeviceInfo => ({
    ...info,
    capabilities: {
      ...info.capabilities,
      touch: 'after_switch',
      motion: 'after_switch',
      battery: 'after_switch'
    }
  });

  it('offers it only for a pad WebHID reads in its reduced report', () => {
    const writes = new PadWrites(fakeWebHid().source, fakeEngine().source);
    expect(writes.support(reduced(pad()), 'full')).toBe('after_switch');
    expect(writes.support(pad(), 'full')).toBe('none');
    expect(writes.support(reduced(pad('write', 'gamepad')), 'full')).toBe('none');
    // The engine's switch comes later.
    expect(writes.support(reduced(pad('write', 'engine')), 'full')).toBe('none');
  });

  it('holds it for the warning, then keeps how it went', async () => {
    let answer: (result: SwitchResult) => void = () => {};
    const asked: string[] = [];
    const source = {
      enhance: (device: string) => {
        asked.push(device);
        return new Promise<SwitchResult>((resolve) => (answer = resolve));
      }
    } as unknown as WebHidSource;
    const writes = new PadWrites(source);
    const info = reduced(pad());
    writes.askSwitch(info);
    expect(writes.pending).toMatchObject({ device: info.id, what: 'full' });
    expect(asked).toEqual([]);
    // The warning carries it out.
    writes.pending!.run();
    expect(asked).toEqual([info.id]);
    expect(writes.switching).toBe(info.id);
    answer({ full: false });
    await settle();
    expect(writes.switching).toBeUndefined();
    expect(writes.switched(info.id)).toEqual({ full: false });
  });
});
