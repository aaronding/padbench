import { describe, expect, it } from 'vitest';
import { familyWord } from '$lib/model/labels';
import { NONE, type Model } from '$lib/model/models';
import {
  along,
  bottomAt,
  extent,
  gap,
  inside,
  PER_MM,
  pill,
  round,
  topAt,
  type Part,
  type Point
} from './geometry';
import { mirror, triggerFill, whole } from './shapes';
import { DRAWINGS, skinOf } from './skins';
import { STEAM_SKIN } from './steam';
import { STEAM_PAD as pad } from './steam-pad';

/** A stick's well, and the cross d-pad's reach at its full size, as Stick.svelte and Dpad.svelte
 * draw them; and how much the small buttons grow when the drawing is narrow (PadDrawing.svelte). */
const WELL = 46;
const CROSS = 52;
const GROWN = 1.4;

/** The drawing's height at 17rem, the least a stage keeps it at, in pixels; and the line of the
 * connection and battery there, taken as 80 pixels wide and 16 tall (PadStatus.svelte). */
const LEAST = 17 * 16;
const STATUS = { width: 80, height: 16 };

const FACE: Point[] = [
  [0, -1],
  [-1, 0],
  [1, 0],
  [0, 1]
];

const drawing = DRAWINGS[STEAM_SKIN];
const body = along(whole(pad.outline));

/** Whether a part lies wholly inside the body. */
const within = ({ from, to, r }: Part) =>
  [from, to].every((at) => inside(at, body)) &&
  body.every((point) => gap(round('', point, 0), { name: '', from, to, r }) > 0);

/** The trackpads with the gap round them, as SteamPad.svelte draws them, the right first: each a
 * square with rounded corners, which is every point within its corners' radius of a smaller
 * square, turned with it. */
const { trackpad } = pad;
const trackpads = [
  { x: trackpad.x, tilt: trackpad.tilt },
  { x: 600 - trackpad.x, tilt: -trackpad.tilt }
].map(({ x, tilt }) => {
  const [cos, sin] = [Math.cos((tilt * Math.PI) / 180), Math.sin((tilt * Math.PI) / 180)];
  const [core, r] = [trackpad.side / 2 - trackpad.radius, trackpad.radius + 3];
  /** The pad's own frame, from the drawing's, and back. */
  const local = ([px, py]: Point): Point => {
    const [dx, dy] = [px - x, py - trackpad.y];
    return [dx * cos + dy * sin, -dx * sin + dy * cos];
  };
  const placed = ([u, v]: Point): Point => [x + u * cos - v * sin, trackpad.y + u * sin + v * cos];
  /** How far a point is from the gap's outer edge, outside it. */
  const from = (point: Point) => {
    const [u, v] = local(point);
    return Math.hypot(Math.max(Math.abs(u) - core, 0), Math.max(Math.abs(v) - core, 0)) - r;
  };
  /** Points round that edge: round each corner, the way it faces, and along each side. */
  const edge: Point[] = [];
  for (let angle = 1; angle < 360; angle += 2) {
    const [cu, cv] = [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)];
    edge.push(placed([Math.sign(cu) * core + cu * r, Math.sign(cv) * core + cv * r]));
  }
  for (let t = -core; t <= core; t += 2) {
    const out = core + r;
    edge.push(
      ...(
        [
          [t, -out],
          [t, out],
          [-out, t],
          [out, t]
        ] as Point[]
      ).map(placed)
    );
  }
  /** How far a part is from it, from edge to edge. */
  const apart = (part: Part) => {
    let least = Infinity;
    for (let step = 0; step <= 20; step++) {
      const t = step / 20;
      least = Math.min(
        least,
        from([
          part.from[0] + t * (part.to[0] - part.from[0]),
          part.from[1] + t * (part.to[1] - part.from[1])
        ])
      );
    }
    return least - part.r;
  };
  return { edge, apart };
});

/** Each part, with its socket: View, Menu, the Steam button and Quick Access, the face buttons,
 * the sticks' wells and the d-pad's reach; the small buttons grown, as on a phone. */
function parts(grow = 1) {
  const { start, guide, quick, face, dpad, sticks } = pad;
  const small = [
    pill('View', [600 - start.x, start.y], (start.width + 4) * grow, (start.height + 4) * grow),
    pill('Menu', [start.x, start.y], (start.width + 4) * grow, (start.height + 4) * grow),
    round('Steam', [guide.x, guide.y], (guide.r + 3) * grow),
    pill('Quick Access', [quick.x, quick.y], (quick.width + 4) * grow, (quick.height + 4) * grow)
  ];
  return {
    small,
    all: [
      ...small,
      ...sticks.map((at, i) => round(`stick ${i}`, at, WELL)),
      ...FACE.map(([dx, dy], i) =>
        round(`face ${i}`, [face.x + dx * face.spread, face.y + dy * face.spread], face.r + 3)
      ),
      round('d-pad', [dpad.x, dpad.y], CROSS * dpad.scale),
      round('light', [pad.light.x, pad.light.y], pad.light.r)
    ]
  };
}

