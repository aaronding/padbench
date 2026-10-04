import { describe, expect, it } from 'vitest';
import { NONE, type Model } from '$lib/model/models';
import { smooth, whole } from './shapes';
import { skinOf } from './skins';
import { presentsAs, SONY_PADS, triggerFill, type SonySkin, type Touchpad } from './sony';

const SONY_SKINS = Object.keys(SONY_PADS) as SonySkin[];

type Point = readonly [number, number];

/** Whether a point lies inside a polygon, by the even-odd rule. */
function inside([x, y]: Point, polygon: readonly Point[]): boolean {
  let within = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [[xi, yi], [xj, yj]] = [polygon[i], polygon[j]];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) within = !within;
  }
  return within;
}

/** How far a point is from a polygon's nearest edge. */
function distance([x, y]: Point, polygon: readonly Point[]): number {
  return Math.min(
    ...polygon.map(([ax, ay], i) => {
      const [bx, by] = polygon[(i + 1) % polygon.length];
      const t = Math.max(
        0,
        Math.min(
          1,
          ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)
        )
      );
      return Math.hypot(x - (ax + t * (bx - ax)), y - (ay + t * (by - ay)));
    })
  );
}

/** Points along a closed curve through these points, as shapes.ts draws it, read back from its
 * path: each of its cubic Béziers in fifty steps. */
function along(points: readonly Point[]): Point[] {
  const numbers = smooth(points)
    .match(/-?[\d.]+/g)!
    .map(Number);
  let [x0, y0] = numbers;
  const out: Point[] = [];
  for (let i = 2; i + 6 <= numbers.length; i += 6) {
    const [x1, y1, x2, y2, x3, y3] = numbers.slice(i, i + 6);
    for (let step = 0; step < 50; step++) {
      const [t, u] = [step / 50, 1 - step / 50];
      const [a, b, c, d] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
      out.push([a * x0 + b * x1 + c * x2 + d * x3, a * y0 + b * y1 + c * y2 + d * y3]);
    }
    [x0, y0] = [x3, y3];
  }
  return out;
}

/** Where a closed curve crosses `x`, top to bottom. */
function crossings(curve: readonly Point[], x: number): number[] {
  const ys = curve.flatMap(([ax, ay], i) => {
    const [bx, by] = curve[(i + 1) % curve.length];
    return (ax - x) * (bx - x) <= 0 && ax !== bx ? [ay + ((x - ax) * (by - ay)) / (bx - ax)] : [];
  });
  expect(ys.length).toBeGreaterThan(0);
  return ys.sort((a, b) => a - b);
}

/** The top of a closed curve at `x`, and its bottom. */
const topAt = (curve: readonly Point[], x: number) => crossings(curve, x)[0];
const bottomAt = (curve: readonly Point[], x: number) => crossings(curve, x).at(-1)!;

/** Where a touchpad's right side is at `y`, along its straight run, which narrows from below its
 * top corner down to above its foot. */
function rightSide(pad: Touchpad, y: number): number {
  const { x, width, narrow, radius, crown = 0, foot = radius } = pad;
  const [top, bottom] = [pad.y + crown + radius, pad.y + pad.height - foot];
  expect(y).toBeGreaterThanOrEqual(top);
  expect(y).toBeLessThanOrEqual(bottom);
  return x + width - (narrow * (y - top)) / (bottom - top);
}

describe('the DualSense and the DualShock 4 drawn as themselves', () => {
  for (const skin of SONY_SKINS) {
    it(`place the ${skin}'s parts inside its outline`, () => {
      const pad = SONY_PADS[skin];
      const body = whole(pad.outline);
      const { face, dpad, guide, start, mute } = pad;
      const parts: Point[] = [
        ...pad.sticks,
        [dpad.x, dpad.y],
        ...[
          [0, -1],
          [-1, 0],
          [1, 0],
          [0, 1]
        ].map(([dx, dy]): Point => [face.x + dx * face.spread, face.y + dy * face.spread]),
        [guide.x, guide.y],
        [start.x, start.y],
        [600 - start.x, start.y],
        ...(mute ? [[mute.x, mute.y] as const] : [])
      ];
      for (const part of parts) expect(inside(part, body), `${part}`).toBe(true);
    });
  }

  for (const skin of SONY_SKINS) {
    it(`fill the ${skin}'s triggers from their shoulders' top, so a light pull shows`, () => {
      const pad = SONY_PADS[skin];
      const [shoulder, trigger] = [along(pad.shoulder.outline), along(pad.trigger.outline)];
      const fill = triggerFill(pad);
      // The fill's base is the shoulder's top at the trigger's label, where the trigger starts to
      // show, and it reaches from there to the trigger's top.
      const x = pad.trigger.label[0];
      expect(Math.abs(pad.trigger.base - topAt(shoulder, x))).toBeLessThan(2);
      expect(pad.trigger.base - fill.reach).toBeCloseTo(topAt(trigger, x), 0);
      // At rest its block is under the trigger's curve, so none of it shows, and it starts above
      // the shoulder's bottom edge all across the trigger, so as they rise they leave no gap.
      expect(Math.max(...trigger.map(([, y]) => y))).toBeLessThan(fill.y);
      for (let at = fill.x; at <= fill.x + fill.width; at += 0.5) {
        expect(bottomAt(shoulder, at), `${at}`).toBeGreaterThan(fill.y);
      }
    });
  }

  it('run the DualSense’s seam from under the bezel to the outline at its grip’s tip', () => {
    const { seam, outline, bezel, touchpad } = SONY_PADS.dualsense;
    expect(seam).toBeDefined();
    expect(bezel).toBeDefined();
    const [first, last] = [seam![0], seam!.at(-1)!];
    expect(distance(last, whole(outline))).toBeLessThan(2);
    // It starts under the bezel's right side, beside the touchpad's, never on it.
    expect(first[0]).toBeLessThan(rightSide(bezel!, first[1]));
    expect(first[0]).toBeGreaterThan(rightSide(touchpad, first[1]));
  });

  it('put the DualSense’s player lights on the bezel’s lip, under the touchpad', () => {
    const { players, touchpad, bezel } = SONY_PADS.dualsense;
    expect(players).toBeDefined();
    expect(players!.y - players!.height / 2).toBeGreaterThan(touchpad.y + touchpad.height);
    expect(players!.y + players!.height / 2).toBeLessThan(bezel!.y + bezel!.height);
  });
});

