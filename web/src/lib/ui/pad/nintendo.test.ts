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
  type Point
} from './geometry';
import { NINTENDO_PADS, ringOf, type NintendoSkin } from './nintendo';
import { mirror, whole } from './shapes';
import { DRAWINGS, skinOf } from './skins';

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
 * line of the connection and battery there, its icons and a full battery's level, taken as 80
 * pixels wide, and as tall as its icons at 12 pixels (PadStatus.svelte). */
const LEAST = 17 * 16;
const STATUS = { width: 80, height: 16 };

/** Each Nintendo pad drawn as itself, by its name, and its published width and height in mm. */
const PADS: Record<NintendoSkin, { name: string; size: [number, number] }> = {
  'switch-pro': { name: 'Switch Pro Controller', size: [152, 106] },
  'switch-2-pro': { name: 'Switch 2 Pro Controller', size: [148, 105] }
};

for (const skin of Object.keys(PADS) as NintendoSkin[]) {
  const { name, size } = PADS[skin];
  const pad = NINTENDO_PADS[skin];
  const drawing = DRAWINGS[skin];
  const body = along(whole(pad.outline));

  /** Whether a circle lies wholly inside the body. */
  const within = ([x, y]: Point, r: number) =>
    inside([x, y], body) && body.every(([bx, by]) => Math.hypot(bx - x, by - y) > r);

  /** Each round part and the circle it fills: the buttons with their sockets, the sticks' wells,
   * the d-pad's reach, the square buttons' corners and Home's ring; the small buttons grown, as on
   * a phone. */
  const parts = (grow = 1) => {
    const { start, capture, home, face, dpad, c } = pad;
    const square = (side: number) => (side / 2 + 2.5) * Math.SQRT2 * grow;
    const small = [
      { name: '−', at: [600 - start.x, start.y] as Point, r: (start.r + 3) * grow },
      { name: '+', at: [start.x, start.y] as Point, r: (start.r + 3) * grow },
      { name: 'Capture', at: [capture.x, capture.y] as Point, r: square(capture.side) },
      { name: 'Home', at: [home.x, home.y] as Point, r: (home.ring ?? home.r + 3) * grow },
      ...(c ? [{ name: 'C', at: [c.x, c.y] as Point, r: square(c.side) }] : [])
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
  };

  describe(`the ${name} drawn as itself`, () => {
    it(`is drawn at its published size, about ${size[0]} × ${size[1]} mm, at the DualSense’s scale`, () => {
      // At the DualSense's scale (PER_MM). The published height is seen from the front, so it
      // takes in L and R where they stand above the top edge.
      const shoulders = along(pad.shoulder.outline);
      const front = [...body, ...shoulders, ...shoulders.map(mirror)];
      const [width, height] = extent(front).map((units) => units / PER_MM);
      expect(Math.abs(width - size[0])).toBeLessThan(2);
      expect(Math.abs(height - size[1])).toBeLessThan(2);
    });

    it('places its parts inside its outline, the motors and player lights among them', () => {
      for (const { name, at, r } of parts().all) expect(within(at, r), name).toBe(true);
      // A motor's ring, and the lines either side of it while it plays (Motors.svelte).
      const { x, y } = pad.motor;
      expect(within([x, y], 12)).toBe(true);
      for (const side of [-29, 29]) expect(inside([x + side, y], body)).toBe(true);
      if (!pad.players) return;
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
          const between = Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) - a.r - b.r;
          expect(between, `${a.name} and ${b.name}`).toBeGreaterThan(0);
        }
      }
    });

    it('puts the connection and battery between L and R, above the top edge', () => {
      const [, top, , height] = drawing.viewBox;
      // Centred there, clear of the outline, the shoulders and the triggers, with the drawing
      // LEAST pixels tall, where a pixel is the most units.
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
      // And the whole outline in its box, with its shadow under it.
      for (const [x, py] of body) {
        expect(x).toBeGreaterThan(drawing.viewBox[0]);
        expect(py + 7).toBeLessThan(top + height);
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

    it('starts each seam beyond its outer edge, clipped there by the body', () => {
      expect(inside(pad.grip[0], body)).toBe(false);
      for (const point of pad.grip.slice(1, -1)) expect(inside(point, body)).toBe(true);
    });

    it('is drawn with Nintendo’s labels', () => {
      expect(drawing.labels).toBe('nintendo');
    });
  });
}

describe('the Switch Pro Controller drawn as itself', () => {
  const pad = NINTENDO_PADS['switch-pro'];
  const body = along(whole(pad.outline));

  it('puts the four player lights in a row on the bottom edge between the grips', () => {
    const { y, spacing, width, height } = pad.players!;
    const { dpad, sticks } = pad;
    const clear = [
      { name: 'd-pad', at: [dpad.x, dpad.y] as Point, r: CROSS * dpad.scale },
      { name: 'right stick', at: sticks[1], r: WELL }
    ];
    for (let i = 0; i < 4; i++) {
      const middle = 300 + (i - 1.5) * spacing;
      // Just above the edge, wherever along the row, and clear of the d-pad and the right stick.
      const edge = bottomAt(body, middle);
      expect(edge - (y + height / 2)).toBeGreaterThan(0);
      expect(edge - (y + height / 2)).toBeLessThan(12);
      for (const { name, at, r } of clear) {
        const nearest = [
          Math.max(middle - width / 2, Math.min(at[0], middle + width / 2)),
          Math.max(y - height / 2, Math.min(at[1], y + height / 2))
        ];
        expect(Math.hypot(at[0] - nearest[0], at[1] - nearest[1]), name).toBeGreaterThan(r);
      }
    }
  });

  it('runs each grip’s seam across its handle, from beyond its outer edge to beyond its inner one', () => {
    const inner = pad.grip.at(-1)!;
    expect(inside(inner, body)).toBe(false);
    // Its inner end is between the grips, under the edge between them.
    expect(inner[1]).toBeGreaterThan(bottomAt(body, 300));
  });

  it('lights its Home ring as padbench last set it, dim from 1 to 8 and bright from 9, and shows it unknown until then', () => {
    expect(pad.home.ring).toBeGreaterThan(pad.home.r);
    expect([undefined, 0, 1, 8, 9, 15].map(ringOf)).toEqual([
      'unknown',
      'off',
      'dim',
      'dim',
      'bright',
      'bright'
    ]);
  });
});

describe('the Switch 2 Pro Controller drawn as itself', () => {
  const pad = NINTENDO_PADS['switch-2-pro'];
  const body = along(whole(pad.outline));

  it('runs its face’s seam down each side and round under the face to the middle, where they meet', () => {
    const end = pad.grip.at(-1)!;
    expect(end[0]).toBe(300);
    expect(inside(end, body)).toBe(true);
    // Level where the two halves meet, and above the edge between the grips.
    expect(pad.grip.at(-2)![1]).toBe(end[1]);
    expect(end[1]).toBeLessThan(bottomAt(body, 300));
  });

  it('puts C low in the middle, between the d-pad and the right stick', () => {
    const { c, dpad, sticks } = pad;
    expect(c!.x).toBe(300);
    expect(c!.y).toBeGreaterThan(dpad.y);
    expect(c!.y).toBeGreaterThan(sticks[1][1]);
    expect(dpad.x).toBeLessThan(c!.x);
    expect(sticks[1][0]).toBeGreaterThan(c!.x);
  });

  it('stands GL and GR below its grips, clear of the body and of each other, turned with the grips’ inner edges', () => {
    const { x, y, tilt } = pad.paddle!;
    const tabs = [pill('GR', [x, y], 34, 16, tilt), pill('GL', [600 - x, y], 34, 16, -tilt)];
    for (const tab of tabs) {
      for (const point of body) expect(gap(tab, round('', point, 0)), tab.name).toBeGreaterThan(0);
      expect(inside(tab.from, body), tab.name).toBe(false);
    }
    expect(gap(tabs[0], tabs[1])).toBeGreaterThan(0);
    // Along the right grip's inner edge, from where it leaves the edge between the grips down to
    // its tip.
    const edge = pad.outline
      .filter(([px, py]) => px < 480 && py > 320 && py < 400)
      .toSorted(([, ay], [, by]) => ay - by);
    const [[ax, ay], [bx, by]] = [edge[0], edge.at(-1)!];
    const angle = (Math.atan2(by - ay, bx - ax) * 180) / Math.PI;
    expect(Math.abs(angle - tilt)).toBeLessThan(5);
  });

  it('labels C, GL and GR as the Switch 2’s pads print them', () => {
    const printed = { labels: 'nintendo', printed: pad.printed } as const;
    expect(familyWord('misc2', printed)).toBe('C');
    expect(familyWord('left_paddle1', printed)).toBe('GL');
    expect(familyWord('right_paddle1', printed)).toBe('GR');
  });

  it('draws no player lights, which are on its top edge, nor a ring round Home', () => {
    expect(pad.players).toBeUndefined();
    expect(pad.home.ring).toBeUndefined();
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

  it('draws a Switch 2 Pro Controller as itself, by its ids or its model, and no lone Joy-Con as either', () => {
    expect(skinOf(ids(0x057e, 0x2069), unknown, undefined)).toBe('switch-2-pro');
    const two = { model: model('nintendo-switch-2-pro-controller') as Model };
    expect(skinOf(ids(0x057e, 0x2069), two, undefined)).toBe('switch-2-pro');
    expect(skinOf(ids(0x057e, 0x2006), unknown, undefined)).toBeUndefined();
  });
});
