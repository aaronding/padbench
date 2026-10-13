import { describe, expect, it } from 'vitest';
import type { DeviceInfo, WriteSupport } from '$lib/input/contract';
import type { EngineSource } from '$lib/input/engine';
import type { GamepadSource } from '$lib/input/gamepad';
import { TRIGGER_OFF } from '$lib/input/hid/formats';
import type { SwitchResult } from '$lib/input/hid/reader';
import type { WebHidSource } from '$lib/input/webhid';
import { DEFAULT_EFFECTS, triggerEffect } from '$lib/model/trigger-effects';
import { PadWrites } from './pad-writes.svelte';

/** A WebHID source that records each write, and answers each when the test says. */
function fakeWebHid() {
  const asked: {
    kind: 'lights' | 'triggers' | 'tone' | 'rumble';
    device: string;
    what: unknown;
    answer: (ok: boolean) => void;
  }[] = [];
  const write =
    (kind: 'lights' | 'triggers') =>
    (device: string, what: unknown): Promise<boolean> =>
      new Promise((answer) => asked.push({ kind, device, what, answer }));
  const many =
    (kind: 'tone' | 'rumble') =>
    (device: string, ...what: unknown[]): Promise<boolean> =>
      new Promise((answer) => asked.push({ kind, device, what, answer }));
  const source = {
    setLights: write('lights'),
    setTriggers: write('triggers'),
    tone: many('tone'),
    rumble: many('rumble')
  };
  return { source: source as unknown as WebHidSource, asked };
}

/** The Gamepad API's source, which rumbles a pad where the test lets it, and records each rumble
 * and stop; each rumble answers as the test says. */
