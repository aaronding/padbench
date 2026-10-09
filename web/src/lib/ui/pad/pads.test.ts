import { describe, expect, it } from 'vitest';
import { LABEL_SETS } from '$lib/model/controls';
import { along, inside, topAt, type Point } from './geometry';
import { FIGHT_SHAPES, PAD_SHAPES, TRIGGER_MOTOR, type Shape } from './outlines';
import { FIGHT_PADS, PADS, type DpadKind, type Pad } from './pads';
import { mirror, whole } from './shapes';

/** How far each d-pad reaches from its centre, at its widest (Dpad.svelte). */
const DPAD_REACH: Record<DpadKind, number> = { cross: 55, disc: 49, octagon: 61, split: 61 };
/** A stick's well (Stick.svelte), and a face button's radius (Pad.svelte). */
const WELL = 46;
const FACE = 19;
/** The least room left between a part and the outline. */
const MARGIN = 4;

/** A part drawn round a centre, as a circle that holds it. */
type Part = { name: string; at: Point; r: number };

/** The parts of a pad or a fight pad, as Pad.svelte places them. */
function parts(pad: Pad): Part[] {
  const out: Part[] = [
    { name: 'left stick', at: [pad.leftStick.x, pad.leftStick.y], r: WELL },
    { name: 'd-pad', at: [pad.dpad.x, pad.dpad.y], r: DPAD_REACH[pad.dpad.kind] }
  ];
  if (pad.rightStick) {
    out.push({ name: 'right stick', at: [pad.rightStick.x, pad.rightStick.y], r: WELL });
  }
  const { x, y } = pad.face;
  const faces: Point[] =
    pad.face.kind === 'diamond'
      ? [
          [x, y - 40],
          [x - 40, y],
          [x + 40, y],
          [x, y + 40]
        ]
      : [0, 1].flatMap((r) =>
          [0, 1, 2].map((c): Point => [x + c * 48 + r * 38, y - c * 30 + r * 45])
        );
  faces.forEach((at, i) => out.push({ name: `face button ${i}`, at, r: FACE }));
  for (const name of ['back', 'start', 'guide', 'misc1'] as const) {
    const small = pad[name];
    const r = 'r' in small ? small.r : Math.hypot(small.width, small.height) / 2;
    out.push({ name, at: [small.x, small.y], r });
  }
  if (pad.misc2) out.push({ name: 'misc2', at: [pad.misc2.x, pad.misc2.y], r: pad.misc2.r });
  // A PC fight pad's plate, a capsule round its d-pad and stick (Pad.svelte), held by its ends.
  if (pad.plate) {
    out.push({ name: 'plate round the d-pad', at: [pad.dpad.x, pad.dpad.y], r: 62 });
    out.push({ name: 'plate round the stick', at: [pad.leftStick.x, pad.leftStick.y], r: 62 });
  }
  if (pad.touchpad) {
    const { x: tx, y: ty, width, height } = pad.touchpad;
    out.push({ name: 'touchpad', at: [tx + width / 2, ty + height / 2], r: 0 });
    for (const corner of [
      [tx, ty],
      [tx + width, ty],
      [tx, ty + height],
      [tx + width, ty + height]
    ] as const) {
      out.push({ name: 'touchpad corner', at: corner, r: 0 });
    }
  }
  return out;
}

const ALL: [name: string, shape: Shape, parts: Part[]][] = [
  ...LABEL_SETS.map((set): [string, Shape, Part[]] => [
    `the ${set} pad`,
    PAD_SHAPES[set],
    parts(PADS[set])
  ]),
  ...LABEL_SETS.map((set): [string, Shape, Part[]] => [
    `the ${set} fight pad`,
    FIGHT_SHAPES[set],
    parts(FIGHT_PADS[set])
  ])
];

