import { describe, expect, it } from 'vitest';
import { NONE, type Model } from '$lib/model/models';
import { along, bottomAt, extent, inside, PER_MM, topAt, type Point } from './geometry';
import { mirror, triggerFill, whole } from './shapes';
import { DRAWINGS, skinOf } from './skins';
import { XBOX_SKINS } from './xbox';
import { TRIGGER_MOTOR, XBOX_PADS, type XboxPad } from './xbox-pads';

/** A part as a line with a radius round it: a round button is a point, and a pill the line along
 * its middle, between the centres of its rounded ends. */
type Part = { name: string; from: Point; to: Point; r: number };
const round = (name: string, at: Point, r: number): Part => ({ name, from: at, to: at, r });

/** A pill lying flat, or turned `tilt` degrees clockwise, of a length and a height. */
function pill(name: string, [x, y]: Point, length: number, height: number, tilt = 0): Part {
  const half = (length - height) / 2;
  const [dx, dy] = [Math.cos((tilt * Math.PI) / 180), Math.sin((tilt * Math.PI) / 180)];
  return {
    name,
    from: [x - dx * half, y - dy * half],
    to: [x + dx * half, y + dy * half],
    r: height / 2
  };
}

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

/** A stick's well, and the d-pads' reach at their full size, the disc's well and the cross's, as
 * Stick.svelte and Dpad.svelte draw them; and how much the small buttons grow when the drawing is
 * narrow (PadDrawing.svelte). */
const WELL = 46;
const DISC = 49;
const CROSS = 52;
const GROWN = 1.4;

/** The drawing's height at 17rem, the least Nintendo's stage keeps its own at, in pixels; and the
 * line of the connection and battery there, its icons and a full battery's level, taken as 80
 * pixels wide, and as tall as its icons at 12 pixels (PadStatus.svelte). */
const LEAST = 17 * 16;
const STATUS = { width: 80, height: 16 };

const FACE: Point[] = [
  [0, -1],
  [-1, 0],
  [1, 0],
  [0, 1]
];

/** Each part, with its socket: View, Menu and the guide button, the Series' Share, the face
 * buttons, the sticks' wells, the d-pad's reach, or the One's well or the Elite's marks round it,
 * and the Elite's profile button and lights; the small buttons grown, as on a phone. */
function parts(pad: XboxPad, grow = 1) {
  const { start, guide, face, dpad, sticks, share, profile, profiles, ticks } = pad;
  const small = [
    round('View', [600 - start.x, start.y], (start.r + 3) * grow),
    round('Menu', [start.x, start.y], (start.r + 3) * grow),
    round('guide', [guide.x, guide.y], (guide.r + 3) * grow),
    ...(share
      ? [pill('Share', [share.x, share.y], (share.width + 4) * grow, (share.height + 4) * grow)]
      : [])
  ];
  const reach = ticks?.long ?? dpad.well ?? (dpad.kind === 'disc' ? DISC : CROSS) * dpad.scale;
  return {
    small,
    all: [
      ...small,
      ...sticks.map((at, i) => round(`stick ${i}`, at, WELL)),
      ...FACE.map(([dx, dy], i) =>
        round(`face ${i}`, [face.x + dx * face.spread, face.y + dy * face.spread], face.r + 3)
      ),
      round('d-pad', [dpad.x, dpad.y], reach),
      ...(profile
        ? [pill('profile', [profile.x, profile.y], profile.width + 4, profile.height + 4)]
        : []),
      ...(profiles
        ? profiles.y.map((y, i) =>
            pill(`light ${i}`, [profiles.x, y], profiles.width, profiles.height)
          )
        : [])
    ]
  };
}