function fakeGamepad({ rumbles = true, switches = false, triggers = true } = {}) {
  const asked: { what: unknown[]; answer: (ok: boolean) => void }[] = [];
  const stopped: string[] = [];
  const source = {
    canVibrate: () => rumbles,
    canRumbleTriggers: () => triggers,
    mayHaveToSwitch: () => switches,
    vibrate: (...what: unknown[]): Promise<boolean> =>
      new Promise((answer) => asked.push({ what, answer })),
    stopVibrating: (device: string) => stopped.push(device)
  };
  return { source: source as unknown as GamepadSource, asked, stopped };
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

  it('sets the triggers off as the player leaves, and keeps the lights it cannot read', async () => {
    const { source, asked } = fakeWebHid();
    const writes = new PadWrites(source);
    const info = pad();
    writes.setLights(info, { light: [9, 9, 9], players: 4 });
    writes.setEffect(info, 'right', DEFAULT_EFFECTS.feedback);
    for (const write of asked) write.answer(true);
    await settle();
    asked.length = 0;
    writes.putBackLights(info.id);
    writes.putBackTriggers(info.id);
    // The pad never said what its light bar and player lights showed, so they stay as set, and
    // the drawing goes on showing them.
    expect(asked.map(({ kind, what }) => [kind, what])).toEqual([
      ['triggers', { right: TRIGGER_OFF }]
    ]);
    expect(writes.of(info.id)).toEqual({ light: [9, 9, 9], players: 4 });
    // Nothing more to put back.
    writes.putBackLights(info.id);
    writes.putBackAll();
    expect(asked).toHaveLength(1);
  });

  it('sets the effects again through the reading that takes the place of one gone silent', async () => {
    const { source, asked } = fakeWebHid();
    const writes = new PadWrites(source);
    const before = pad();
    writes.setLights(before, { light: [9, 9, 9] });
    writes.setSame(before.id, true);
    writes.setEffect(before, 'left', DEFAULT_EFFECTS.weapon);
    for (const write of asked) write.answer(true);
    await settle();
    asked.length = 0;

    // The source set the effects off as the pad went quiet; its next reading is given them again,
    // and what the panels show follows it, the light the pad still shows among it.
    const after = { ...pad(), id: 'webhid:1' };
    writes.follow(before.id, after);
    const bytes = triggerEffect(DEFAULT_EFFECTS.weapon);
    expect(asked.map(({ kind, device, what }) => [kind, device, what])).toEqual([
      ['triggers', after.id, { left: bytes, right: bytes }]
    ]);
    expect(writes.of(after.id)).toEqual({
      light: [9, 9, 9],
      left: DEFAULT_EFFECTS.weapon,
      right: DEFAULT_EFFECTS.weapon
    });
    expect(writes.same(after.id)).toBe(true);
    expect(writes.of(before.id)).toEqual({});

    // Closed, the test sets them off through the new reading.
    asked[0].answer(true);
    await settle();
    writes.putBackTriggers(after.id);
    expect(asked.at(-1)).toMatchObject({
      device: after.id,
      what: { left: TRIGGER_OFF, right: TRIGGER_OFF }
    });
  });

  it('forgets the effects where the new reading would take them only after the warning', () => {
    const { source, asked } = fakeWebHid();
    const writes = new PadWrites(source);
    const before = pad();
    writes.setEffect(before, 'right', DEFAULT_EFFECTS.feedback);
    asked.length = 0;
    writes.follow(before.id, { ...pad('after_switch'), id: 'webhid:1' });
    expect(asked).toEqual([]);
    expect(writes.of('webhid:1')).toEqual({});
  });

  it("sets each trigger a game's own effect in one write, whatever the trigger test gives both", async () => {
    const { source, asked } = fakeWebHid();
    const writes = new PadWrites(source);
    const info = pad();
    writes.setSame(info.id, true);
    writes.setEffects(info, { left: DEFAULT_EFFECTS.slope, right: DEFAULT_EFFECTS.feedback });
    expect(asked.map(({ kind, what }) => [kind, what])).toEqual([
      [
        'triggers',
        {
          left: triggerEffect(DEFAULT_EFFECTS.slope),
          right: triggerEffect(DEFAULT_EFFECTS.feedback)
        }
      ]
    ]);
    expect(writes.of(info.id)).toEqual({
      left: DEFAULT_EFFECTS.slope,
      right: DEFAULT_EFFECTS.feedback
    });
    asked[0].answer(true);
    await settle();
    // Put back as the player leaves, as the trigger test's are.
    writes.putBackAll();
    expect(asked.at(-1)?.what).toEqual({ left: TRIGGER_OFF, right: TRIGGER_OFF });
    // An effect the builder refuses writes nothing.
    writes.setEffects(info, { left: { kind: 'feedback', position: 12, strength: 1 } });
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
    // And puts back through it what it puts back: the triggers off, the player lights kept.
    writes.putBackAll();
    expect(asked().slice(2)).toEqual([['triggers', info.id, { left: TRIGGER_OFF }]]);
    expect(webhid.asked).toEqual([]);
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

  it("puts a Switch Pro Controller's player lights back as it said they were, and keeps its Home ring", async () => {
    const { source, asked } = fakeWebHid();
    const writes = new PadWrites(source);
    const info = pad();
    // The pad cannot report its Home ring: nothing here knows how it is lit before padbench sets
    // it.
    expect(writes.home(info.id)).toBeUndefined();
    // What the pad said as padbench first set them, and not after.
    writes.setLights(info, { players: 0b0011 }, { lit: 0b0001, flashing: 0b1000 });
    asked[0].answer(true);
    await settle();
    writes.setLights(info, { players: 0b0111, home: 8 }, { lit: 0b0011, flashing: 0 });
    expect(writes.home(info.id)).toBe(8);
    asked[1].answer(true);
    await settle();
    writes.putBackLights(info.id);
    expect(asked.at(-1)?.what).toEqual({ players: 0b0001, flashing: 0b1000 });
    // The Home ring, which the pad cannot report, stays as padbench left it.
    expect(writes.of(info.id)).toEqual({ home: 8 });
    expect(writes.home(info.id)).toBe(8);
    asked.at(-1)!.answer(true);
    await settle();
    // A pad that does not say keeps them, as a Sony pad does.
    const copy = { ...pad(), id: 'webhid:1' };
    writes.setLights(copy, { players: 0b0100 });
    asked.at(-1)!.answer(true);
    await settle();
    const before = asked.length;
    writes.putBackLights(copy.id);
    expect(asked).toHaveLength(before);
    expect(writes.of(copy.id)).toEqual({ players: 0b0100 });
  });

  it('plays tones through the source that reads the pad, held for a second, and stops them', async () => {
    const webhid = fakeWebHid();
    const engine = fakeEngine();
    const writes = new PadWrites(webhid.source, engine.source);
    writes.tone(pad(), 'left', 160, 500);
    expect(writes.playing).toEqual({ device: 'webhid:0', side: 'left', part: 'grip' });
    expect(webhid.asked.map(({ kind, what }) => [kind, what])).toEqual([
      ['tone', ['left', 160, 500, 1000]]
    ]);
    // A newer tone while one is being written goes once it ends, the latest only.
    writes.tone(pad(), 'left', 200, 500);
    writes.tone(pad(), 'right', 320, 700);
    webhid.asked[0].answer(true);
    await settle();
    expect(webhid.asked.at(-1)?.what).toEqual(['right', 320, 700, 1000]);
    webhid.asked.at(-1)!.answer(false);
    await settle();
    expect(writes.failedOn('webhid:0', 'tones')).toBe(true);
    writes.stop('webhid:0');
    expect(writes.playing).toBeUndefined();
    expect(webhid.asked.at(-1)?.what).toEqual(['both', 160, 0, 1000]);
    // The engine takes its duration in microseconds.
    writes.tone(pad('write', 'engine'), 'both', 41, 1000);
    expect(engine.asked.at(-1)?.what).toEqual(['both', 41, 1000, 1_000_000]);
  });

  it('plays a motor by its strength alone, the other resting, held for a second, and stops it', async () => {
    const webhid = fakeWebHid();
    const engine = fakeEngine();
    const writes = new PadWrites(webhid.source, engine.source);
    const info = { ...pad(), capabilities: { ...pad().capabilities, rumble: 'write' as const } };
    // The left is the strong motor, the right the weak.
    writes.motor(info, 'left', 0.35);
    expect(writes.playing).toEqual({ device: 'webhid:0', side: 'left', part: 'grip' });
    expect(webhid.asked.map(({ kind, what }) => [kind, what])).toEqual([
      ['rumble', [0.35, 0, 1000]]
    ]);
    webhid.asked[0].answer(true);
    await settle();
    writes.motor(info, 'right', 0.95);
    webhid.asked.at(-1)!.answer(true);
    await settle();
    expect(webhid.asked.at(-1)?.what).toEqual([0, 0.95, 1000]);
    // Stopped, 0 and 0, which stop it at once.
    writes.stop(info.id);
    expect(writes.playing).toBeUndefined();
    expect(webhid.asked.at(-1)?.what).toEqual([0, 0, 1000]);
    // The engine takes its duration in microseconds, and one the pad does not take is said.
    const app = { ...info, id: 'engine:0', source: 'engine' as const };
    writes.motor(app, 'both', 1);
    expect(engine.asked.at(-1)?.what).toEqual([1, 1, 1_000_000, undefined]);
    engine.asked.at(-1)!.answer(false);
    await settle();
    expect(writes.failedOn('engine:0', 'motors')).toBe(true);
  });

  it('plays a motor through the Gamepad API where the browser rumbles the pad, each rumble at once', async () => {
    const gamepad = fakeGamepad();
    const writes = new PadWrites(fakeWebHid().source, undefined, gamepad.source);
    const info = { ...pad('none', 'gamepad'), id: 'gamepad:0' };
    expect(writes.support(info, 'rumble')).toBe('write');
    expect(writes.motors(info)).toEqual({ tones: false, support: 'write' });
    // Each rumble goes at once, cutting the one before short, as the browser plays it.
    writes.motor(info, 'left', 0.5);
    writes.motor(info, 'left', 0.55);
    expect(gamepad.asked.map(({ what }) => what)).toEqual([
      ['gamepad:0', 0.5, 0, 1000, undefined],
      ['gamepad:0', 0.55, 0, 1000, undefined]
    ]);
    gamepad.asked[1].answer(false);
    await settle();
    expect(writes.failedOn('gamepad:0', 'motors')).toBe(true);
    writes.stop(info.id);
    expect(gamepad.stopped).toEqual(['gamepad:0']);
    // A DualShock 4 that Chrome on Windows may switch gets the warning first, and a pad the
    // browser cannot rumble has no motors to play.
    const warned = new PadWrites(
      fakeWebHid().source,
      undefined,
      fakeGamepad({ switches: true }).source
    );
    expect(warned.support(info, 'rumble')).toBe('after_switch');
    const none = new PadWrites(
      fakeWebHid().source,
      undefined,
      fakeGamepad({ rumbles: false }).source
    );
    expect(none.motors(info)).toEqual({ tones: false, support: 'none' });
  });

  it('rumbles a pad as a game does, each motor its own strength, and stops as the player leaves', async () => {
    const webhid = fakeWebHid();
    const gamepad = fakeGamepad();
    const writes = new PadWrites(webhid.source, undefined, gamepad.source);
    const info = { ...pad(), capabilities: { ...pad().capabilities, rumble: 'write' as const } };
    writes.rumble(info, 0.6, 0.3);
    expect(writes.playing).toBeUndefined();
    expect(webhid.asked.map(({ kind, what }) => [kind, what])).toEqual([
      ['rumble', [0.6, 0.3, 1000]]
    ]);
    webhid.asked[0].answer(true);
    await settle();
    // Nothing at all stops it, once.
    writes.rumble(info, 0, 0);
    expect(webhid.asked.at(-1)?.what).toEqual([0, 0, 1000]);
    writes.stopRumble(info.id);
    expect(webhid.asked).toHaveLength(2);
    // Through the Gamepad API at once, and stopped as the page is hidden.
    const browser = { ...pad('none', 'gamepad'), id: 'gamepad:0' };
    writes.rumble(browser, 0.2, 0.8);
    expect(gamepad.asked.map(({ what }) => what)).toEqual([['gamepad:0', 0.2, 0.8, 1000]]);
    writes.putBackAll();
    expect(gamepad.stopped).toEqual(['gamepad:0']);
  });

  it("plays an Xbox pad's trigger motors, the grips resting, through the browser and the engine", async () => {
    const gamepad = fakeGamepad();
    const engine = fakeEngine();
    const writes = new PadWrites(fakeWebHid().source, engine.source, gamepad.source);
    const browser = { ...pad('none', 'gamepad'), id: 'gamepad:0' };
    expect(writes.support(browser, 'triggerRumble')).toBe('write');
    writes.motor(browser, 'left', 0.5, 'trigger');
    expect(writes.playing).toEqual({ device: 'gamepad:0', side: 'left', part: 'trigger' });
    writes.motor(browser, 'both', 0.25, 'trigger');
    expect(gamepad.asked.map(({ what }) => what)).toEqual([
      ['gamepad:0', 0, 0, 1000, { left: 0.5, right: 0 }],
      ['gamepad:0', 0, 0, 1000, { left: 0.25, right: 0.25 }]
    ]);
    // Through the engine, beside the grips at 0, where its caps say it can; a stop names none.
    const app: DeviceInfo = {
      ...pad('none', 'engine'),
      id: 'engine:0',
      capabilities: { ...pad().capabilities, rumble: 'write', triggerRumble: 'write' }
    };
    expect(writes.support(app, 'triggerRumble')).toBe('write');
    writes.motor(app, 'right', 1, 'trigger');
    expect(engine.asked.at(-1)?.what).toEqual([0, 0, 1_000_000, { left: 0, right: 1 }]);
    engine.asked.at(-1)!.answer(true);
    await settle();
    writes.stop(app.id);
    expect(engine.asked.at(-1)?.what).toEqual([0, 0, 1_000_000, undefined]);
    // A pad whose caps say nothing of them, or a browser that cannot play them, has none.
    expect(writes.support({ ...app, capabilities: pad().capabilities }, 'triggerRumble')).toBe(
      'none'
    );
    const none = new PadWrites(
      fakeWebHid().source,
      undefined,
      fakeGamepad({ triggers: false }).source
    );
    expect(none.support(browser, 'triggerRumble')).toBe('none');
  });

  it('plays a Switch Pro Controller by its tones', () => {
    const writes = new PadWrites(fakeWebHid().source);
    const pro = { ...pad(), capabilities: { ...pad().capabilities, tones: 'write' as const } };
    expect(writes.motors(pro)).toEqual({ tones: true, support: 'write' });
  });
});
