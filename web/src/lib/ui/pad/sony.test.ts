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

describe('the DualShock 4, traced from a photograph', () => {
  const pad = SONY_PADS['dualshock-4'];
  const body = along(whole(pad.outline));

  /** A part as a line with a radius round it: a round button is a point, and a pill the line
   * along its middle, between the centres of its rounded ends. */
  type Part = { name: string; from: Point; to: Point; r: number };
  const round = (name: string, at: Point, r: number): Part => ({ name, from: at, to: at, r });

  /** How far a point is from a part's line. */
  function toLine([x, y]: Point, { from: [ax, ay], to: [bx, by] }: Part): number {
    const length = (bx - ax) ** 2 + (by - ay) ** 2;
    const t =
      length === 0
        ? 0
        : Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / length));
    return Math.hypot(x - (ax + t * (bx - ax)), y - (ay + t * (by - ay)));
  }

  /** How far apart two parts are, from edge to edge, by points along the first. */
  function gap(a: Part, b: Part): number {
    let least = Infinity;
    for (let step = 0; step <= 20; step++) {
      const t = step / 20;
      const at: Point = [
        a.from[0] + t * (a.to[0] - a.from[0]),
        a.from[1] + t * (a.to[1] - a.from[1])
      ];
      least = Math.min(least, toLine(at, b));
    }
    return least - a.r - b.r;
  }

  /** Whether a part lies wholly inside the body. */
  const within = ({ from, to, r }: Part) =>
    [from, to].every((at) => inside(at, body)) &&
    body.every((point) => gap(round('', point, 0), { name: '', from, to, r }) > 0);

  /** A stick's well and the split d-pad's socket at its full size, as Stick.svelte and Dpad.svelte
   * draw them, and how much the small buttons grow when the drawing is narrow
   * (PadDrawing.svelte). */
  const WELL = 46;
  const SOCKET = 59;
  const GROWN = 1.4;

  /** The drawing's height at 17rem, the least Nintendo's stage keeps its own at, in pixels; and the
   * line of the connection and battery there, taken as 150 pixels wide, and as tall as its icons
   * at 12 pixels (PadStatus.svelte). */
  const LEAST = 17 * 16;
  const STATUS = { width: 150, height: 16 };

  /** Each part, with its socket: Share and Options as pills, standing as they lean, the PS button,
   * the face buttons, the sticks' wells and the d-pad's reach; the small buttons grown, as on a
   * phone. */
  function parts(grow = 1) {
    const { start, guide, face, dpad, sticks } = pad;
    const pill = (name: string, x: number, tilt: number): Part => {
      const half = ((start.height - start.width) / 2) * grow;
      const [dx, dy] = [Math.sin((tilt * Math.PI) / 180), -Math.cos((tilt * Math.PI) / 180)];
      return {
        name,
        from: [x - dx * half, start.y - dy * half],
        to: [x + dx * half, start.y + dy * half],
        r: (start.width / 2 + 2) * grow
      };
    };
    const small = [
      pill('Share', 600 - start.x, -start.tilt),
      pill('Options', start.x, start.tilt),
      round('PS', [guide.x, guide.y], (guide.r + 3) * grow)
    ];
    const FACE: Point[] = [
      [0, -1],
      [-1, 0],
      [1, 0],
      [0, 1]
    ];
    return {
      small,
      all: [
        ...small,
        ...sticks.map((at, i) => round(`stick ${i}`, at, WELL)),
        ...FACE.map(([dx, dy], i) =>
          round(`face ${i}`, [face.x + dx * face.spread, face.y + dy * face.spread], face.r + 3)
        ),
        round('d-pad', [dpad.x, dpad.y], SOCKET * dpad.scale)
      ]
    };
  }

  it('is drawn at its published size, about 162 × 98 mm, at the DualSense’s scale', () => {
    const extent = (curve: readonly Point[]) => {
      const [xs, ys] = [curve.map(([x]) => x), curve.map(([, y]) => y)];
      return [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
    };
    // The DualSense's drawing is measured from the pad, 160 mm wide. Traced at the published
    // width, the photograph's body comes to the published depth, with L1 and R1 standing about
    // 3 mm above its top edge, so the depth is the body's.
    const perMm = extent(along(whole(SONY_PADS.dualsense.outline)))[0] / 160;
    const [width, height] = extent(body).map((units) => units / perMm);
    expect(Math.abs(width - 162)).toBeLessThan(2);
    expect(Math.abs(height - 98)).toBeLessThan(2);
  });

  it('places its parts inside its outline, the wells, the touchpad and the motors among them', () => {
    for (const part of parts().all) expect(within(part), part.name).toBe(true);
    for (const { x, y, well } of [pad.dpad, pad.face]) {
      expect(within(round('well', [x, y], well!))).toBe(true);
    }
    const { x, y, width, height } = pad.touchpad;
    for (const corner of [
      [x, y],
      [x + width, y],
      [x, y + height],
      [x + width, y + height]
    ] as const) {
      expect(inside(corner, body), `${corner}`).toBe(true);
    }
    // A motor's can, and the lines either side of it while it plays (Motors.svelte).
    const { motor } = pad;
    expect(within(round('motor', [motor.x, motor.y], 22))).toBe(true);
    for (const side of [-39, 39]) expect(inside([motor.x + side, motor.y], body)).toBe(true);
  });

  it('keeps Share, Options and the PS button apart when they grow whole, as on a phone', () => {
    const { small, all } = parts(GROWN);
    const touchpad = pad.touchpad;
    for (const a of small) {
      expect(within(a), a.name).toBe(true);
      for (const b of all) {
        if (a !== b) expect(gap(a, b), `${a.name} and ${b.name}`).toBeGreaterThan(0);
      }
      // Clear of the touchpad, which Share and Options stand beside and the PS button is under.
      const ends = [a.from, a.to];
      const clear = ends.every(
        ([x, y]) =>
          x + a.r < touchpad.x ||
          x - a.r > touchpad.x + touchpad.width ||
          y - a.r > touchpad.y + touchpad.height
      );
      expect(clear, a.name).toBe(true);
    }
  });

  it('puts the connection and battery just under the bottom edge between the grips', () => {
    const [, top, , height] = pad.viewBox;
    const below = top + pad.status * height - bottomAt(body, 300);
    expect(below).toBeGreaterThan(0);
    expect(below).toBeLessThan(20);
    // Between the grips and clear of the outline, under the bulges below the sticks too, centred
    // and from its top down, with the drawing LEAST pixels tall, where a pixel is the most units.
    const perPx = height / LEAST;
    const [half, tall] = [(STATUS.width / 2) * perPx, STATUS.height * perPx];
    const [y0, y1] = [top + pad.status * height, top + pad.status * height + tall];
    expect(inside([300, (y0 + y1) / 2], body)).toBe(false);
    for (const [x, y] of body) {
      expect(Math.abs(x - 300) < half && y > y0 && y < y1, `${x} ${y}`).toBe(false);
    }
    // And the whole drawing in its box: the triggers at the top, and the outline with its shadow
    // under it.
    expect(Math.min(...along(pad.trigger.outline).map(([, y]) => y))).toBeGreaterThan(top);
    for (const [x, y] of body) {
      expect(x).toBeGreaterThan(pad.viewBox[0]);
      expect(y + 7).toBeLessThan(top + height);
    }
  });

  it('shows L1 and R1 above the top edge and L2 and R2 above them, each with room for its label', () => {
    const [shoulder, trigger] = [along(pad.shoulder.outline), along(pad.trigger.outline)];
    const [[sx, sy], [tx, ty]] = [pad.shoulder.label, pad.trigger.label];
    // A label's letters stand about 5 above and below its middle.
    expect(sy - 5).toBeGreaterThan(topAt(shoulder, sx));
    expect(sy + 5).toBeLessThan(topAt(body, sx));
    expect(ty - 5).toBeGreaterThan(topAt(trigger, tx));
    expect(ty + 5).toBeLessThan(topAt(shoulder, tx));
    // Behind the body, so their lower edges are hidden under its top edge.
    expect(bottomAt(shoulder, sx)).toBeGreaterThan(topAt(body, sx));
    expect(bottomAt(trigger, tx)).toBeGreaterThan(topAt(shoulder, tx));
  });

  it('lays the light bar’s strip across the touchpad’s top, over none of it', () => {
    expect('top' in pad.light).toBe(true);
    if (!('top' in pad.light)) return;
    const [[left, y], [right]] = pad.light.top;
    const { touchpad } = pad;
    // The strip is 5 wide, with round ends (PadDrawing.svelte).
    expect(y + 2.5).toBeLessThanOrEqual(touchpad.y);
    expect(left - 2.5).toBeGreaterThan(touchpad.x);
    expect(right + 2.5).toBeLessThan(touchpad.x + touchpad.width);
    expect(y - 2.5).toBeGreaterThan(topAt(body, 300));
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
