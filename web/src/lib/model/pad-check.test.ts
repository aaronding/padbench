import { describe, expect, it } from 'vitest';
import type { AxisInfo, ButtonInfo } from '$lib/input/contract';
import type { ShownControl } from './labels';
import { DIRECTIONS, PadCheck } from './pad-check';

const button = (id: ButtonInfo['id'], index: number): ShownControl => ({
  kind: 'button',
  index,
  control: { id, raw: `B${index}` }
});

const trigger = (id: AxisInfo['id'], index: number): ShownControl => ({
  kind: 'trigger',
  index,
  control: { id, raw: `A${index}`, min: 0, max: 1, center: 0, inverted: false }
});

/** A pad with two buttons, a trigger and the left stick. */
function check(): PadCheck {
  return new PadCheck(
    [button('south', 0), button('east', 1), trigger('left_trigger', 2)],
    ['left']
  );
}

/** Rolls a stick once round, past halfway, through `steps` readings, and returns which readings
 * moved the check on. */
function roll(pad: PadCheck, steps = 32): boolean[] {
  return Array.from({ length: steps }, (_, i) => {
    const turn = (2 * Math.PI * i) / steps;
    return pad.stick('left', 0.9 * Math.cos(turn), 0.9 * Math.sin(turn));
  });
}

describe('the check of every control', () => {
  it('asks for the controls in order, then the sticks', () => {
    const pad = check();
    expect(
      pad.steps.map((step) => (step.kind === 'control' ? step.control.control.id : step.kind))
    ).toEqual(['south', 'east', 'left_trigger', 'stick']);
    expect(pad.current).toBe(0);
    expect(pad.left).toBe(4);
  });

  it('ticks a control off once it is pressed, and asks for the next', () => {
    const pad = check();
    expect(pad.press('south')).toBe(true);
    expect(pad.state(0)).toBe('done');
    expect(pad.current).toBe(1);
    // A second press ticks nothing more, and a control the check does not ask for nothing at all.
    expect(pad.press('south')).toBe(false);
    expect(pad.press('north')).toBe(false);
    expect(pad.left).toBe(3);
  });

  it('ticks a control used out of turn off, and keeps asking for the first one left', () => {
    const pad = check();
    expect(pad.press('left_trigger')).toBe(true);
    expect(pad.current).toBe(0);
    expect(pad.state(2)).toBe('done');
  });

  it('counts a stick rolled round once it has passed halfway in every direction', () => {
    const pad = check();
    // Each direction moves it on once, the last ticking the step off.
    const moved = roll(pad);
    expect(moved.filter(Boolean)).toHaveLength(DIRECTIONS);
    expect(pad.reached('left')).toBe(DIRECTIONS);
    expect(pad.state(3)).toBe('done');
  });

  it('counts no direction a stick reaches only near its centre', () => {
    const pad = check();
    for (let i = 0; i < 64; i++) {
      const turn = (2 * Math.PI * i) / 64;
      pad.stick('left', 0.4 * Math.cos(turn), 0.4 * Math.sin(turn));
    }
    expect(pad.reached('left')).toBe(0);
    expect(pad.state(3)).toBe('waiting');
  });

  it('waits for a stick pushed only one way', () => {
    const pad = check();
    for (let i = 0; i < 10; i++) pad.stick('left', 1, 0);
    expect(pad.reached('left')).toBe(1);
    expect(pad.state(3)).toBe('waiting');
  });

  it('passes the step asked for with Skip, and names what was skipped', () => {
    const pad = check();
    pad.skip();
    expect(pad.state(0)).toBe('skipped');
    expect(pad.current).toBe(1);
    // A skipped control pressed later is not taken back.
    expect(pad.press('south')).toBe(false);
    expect(pad.skipped).toEqual([pad.steps[0]]);
  });

  it('is over once every step is done or skipped', () => {
    const pad = check();
    pad.press('south');
    pad.skip();
    pad.press('left_trigger');
    roll(pad);
    expect(pad.current).toBeUndefined();
    expect(pad.over).toBe(true);
    expect(pad.left).toBe(0);
    expect(pad.done).toBe(3);
    // Skip with nothing left does nothing.
    pad.skip();
    expect(pad.skipped).toHaveLength(1);
  });

  it('takes nothing more once stopped, and keeps what was done', () => {
    const pad = check();
    pad.press('south');
    pad.stop();
    expect(pad.over).toBe(true);
    expect(pad.press('east')).toBe(false);
    expect(pad.stick('left', 1, 0)).toBe(false);
    pad.skip();
    expect(pad.done).toBe(1);
    expect(pad.left).toBe(3);
    expect(pad.skipped).toEqual([]);
  });

  it('ignores a stick it does not ask for', () => {
    const pad = check();
    expect(pad.stick('right', 1, 0)).toBe(false);
    expect(pad.reached('right')).toBe(0);
  });
});