const model = (id: string): Pick<Model, 'id'> => ({ id });
const ids = (vendor: number, product: number) => ({ vendor, product });
const unknown = { model: undefined };

describe('which pads are drawn as themselves', () => {
  it('draws a pad with a DualSense’s or a DualShock 4’s ids as one, whoever made it', () => {
    expect(skinOf(ids(0x054c, 0x0ce6), unknown, undefined)).toBe('dualsense');
    expect(skinOf(ids(0x054c, 0x05c4), unknown, undefined)).toBe('dualshock-4');
    expect(skinOf(ids(0x054c, 0x09cc), unknown, undefined)).toBe('dualshock-4');
  });

  it('draws a pad recognised as one by its name alone as one, as Safari reports no ids', () => {
    const recognised = { model: model('sony-dualsense') as Model };
    expect(skinOf({ vendor: undefined, product: undefined }, recognised, undefined)).toBe(
      'dualsense'
    );
  });

  it('draws a pad known as another model as that model, by its answer or its name', () => {
    const tarantula = { model: model('gamesir-tarantula-pro') as Model };
    expect(skinOf(ids(0x054c, 0x09cc), tarantula, 'gamesir-tarantula-pro')).toBeUndefined();
    const board = { model: model('gp2040-ce') as Model };
    expect(skinOf(ids(0x054c, 0x09cc), board, undefined)).toBeUndefined();
  });

  it('draws a pad answered "None of these" as none of the pads its ids offered', () => {
    expect(skinOf(ids(0x054c, 0x09cc), unknown, NONE)).toBeUndefined();
  });

  it('draws no other pad as itself, a DualSense Edge and a DualShock 3 among them', () => {
    expect(skinOf(ids(0x054c, 0x0df2), unknown, undefined)).toBeUndefined();
    expect(skinOf(ids(0x054c, 0x0268), unknown, undefined)).toBeUndefined();
    const edge = { model: model('sony-dualsense-edge') as Model };
    expect(skinOf(ids(0x054c, 0x0df2), edge, undefined)).toBeUndefined();
  });
});

describe('which pads get the PlayStation stage', () => {
  it('follows what a pad presents as by its ids, even once it is known as another model', () => {
    const tarantula = { model: model('gamesir-tarantula-pro') as Model };
    expect(presentsAs(ids(0x054c, 0x09cc), tarantula)).toBe('dualshock-4');
    expect(presentsAs(ids(0x054c, 0x0ce6), unknown)).toBe('dualsense');
  });

  it('follows the model a pad with no ids is recognised as', () => {
    const recognised = { model: model('sony-dualshock-4') as Model };
    expect(presentsAs({ vendor: undefined, product: undefined }, recognised)).toBe('dualshock-4');
    expect(presentsAs({ vendor: undefined, product: undefined }, unknown)).toBeUndefined();
  });

  it('gives no other pad the stage', () => {
    expect(presentsAs(ids(0x045e, 0x028e), unknown)).toBeUndefined();
    expect(presentsAs(ids(0x1532, 0x0401), unknown)).toBeUndefined();
  });

  it('gives a Switch Pro Controller none, though it is drawn as itself, as it gets Nintendo’s', () => {
    const pro = { model: model('nintendo-switch-pro-controller') as Model };
    expect(skinOf(ids(0x057e, 0x2009), unknown, undefined)).toBe('switch-pro');
    expect(presentsAs(ids(0x057e, 0x2009), unknown)).toBeUndefined();
    expect(presentsAs(ids(0x057e, 0x2009), pro)).toBeUndefined();
    expect(presentsAs({ vendor: undefined, product: undefined }, pro)).toBeUndefined();
  });
});