for (const [name, shape, drawn] of ALL) {
  const body = along(whole(shape.outline));

  describe(name, () => {
    it('holds its parts inside its outline, with room round each, the motors among them', () => {
      const motor: Part = { name: 'motor', at: shape.motor, r: 22 };
      for (const part of [...drawn, motor]) {
        expect(inside(part.at, body), part.name).toBe(true);
        const room = Math.min(...body.map(([x, y]) => Math.hypot(x - part.at[0], y - part.at[1])));
        expect(room - part.r, part.name).toBeGreaterThan(MARGIN);
      }
      // The lines either side of a motor while it plays (Motors.svelte).
      const [x, y] = shape.motor;
      for (const side of [-39, 39]) expect(inside([x + side, y], body)).toBe(true);
    });

    it('labels its shoulder and trigger where they stand above the body', () => {
      const shoulder = along(shape.shoulder.outline);
      const trigger = along(shape.trigger.outline);
      expect(inside(shape.shoulder.label, shoulder)).toBe(true);
      expect(inside(shape.shoulder.label, body)).toBe(false);
      expect(inside(shape.trigger.label, trigger)).toBe(true);
      expect(inside(shape.trigger.label, shoulder)).toBe(false);
      expect(inside(shape.trigger.label, body)).toBe(false);
      // The trigger's fill rises from the shoulder's top at its label (see triggerFill).
      const [labelX] = shape.trigger.label;
      const top = Math.min(...shoulder.filter(([x]) => Math.abs(x - labelX) < 2).map(([, y]) => y));
      expect(Math.abs(top - shape.trigger.base)).toBeLessThan(2);
    });

    it('leaves room above its top edge, between its shoulders, for the connection and battery', () => {
      // Their line, centred 14% down the box (PadStatus.svelte), and as wide as it is at the
      // narrowest stage, about 150 units, and 16 tall.
      const [shoulder, trigger] = [along(shape.shoulder.outline), along(shape.trigger.outline)];
      const parts = [shoulder, trigger, shoulder.map(mirror), trigger.map(mirror)];
      const y = 0.14 * 420;
      for (let x = 225; x <= 375; x += 1) {
        for (const at of [y - 8, y, y + 8].map((v): Point => [x, v])) {
          expect(inside(at, body), `${at}`).toBe(false);
          for (const part of parts) expect(inside(at, part), `${at}`).toBe(false);
        }
      }
      expect(topAt(body, 300)).toBeGreaterThan(y + 8);
    });

    it('shows the trigger motor on the trigger, above its shoulder and clear of its label', () => {
      // The right one as Motors.svelte draws it, mirrored so its can is towards the trigger's outer
      // edge: the can, shaft and weight, from 22 units before its centre to 18.5 after it and 10
      // above and below, scaled and turned as TRIGGER_MOTOR says, with a unit of room round it.
      const [shoulder, trigger] = [along(shape.shoulder.outline), along(shape.trigger.outline)];
      const [x, y] = shape.triggerMotor;
      const { scale, tilt } = TRIGGER_MOTOR;
      const [cos, sin] = [Math.cos((tilt * Math.PI) / 180), Math.sin((tilt * Math.PI) / 180)];
      const [lx, ly] = shape.trigger.label;
      const room = 1 / scale;
      for (let u = -22 - room; u <= 18.5 + room; u += 0.5) {
        for (let v = -10 - room; v <= 10 + room; v += 0.5) {
          const at: Point = [
            x - u * scale * cos - v * scale * sin,
            y - u * scale * sin + v * scale * cos
          ];
          expect(inside(at, trigger), `${at}`).toBe(true);
          expect(inside(at, shoulder), `${at}`).toBe(false);
          // The trigger's letters, about 8 either side of its middle and 5 above and below.
          expect(Math.abs(at[0] - lx) < 9 && Math.abs(at[1] - ly) < 6, `${at}`).toBe(false);
        }
      }
    });

    it('stays within the drawing’s box, its shadow included', () => {
      const ys = [...body.map(([, y]) => y), ...along(shape.trigger.outline).map(([, y]) => y)];
      expect(Math.min(...ys)).toBeGreaterThan(0);
      expect(Math.max(...ys) + 7).toBeLessThan(420);
      for (const [x] of body) expect(x).toBeGreaterThan(0);
    });
  });
}
