import { describe, expect, it } from 'vitest';
import { NONE, type Model } from '$lib/model/models';
import { NINTENDO_PADS, ringOf } from './nintendo';
import { mirror, smooth, whole } from './shapes';
import { DRAWINGS, skinOf } from './skins';
import { SONY_PADS } from './sony';

type Point = readonly [number, number];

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

/** Whether a point lies inside a closed curve, by the even-odd rule. */
function inside([x, y]: Point, curve: readonly Point[]): boolean {
  let within = false;
  for (let i = 0, j = curve.length - 1; i < curve.length; j = i++) {
    const [[xi, yi], [xj, yj]] = [curve[i], curve[j]];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) within = !within;
  }
  return within;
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

const topAt = (curve: readonly Point[], x: number) => crossings(curve, x)[0];
const bottomAt = (curve: readonly Point[], x: number) => crossings(curve, x).at(-1)!;

const pad = NINTENDO_PADS['switch-pro'];
const body = along(whole(pad.outline));

/** Whether a circle lies wholly inside the body. */
const within = ([x, y]: Point, r: number) =>
  inside([x, y], body) && body.every(([bx, by]) => Math.hypot(bx - x, by - y) > r);

/** A stick's well, and the cross d-pad's reach at its full size, as Stick.svelte and Dpad.svelte
 * draw them; and how much the small buttons grow when the drawing is narrow (PadDrawing.svelte). */
const WELL = 46;
const CROSS = 52;
const GROWN = 1.4;

/** The face buttons, each the way it sits from their centre: across, or up and down. */
const FACE: Point[] = [
  [0, -1],
  [-1, 0],
  [1, 0],
  [0, 1]
];

/** The drawing's least height on Nintendo's stage, which keeps it 17rem tall, in pixels; and the
 * line of the connection and battery there, taken as 150 pixels wide, and as tall as its icons
 * at 12 pixels (PadStatus.svelte). */
const LEAST = 17 * 16;
const STATUS = { width: 150, height: 16 };

/** Each round part and the circle it fills: the buttons with their sockets, the sticks' wells, the
 * d-pad's reach, Capture's corners and Home's ring; the small buttons grown, as on a phone. */
function parts(grow = 1) {
  const { start, capture, home, face, dpad } = pad;
  const small = [
    { name: '−', at: [600 - start.x, start.y] as Point, r: (start.r + 3) * grow },
    { name: '+', at: [start.x, start.y] as Point, r: (start.r + 3) * grow },
    {
      name: 'Capture',
      at: [capture.x, capture.y] as Point,
      r: (capture.side / 2 + 2.5) * Math.SQRT2 * grow
    },
    { name: 'Home', at: [home.x, home.y] as Point, r: home.ring * grow }
  ];
  return {
    small,
    all: [
      ...small,
      ...pad.sticks.map((at, i) => ({ name: `stick ${i}`, at, r: WELL })),
      ...FACE.map(([dx, dy], i) => ({
        name: `face ${i}`,
        at: [face.x + dx * face.across, face.y + dy * face.down] as Point,
        r: face.r + 3
      })),
      { name: 'd-pad', at: [dpad.x, dpad.y] as Point, r: CROSS * dpad.scale }
    ]
  };
}