describe('a mapping of a pad whose controls are only numbered', () => {
  /** A pad numbered as a browser numbers one it gives no standard layout: four buttons, and six
   * axes, two sticks, a trigger resting at its minimum and a hat resting outside -1 to 1. */
  const numbered = {
    buttons: ['button0', 'button1', 'button2', 'button3'],
    axes: ['axis0', 'axis1', 'axis2', 'axis3', 'axis4', 'axis5']
  };
  const REST = [0, 0, 0, 0, -1, 1.2857];

  function mapping(): PadCheck {
    const pad = new PadCheck(['south', 'east', 'left_trigger', 'dpad_up'], ['left'], numbered);
    pad.axes(REST);
    return pad;
  }

  /** Every axis at rest but one. */
  const moved = (axis: number, value: number) => REST.map((rest, i) => (i === axis ? value : rest));

  it('asks for each stick pushed right and down first, then each control', () => {
    const pad = mapping();
    expect(pad.mapping).toBe(true);
    expect(pad.steps).toEqual([
      { kind: 'push', side: 'left', way: 'right' },
      { kind: 'push', side: 'left', way: 'down' },
      { kind: 'find', control: 'south' },
      { kind: 'find', control: 'east' },
      { kind: 'find', control: 'left_trigger' },
      { kind: 'find', control: 'dpad_up' }
    ]);
  });

  it('takes the numbered axis or button that answers the step asked for, and no other', () => {
    const pad = mapping();
    // A button pressed while a stick is asked for answers nothing.
    expect(pad.press('button2')).toBe(false);
    // Short of halfway from rest, an axis answers nothing either.
    expect(pad.axes(moved(1, 0.4))).toBe(false);
    expect(pad.axes(moved(1, 0.9))).toBe(true);
    expect(pad.answer(0)).toEqual({ kind: 'axis', numbered: 'axis1', from: 0, to: 0.9 });
    // The axis taken answers no later step, even pushed further.
    expect(pad.axes(moved(1, 1))).toBe(false);
    expect(pad.axes(moved(0, -0.8))).toBe(true);
    expect(pad.answer(1)).toMatchObject({ numbered: 'axis0', to: -0.8 });
    expect(pad.press('button2')).toBe(true);
    expect(pad.answer(2)).toEqual({ kind: 'button', numbered: 'button2' });
    // A button that answered one control answers no other.
    expect(pad.press('button2')).toBe(false);
    expect(pad.current).toBe(3);
  });

  it('takes a trigger from its axis before its click, and from a click let go with no axis', () => {
    const pad = mapping();
    pad.axes(moved(0, 1));
    pad.axes(moved(1, 1));
    pad.press('button0');
    pad.press('button1');
    // The trigger's click waits for its axis.
    expect(pad.press('button3')).toBe(false);
    expect(pad.axes(moved(4, 1))).toBe(true);
    expect(pad.answer(4)).toMatchObject({ kind: 'axis', numbered: 'axis4', from: -1, to: 1 });
    // So its release answers nothing, and the hat answers the d-pad.
    expect(pad.release('button3')).toBe(false);
    expect(pad.axes(moved(5, -1))).toBe(true);

    const clicks = mapping();
    clicks.axes(moved(0, 1));
    clicks.axes(moved(1, 1));
    clicks.press('button0');
    clicks.press('button1');
    clicks.press('button3');
    expect(clicks.release('button3')).toBe(true);
    expect(clicks.answer(4)).toEqual({ kind: 'button', numbered: 'button3' });
  });

  it('makes a map of its answers, and lists what a map cannot say', () => {
    const pad = mapping();
    pad.axes(moved(0, 1));
    // The stick's y runs up as it is pushed down.
    pad.axes(moved(1, -1));
    pad.press('button1');
    pad.skip();
    pad.axes(moved(4, 1));
    pad.axes(moved(5, -1));
    expect(pad.over).toBe(true);
    expect(pad.map()).toEqual({
      map: { leftx: 'axis0', lefty: 'axis1~', south: 'button1', left_trigger: 'axis4' }
    });
    expect(pad.unmapped()).toEqual([
      { control: 'dpad_up', answer: { kind: 'axis', numbered: 'axis5', from: 1.2857, to: -1 } }
    ]);
  });

  it('maps a trigger resting at its top, or in the middle of an axis it shares', () => {
    const top = new PadCheck(['left_trigger'], [], { buttons: [], axes: ['axis0'] });
    top.axes([1]);
    top.axes([-1]);
    expect(top.map().map).toEqual({ left_trigger: 'axis0~' });

    const shared = new PadCheck(['left_trigger', 'right_trigger'], [], {
      buttons: [],
      axes: ['axis2']
    });
    shared.axes([0]);
    shared.axes([1]);
    // Its own half again answers nothing; the other half answers the other trigger.
    shared.axes([0]);
    expect(shared.axes([0.9])).toBe(false);
    expect(shared.axes([-1])).toBe(true);
    expect(shared.map().map).toEqual({ left_trigger: 'axis2+', right_trigger: 'axis2-' });
  });

  it('maps a trigger on an axis declared resting at its minimum as the whole axis', () => {
    // As the Gamepad API's source declares an axis that rested at -1, whose readings run from 0.
    const resting = new PadCheck(['left_trigger'], [], {
      buttons: [],
      axes: ['axis4'],
      resting: [true]
    });
    resting.axes([0]);
    resting.axes([1]);
    expect(resting.map().map).toEqual({ left_trigger: 'axis4' });
  });

  it('takes nothing once stopped', () => {
    const pad = mapping();
    pad.stop();
    expect(pad.axes(moved(0, 1))).toBe(false);
    expect(pad.press('button0')).toBe(false);
    expect(pad.map()).toEqual({ map: {} });
  });
});