describe('the Steam Controller, traced from a front view', () => {
  it('is drawn 159 mm wide, the published width, at the DualSense’s scale', () => {
    const [width] = extent(body).map((units) => units / PER_MM);
    expect(Math.abs(width - 159)).toBeLessThan(2);
    // Its bumpers stand about 4 mm above the top edge, so they can carry their labels.
    const above =
      (topAt(body, 300) - Math.min(...along(pad.shoulder.outline).map(([, y]) => y))) / PER_MM;
    expect(above).toBeGreaterThan(2);
    expect(above).toBeLessThan(5);
  });

  it('places its parts inside its outline, the trackpads and the motors among them', () => {
    for (const part of parts().all) expect(within(part), part.name).toBe(true);
    for (const { edge } of trackpads) {
      for (const point of edge) expect(inside(point, body), `${point}`).toBe(true);
    }
    // A motor's coil, and the lines either side of it while it plays (Motors.svelte).
    const [x, y] = pad.motor;
    expect(within(round('motor', [x, y], 12))).toBe(true);
    for (const side of [-29, 29]) expect(inside([x + side, y], body)).toBe(true);
  });

  it('keeps its trackpads clear of every other part, and of each other', () => {
    for (const { apart } of trackpads) {
      for (const part of parts().all) expect(apart(part), part.name).toBeGreaterThan(0);
    }
    const [right, left] = trackpads;
    for (const point of left.edge) {
      expect(right.apart(round('', point, 0)), `${point}`).toBeGreaterThan(0);
    }
  });

  it('keeps its small buttons apart when they grow whole, as on a phone', () => {
    const { small, all } = parts(GROWN);
    for (const a of small) {
      expect(within(a), a.name).toBe(true);
      for (const b of all) {
        if (a !== b) expect(gap(a, b), `${a.name} and ${b.name}`).toBeGreaterThan(0);
      }
      for (const { apart } of trackpads) expect(apart(a), a.name).toBeGreaterThan(0);
    }
  });

  it('runs the edge of the trackpads’ tray under the sticks, round the trackpads and down the grips', () => {
    const tray = along([...pad.tray.slice(1).map(mirror).reverse(), ...pad.tray], false);
    // Its top under both sticks' centres, within their wells, which hide it there: where it
    // crosses below each.
    for (const [x, y] of pad.sticks) {
      const under = tray.slice(1).flatMap(([bx, by], i) => {
        const [ax, ay] = tray[i];
        return (ax - x) * (bx - x) <= 0 && ax !== bx
          ? [ay + ((x - ax) * (by - ay)) / (bx - ax)]
          : [];
      });
      expect(under).toHaveLength(1);
      expect(under[0]).toBeGreaterThan(y);
      expect(under[0] - y).toBeLessThan(WELL);
    }
    // Clear of the trackpads, and inside the body until it fades out on the grips.
    for (const point of tray) {
      expect(inside(point, body), `${point}`).toBe(true);
      for (const { apart } of trackpads) {
        expect(apart(round('', point, 0)), `${point}`).toBeGreaterThan(0);
      }
    }
  });

  it('puts the connection and battery between LB and RB, above the top edge', () => {
    const [, top, , height] = drawing.viewBox;
    const perPx = height / LEAST;
    const [half, tall] = [(STATUS.width / 2) * perPx, STATUS.height * perPx];
    const middle = top + drawing.status * height;
    const [y0, y1] = [middle - tall / 2, middle + tall / 2];
    expect(y0).toBeGreaterThan(top);
    expect(y1).toBeLessThan(topAt(body, 300));
    const sides = [pad.shoulder.outline, pad.trigger.outline].flatMap((part) => [
      along(part),
      along(part.map(mirror))
    ]);
    for (const [x, y] of [...body, ...sides.flat()]) {
      expect(Math.abs(x - 300) < half && y > y0 && y < y1, `${x} ${y}`).toBe(false);
    }
    // And the whole drawing in its box: the triggers at the top, and the outline with its shadow
    // under it.
    expect(Math.min(...along(pad.trigger.outline).map(([, y]) => y))).toBeGreaterThan(top);
    for (const [x, y] of body) {
      expect(x).toBeGreaterThan(drawing.viewBox[0]);
      expect(y + 7).toBeLessThan(top + height);
    }
  });

  it('leaves its margin empty beside the pad’s top third, where the trigger meters stand', () => {
    const [x0, top, width, height] = drawing.viewBox;
    const parts = [body, along(pad.shoulder.outline), along(pad.trigger.outline)];
    const reach = parts.flat().filter(([, y]) => y <= top + height / 3);
    expect(Math.max(...reach.map(([x]) => x))).toBeLessThanOrEqual(
      x0 + width * (1 - drawing.margin)
    );
  });

  it('shows RB above the top edge and RT above it, each with room for its label', () => {
    const [shoulder, trigger] = [along(pad.shoulder.outline), along(pad.trigger.outline)];
    const [[sx, sy], [tx, ty]] = [pad.shoulder.label, pad.trigger.label];
    // A label's letters stand about 5 above and below its middle.
    expect(sy - 5).toBeGreaterThan(topAt(shoulder, sx));
    expect(sy + 5).toBeLessThan(topAt(body, sx));
    expect(ty - 5).toBeGreaterThan(topAt(trigger, tx));
    expect(ty + 5).toBeLessThan(topAt(shoulder, tx));
    // Behind the body, so their lower edges are hidden under its top edge, all along the trigger.
    expect(bottomAt(shoulder, sx)).toBeGreaterThan(topAt(body, sx));
    const xs = trigger.map(([x]) => x);
    for (let x = Math.min(...xs) + 1; x < Math.max(...xs); x += 2) {
      expect(bottomAt(trigger, x), `${x}`).toBeGreaterThan(topAt(shoulder, x));
    }
  });

  it('fills its triggers from their bumpers’ top, so a light pull shows', () => {
    const [shoulder, trigger] = [along(pad.shoulder.outline), along(pad.trigger.outline)];
    const fill = triggerFill(pad);
    const x = pad.trigger.label[0];
    expect(Math.abs(pad.trigger.base - topAt(shoulder, x))).toBeLessThan(2);
    expect(pad.trigger.base - fill.reach).toBeCloseTo(topAt(trigger, x), 0);
    expect(Math.max(...trigger.map(([, y]) => y))).toBeLessThan(fill.y);
    for (let at = fill.x; at <= fill.x + fill.width; at += 0.5) {
      expect(bottomAt(shoulder, at), `${at}`).toBeGreaterThan(fill.y);
    }
  });

  it('is drawn with Xbox labels, and the words the Steam family prints', () => {
    expect(drawing.labels).toBe('xbox');
    const printed = { labels: 'xbox', printed: 'steam' } as const;
    expect(familyWord('left_paddle1', printed)).toBe('L4');
    expect(familyWord('left_paddle2', printed)).toBe('L5');
    expect(familyWord('right_paddle1', printed)).toBe('R4');
    expect(familyWord('right_paddle2', printed)).toBe('R5');
    expect(familyWord('misc1', printed)).toBe('Quick Access');
    expect(familyWord('touchpad', printed)).toBe('Left trackpad');
    expect(familyWord('misc2', printed)).toBe('Right trackpad');
    expect(familyWord('guide', printed)).toBe('Steam');
    // Its other controls keep Xbox's.
    expect(familyWord('south', printed)).toBeUndefined();
  });
});