describe('the Switch Pro Controller drawn as itself', () => {
  it('is drawn at its published size, about 152 × 106 mm, at the DualSense’s scale', () => {
    const extent = (curve: readonly Point[]) => {
      const [xs, ys] = [curve.map(([x]) => x), curve.map(([, y]) => y)];
      return [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
    };
    // The DualSense's drawing is measured from the pad, 160 mm wide. The published height is
    // seen from the front, so it takes in L and R where they stand above the top edge.
    const perMm = extent(along(whole(SONY_PADS.dualsense.outline)))[0] / 160;
    const shoulders = along(pad.shoulder.outline);
    const front = [...body, ...shoulders, ...shoulders.map(mirror)];
    const [width, height] = extent(front).map((units) => units / perMm);
    expect(Math.abs(width - 152)).toBeLessThan(2);
    expect(Math.abs(height - 106)).toBeLessThan(2);
  });

  it('places its parts inside its outline, the motors and player lights among them', () => {
    for (const { name, at, r } of parts().all) expect(within(at, r), name).toBe(true);
    // A motor's ring, and the lines either side of it while it plays (Motors.svelte).
    const { x, y } = pad.motor;
    expect(within([x, y], 12)).toBe(true);
    for (const side of [-29, 29]) expect(inside([x + side, y], body)).toBe(true);
    const { spacing, width, height } = pad.players;
    for (let i = 0; i < 4; i++) {
      const middle = 300 + (i - 1.5) * spacing;
      for (const dx of [-width / 2, width / 2]) {
        for (const dy of [-height / 2, height / 2]) {
          expect(inside([middle + dx, pad.players.y + dy], body)).toBe(true);
        }
      }
    }
  });

  it('keeps the small buttons apart when they grow whole, as on a phone', () => {
    const { small, all } = parts(GROWN);
    for (const a of small) {
      expect(within(a.at, a.r), a.name).toBe(true);
      for (const b of all) {
        if (a === b) continue;
        const gap = Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) - a.r - b.r;
        expect(gap, `${a.name} and ${b.name}`).toBeGreaterThan(0);
      }
    }
  });

  it('puts the four player lights in a row on the bottom edge between the grips', () => {
    const { y, spacing, width, height } = pad.players;
    for (let i = 0; i < 4; i++) {
      const middle = 300 + (i - 1.5) * spacing;
      // Just above the edge, wherever along the row, and clear of the d-pad and the right stick.
      const edge = bottomAt(body, middle);
      expect(edge - (y + height / 2)).toBeGreaterThan(0);
      expect(edge - (y + height / 2)).toBeLessThan(12);
      for (const { name, at, r } of parts().all) {
        const nearest = [
          Math.max(middle - width / 2, Math.min(at[0], middle + width / 2)),
          Math.max(y - height / 2, Math.min(at[1], y + height / 2))
        ];
        expect(Math.hypot(at[0] - nearest[0], at[1] - nearest[1]), name).toBeGreaterThan(r);
      }
    }
  });

  it('puts the connection and battery just under the bottom edge between the grips', () => {
    const [, top, , height] = pad.viewBox;
    const below = top + pad.status * height - bottomAt(body, 300);
    expect(below).toBeGreaterThan(pad.players.height);
    expect(below).toBeLessThan(20);
    // Between the grips and clear of the outline, centred and from its top down, with the drawing
    // at its least, LEAST pixels tall, where a pixel is the most units.
    const perPx = height / LEAST;
    const [half, tall] = [(STATUS.width / 2) * perPx, STATUS.height * perPx];
    const [y0, y1] = [top + pad.status * height, top + pad.status * height + tall];
    expect(inside([300, (y0 + y1) / 2], body)).toBe(false);
    for (const [x, y] of body) {
      expect(Math.abs(x - 300) < half && y > y0 && y < y1, `${x} ${y}`).toBe(false);
    }
    // And the whole outline in its box, with its shadow under it.
    for (const [x, py] of body) {
      expect(x).toBeGreaterThan(pad.viewBox[0]);
      expect(py + 7).toBeLessThan(top + height);
    }
  });

  it('shows L and R above the top edge and ZL and ZR above them, each with room for its label', () => {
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

  it('runs each grip’s seam across its handle, from beyond its outer edge to beyond its inner one', () => {
    const [outer, inner] = [pad.grip[0], pad.grip.at(-1)!];
    expect(inside(outer, body)).toBe(false);
    expect(inside(inner, body)).toBe(false);
    for (const point of pad.grip.slice(1, -1)) expect(inside(point, body)).toBe(true);
    // Its inner end is between the grips, under the edge between them.
    expect(inner[1]).toBeGreaterThan(bottomAt(body, 300));
  });

  it('lights its Home ring as padbench last set it, dim from 1 to 8 and bright from 9, and shows it unknown until then', () => {
    expect([undefined, 0, 1, 8, 9, 15].map(ringOf)).toEqual([
      'unknown',
      'off',
      'dim',
      'dim',
      'bright',
      'bright'
    ]);
  });

  it('is drawn with Nintendo’s labels', () => {
    expect(DRAWINGS['switch-pro'].labels).toBe('nintendo');
    expect(DRAWINGS['switch-pro'].viewBox).toEqual(pad.viewBox);
  });
});

const model = (id: string): Pick<Model, 'id'> => ({ id });
const ids = (vendor: number, product: number) => ({ vendor, product });
const unknown = { model: undefined };

describe('which pads are drawn as a Switch Pro Controller', () => {
  it('draws a pad with its ids as one, whoever made it', () => {
    expect(skinOf(ids(0x057e, 0x2009), unknown, undefined)).toBe('switch-pro');
  });

  it('draws a pad recognised as one as one, by its name alone where it reports no ids', () => {
    const pro = { model: model('nintendo-switch-pro-controller') as Model };
    expect(skinOf(ids(0x057e, 0x2009), pro, undefined)).toBe('switch-pro');
    expect(skinOf({ vendor: undefined, product: undefined }, pro, undefined)).toBe('switch-pro');
  });

  it('draws a copy answered as itself as what it is', () => {
    for (const copy of ['gamesir-g7-pro-8k', 'gp2040-ce', '8bitdo-pro-2', '8bitdo-m30']) {
      const known = { model: model(copy) as Model };
      expect(skinOf(ids(0x057e, 0x2009), known, copy), copy).toBeUndefined();
    }
  });

  it('draws a pad answered "None of these" as none of the pads its ids offered', () => {
    expect(skinOf(ids(0x057e, 0x2009), unknown, NONE)).toBeUndefined();
  });

  it('draws no other Nintendo pad as one, the Switch 2 Pro Controller among them', () => {
    expect(skinOf(ids(0x057e, 0x2069), unknown, undefined)).toBeUndefined();
    const two = { model: model('nintendo-switch-2-pro-controller') as Model };
    expect(skinOf(ids(0x057e, 0x2069), two, undefined)).toBeUndefined();
    expect(skinOf(ids(0x057e, 0x2006), unknown, undefined)).toBeUndefined();
  });
});