for (const skin of XBOX_SKINS) {
  const pad = XBOX_PADS[skin];
  const drawing = DRAWINGS[skin];
  const body = along(whole(pad.outline));

  /** Whether a part lies wholly inside the body. */
  const within = ({ from, to, r }: Part) =>
    [from, to].every((at) => inside(at, body)) &&
    body.every((point) => gap(round('', point, 0), { name: '', from, to, r }) > 0);

  describe(`the ${skin}, traced from a photograph`, () => {
    it('is drawn 153 mm wide, the published width, at the DualSense’s scale', () => {
      const [width] = extent(body).map((units) => units / PER_MM);
      expect(Math.abs(width - 153)).toBeLessThan(2);
      // Its bumpers stand about 3 mm above the top edge, as in the photograph.
      const above =
        (topAt(body, 300) - Math.min(...along(pad.shoulder.outline).map(([, y]) => y))) / PER_MM;
      expect(above).toBeGreaterThan(2);
      expect(above).toBeLessThan(4);
    });

    it('places its parts inside its outline, the motors among them', () => {
      for (const part of parts(pad).all) expect(within(part), part.name).toBe(true);
      // A motor's can, and the lines either side of it while it plays (Motors.svelte).
      const [x, y] = pad.motor;
      expect(within(round('motor', [x, y], 22))).toBe(true);
      for (const side of [-39, 39]) expect(inside([x + side, y], body)).toBe(true);
    });

    it('keeps its small buttons apart when they grow whole, as on a phone', () => {
      const { small, all } = parts(pad, GROWN);
      for (const a of small) {
        expect(within(a), a.name).toBe(true);
        for (const b of all) {
          if (a !== b) expect(gap(a, b), `${a.name} and ${b.name}`).toBeGreaterThan(0);
        }
      }
    });

    it('puts the connection and battery between LB and RB, above the top edge', () => {
      const [, top, , height] = drawing.viewBox;
      // Centred there, clear of the outline, the shoulders and the triggers, with the drawing LEAST
      // pixels tall, where a pixel is the most units.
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
      // And the whole drawing in its box: the triggers at the top, and the outline with its
      // shadow under it.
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

    it('shows the trigger motor on the trigger, above its bumper and clear of its label', () => {
      // The right one as Motors.svelte draws it, mirrored so its can is towards the trigger's outer
      // edge: the can, shaft and weight, from 22 units before its centre to 18.5 after it and 10
      // above and below, scaled and turned as TRIGGER_MOTOR says, with a unit of room round it.
      const [shoulder, trigger] = [along(pad.shoulder.outline), along(pad.trigger.outline)];
      const [x, y] = pad.triggerMotor;
      const { scale, tilt } = TRIGGER_MOTOR;
      const [cos, sin] = [Math.cos((tilt * Math.PI) / 180), Math.sin((tilt * Math.PI) / 180)];
      const [lx, ly] = pad.trigger.label;
      const room = 1 / scale;
      for (let u = -22 - room; u <= 18.5 + room; u += 0.5) {
        for (let v = -10 - room; v <= 10 + room; v += 0.5) {
          const at: Point = [
            x - u * scale * cos - v * scale * sin,
            y - u * scale * sin + v * scale * cos
          ];
          expect(inside(at, trigger), `${at}`).toBe(true);
          expect(inside(at, shoulder), `${at}`).toBe(false);
          // RT's letters, about 8 either side of its middle and 5 above and below.
          expect(Math.abs(at[0] - lx) < 9 && Math.abs(at[1] - ly) < 6, `${at}`).toBe(false);
        }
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

    it('is drawn with Xbox labels', () => {
      expect(DRAWINGS[skin].labels).toBe('xbox');
    });
  });
}

describe('the lines on an Xbox pad’s face', () => {
  for (const skin of ['xbox-one', 'xbox-elite-2'] as const) {
    it(`dip the ${skin}’s face under its guide button, out to beyond its top edge under RB`, () => {
      const pad = XBOX_PADS[skin];
      const body = along(whole(pad.outline));
      const nose = pad.nose!;
      expect(nose[0][0]).toBe(300);
      expect(nose[0][1]).toBeGreaterThan(pad.guide.y + pad.guide.r + 3);
      expect(inside(nose.at(-1)!, body)).toBe(false);
      for (const point of nose.slice(0, -1)) expect(inside(point, body), `${point}`).toBe(true);
    });
  }

  it('give the Series none: its face runs flat up to the top edge', () => {
    expect(XBOX_PADS['xbox-series'].nose).toBeUndefined();
    expect(XBOX_PADS['xbox-series'].grip).toBeUndefined();
  });

  it('run the Elite’s grips’ edges down their outer sides and across their handles', () => {
    const pad = XBOX_PADS['xbox-elite-2'];
    const body = along(whole(pad.outline));
    const grip = pad.grip!;
    expect(inside(grip[0], body)).toBe(false);
    expect(inside(grip.at(-1)!, body)).toBe(false);
    for (const point of grip.slice(1, -1)) expect(inside(point, body), `${point}`).toBe(true);
  });
});

describe('the Elite’s paddles', () => {
  const pad = XBOX_PADS['xbox-elite-2'];
  const body = along(whole(pad.outline));
  const { upper, lower } = pad.paddles!;
  const tabs = [
    upper,
    lower,
    { ...upper, x: 600 - upper.x, tilt: -upper.tilt },
    { ...lower, x: 600 - lower.x, tilt: -lower.tilt }
  ].map((tab, i) => pill(`P${i + 1}`, [tab.x, tab.y], 34, 16, tab.tilt));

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
    // Along the edge from the upper to the lower, as the inner edge runs.
    const angle = (Math.atan2(lower.y - upper.y, lower.x - upper.x) * 180) / Math.PI;
    expect(Math.abs(angle - upper.tilt)).toBeLessThan(5);
  });
});

const model = (id: string): Pick<Model, 'id'> => ({ id });
const ids = (vendor: number, product: number) => ({ vendor, product });
const unknown = { model: undefined };

describe('which pads are drawn as Xbox pads', () => {
  it('draws a pad with Microsoft’s ids for each as that pad', () => {
    const byIds: [number, string][] = [
      [0x02d1, 'xbox-one'],
      [0x02dd, 'xbox-one'],
      [0x02ea, 'xbox-one'],
      [0x02fd, 'xbox-one'],
      [0x0b20, 'xbox-one'],
      [0x0b12, 'xbox-series'],
      [0x0b13, 'xbox-series'],
      [0x0b00, 'xbox-elite-2'],
      [0x0b05, 'xbox-elite-2'],
      [0x0b22, 'xbox-elite-2']
    ];
    for (const [product, skin] of byIds) {
      expect(skinOf(ids(0x045e, product), unknown, undefined), product.toString(16)).toBe(skin);
    }
  });

  it('draws the device Windows makes for any Xbox pad as the One, until the player says which', () => {
    expect(skinOf(ids(0x045e, 0x02ff), unknown, undefined)).toBe('xbox-one');
    const series = { model: model('microsoft-xbox-wireless-controller') as Model };
    expect(skinOf(ids(0x045e, 0x02ff), series, 'microsoft-xbox-wireless-controller')).toBe(
      'xbox-series'
    );
    expect(skinOf(ids(0x045e, 0x02ff), unknown, NONE)).toBeUndefined();
  });

  it('draws a pad recognised as one as one, by its name alone where it reports no ids', () => {
    for (const [id, skin] of [
      ['microsoft-xbox-one-controller', 'xbox-one'],
      ['microsoft-xbox-wireless-controller', 'xbox-series'],
      ['microsoft-xbox-elite-series-2', 'xbox-elite-2']
    ] as const) {
      const known = { model: model(id) as Model };
      expect(skinOf({ vendor: undefined, product: undefined }, known, undefined)).toBe(skin);
    }
  });

  it('draws none from the ids 8BitDo’s pads present over Bluetooth, nor from an XInput pad’s', () => {
    expect(skinOf(ids(0x045e, 0x02e0), unknown, undefined)).toBeUndefined();
    expect(skinOf(ids(0x045e, 0x028e), unknown, undefined)).toBeUndefined();
    expect(skinOf({ vendor: undefined, product: undefined }, unknown, undefined)).toBeUndefined();
  });

  it('draws a pad known as another model as that model, and one answered "None of these" as none', () => {
    const board = { model: model('gp2040-ce') as Model };
    expect(skinOf(ids(0x045e, 0x0b12), board, 'gp2040-ce')).toBeUndefined();
    expect(skinOf(ids(0x045e, 0x0b12), unknown, NONE)).toBeUndefined();
  });

  it('draws no other Xbox pad as itself, the Xbox 360’s and the first Elite among them', () => {
    expect(skinOf(ids(0x045e, 0x02e3), unknown, undefined)).toBeUndefined();
    const x360 = { model: model('microsoft-xbox-360-controller') as Model };
    expect(skinOf(ids(0x045e, 0x028e), x360, undefined)).toBeUndefined();
  });
});