describe('the Steam Controller’s back buttons', () => {
  const { upper, lower } = pad.paddles;
  const tabs = [
    upper,
    lower,
    { ...upper, x: 600 - upper.x, tilt: -upper.tilt },
    { ...lower, x: 600 - lower.x, tilt: -lower.tilt }
  ].map((tab, i) => pill(['R4', 'R5', 'L4', 'L5'][i], [tab.x, tab.y], 34, 16, tab.tilt));

  it('stand below its grips, clear of the body and of each other', () => {
    for (const tab of tabs) {
      for (const point of body) expect(gap(tab, round('', point, 0)), tab.name).toBeGreaterThan(0);
      expect(inside(tab.from, body), tab.name).toBe(false);
      for (const other of tabs) if (other !== tab) expect(gap(tab, other)).toBeGreaterThan(0);
    }
  });

  it('turn with the grips’ inner edges, the upper above the lower', () => {
    expect(upper.y).toBeLessThan(lower.y);
    expect(upper.tilt).toBe(lower.tilt);
    const angle = (Math.atan2(lower.y - upper.y, lower.x - upper.x) * 180) / Math.PI;
    expect(Math.abs(angle - upper.tilt)).toBeLessThan(5);
  });
});

const model = (id: string): Pick<Model, 'id'> => ({ id });
const ids = (vendor: number, product: number) => ({ vendor, product });
const unknown = { model: undefined };

describe('which pads are drawn as the Steam Controller', () => {
  it('draws a pad with its ids as one: over USB, over Bluetooth, and through either receiver', () => {
    for (const product of [0x1302, 0x1303, 0x1304, 0x1305]) {
      expect(skinOf(ids(0x28de, product), unknown, undefined), product.toString(16)).toBe(
        STEAM_SKIN
      );
    }
  });

  it('draws a pad recognised as one as one, by its name alone where it reports no ids', () => {
    const steam = { model: model('valve-steam-controller') as Model };
    expect(skinOf(ids(0x28de, 0x1302), steam, undefined)).toBe(STEAM_SKIN);
    expect(skinOf({ vendor: undefined, product: undefined }, steam, undefined)).toBe(STEAM_SKIN);
  });

  it('draws a pad known as another model as that model, and one answered "None of these" as none', () => {
    const other = { model: model('gp2040-ce') as Model };
    expect(skinOf(ids(0x28de, 0x1302), other, 'gp2040-ce')).toBeUndefined();
    expect(skinOf(ids(0x28de, 0x1302), unknown, NONE)).toBeUndefined();
  });

  it('draws none of Valve’s other ids so: the original Steam Controller, the Steam Deck, nor the pad Steam makes', () => {
    for (const product of [0x1102, 0x1142, 0x1205, 0x11ff]) {
      expect(
        skinOf(ids(0x28de, product), unknown, undefined),
        product.toString(16)
      ).toBeUndefined();
    }
  });
});
