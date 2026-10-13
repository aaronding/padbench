<!--
  The 3D pad, in the Motion card (docs/plan.md, The cards): the controller's shape given thickness,
  turned as the controller is, by the turn its sensors add up (model/orientation.ts), and seen from
  where the player sits, with what the sensors read over it: the gyroscope's turning arrows round
  its axes and the accelerometer's arrow from its centre. Its sticks, d-pad, face buttons and
  touchpad light as they are pressed, as the drawing's do. It is a canvas, drawn outside Svelte's
  reactivity on a frame where what it shows has changed: a turn that moves the pad by half a
  pixel or more, a control pressed or let go, or the sensors' arrows; and hidden from screen
  readers, who get the angles beside it.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import type { DeviceInfo } from '$lib/input/contract';
  import type { Controller } from '$lib/input/controllers.svelte';
  import type { LabelSet } from '$lib/model/controls';
  import { motionUnits } from '$lib/model/motion';
  import { canvasBox } from './canvas-box';
  import { onColoursChange, resolveColours } from './colours';
  import {
    faceOf,
    GYRO_AXES,
    THICKNESS,
    accelArrow,
    faceUp,
    onPad,
    outlineOf,
    turner,
    turningArc,
    type Point3
  } from './pad3d';

  let { controller, labels }: { controller: Controller; labels: LabelSet } = $props();

  let canvas: HTMLCanvasElement;

  const TOKENS = [
    '--surface-raised',
    '--surface',
    '--border',
    '--border-subtle',
    '--accent',
    '--bg',
    '--text',
    '--good',
    '--warn'
  ] as const;

  /** Each gyroscope axis's colour, as the traces under the pad draw it. */
  const AXIS_TOKENS = ['--accent', '--good', '--warn'] as const;

  /** The slowest turn the gyroscope's arrows show, in degrees a second. */
  const LEAST_TURN = 3;

  /** The controls the pad lights as they are pressed. */
  const LIT = [
    'touchpad',
    'left_stick',
    'right_stick',
    'dpad_up',
    'dpad_down',
    'dpad_left',
    'dpad_right',
    'north',
    'west',
    'east',
    'south'
  ];

  /** Half the sides of a box round all the pad draws, the pad and the sensors' arrows, in the pad's
   * own units: where the turn moves none of its corners by half a pixel, it moves nothing drawn
   * by more. */
  const REACH: Point3 = [1, 0.8, 0.8];

  /** Where a turn, as where it takes the pad's three axes, puts a point of the pad on a canvas
   * whose pad is `scale` pixels to its unit, from the canvas's centre, with the view's
   * perspective, into `out`. */
  function place(axes: readonly Point3[], [a, b, c]: Point3, scale: number, out: number[]): void {
    const [x, y, z] = axes;
    const k = 5 / (5 - (a * x[2] + b * y[2] + c * z[2]));
    out[0] = (a * x[0] + b * y[0] + c * z[0]) * scale * k;
    out[1] = (a * x[1] + b * y[1] + c * z[1]) * scale * k;
  }

  onMount(() => {
    let colours = resolveColours(canvas, TOKENS);
    const stop = onColoursChange(() => (colours = resolveColours(canvas, TOKENS)));
    const box = canvasBox(canvas);

    /** Each lit control's index in the device's buttons, or -1, found once for each
     * description. */
    let litFor: DeviceInfo | undefined;
    let litAt: number[] = [];
    /** What the pad was last drawn with: its box and the screen's density, the colours, the label
     * set, the controls lit as bits, the sensors' readings, and the turn, as where it takes the
     * pad's three axes. */
    let last:
      | {
          w: number;
          h: number;
          dpr: number;
          colours: typeof colours;
          labels: LabelSet;
          lit: number;
          gyro: readonly number[];
          accel: readonly number[];
          axes: Point3[];
        }
      | undefined;
    const from: number[] = [0, 0];
    const to: number[] = [0, 0];
    const corner: Point3 = [0, 0, 0];

    /** Whether the pad drawn last would look the same: nothing it shows changed, the arrows by
     * less than a hair, and the turn moved no corner round it by half a pixel. */
    function unchanged(next: NonNullable<typeof last>, scale: number): boolean {
      if (
        !last ||
        last.w !== next.w ||
        last.h !== next.h ||
        last.dpr !== next.dpr ||
        last.colours !== next.colours ||
        last.labels !== next.labels ||
        last.lit !== next.lit
      ) {
        return false;
      }
      for (let i = 0; i < 3; i++) {
        // A gyroscope arrow shown or hidden, or turned by half a degree a second.
        const shown = Math.abs(next.gyro[i]) >= LEAST_TURN;
        if (shown !== Math.abs(last.gyro[i]) >= LEAST_TURN) return false;
        if (Math.abs(next.gyro[i] - last.gyro[i]) >= 0.5) return false;
        if (Math.abs(next.accel[i] - last.accel[i]) >= 0.005) return false;
      }
      for (let i = 0; i < 8; i++) {
        corner[0] = i & 1 ? REACH[0] : -REACH[0];
        corner[1] = i & 2 ? REACH[1] : -REACH[1];
        corner[2] = i & 4 ? REACH[2] : -REACH[2];
        place(last.axes, corner, scale, from);
        place(next.axes, corner, scale, to);
        if (Math.hypot(to[0] - from[0], to[1] - from[1]) >= 0.5) return false;
      }
      return true;
    }

    let frame = requestAnimationFrame(function draw() {
      frame = requestAnimationFrame(draw);
      const { info, motion, pressed } = controller;
      const { width: w, height: h } = box;
      if (!info.motion || !motion || w === 0 || h === 0) return;
      const dpr = devicePixelRatio || 1;

      const { gyro, accel } = motionUnits(motion, info.motion.gyroRange, info.motion.accelRange);
      const turn = turner((v) => controller.orientation.rotate(v));
      if (litFor !== info) {
        litFor = info;
        litAt = LIT.map((id) => info.buttons.findIndex((button) => button.id === id));
      }
      const held = (id: string) => {
        const index = litAt[LIT.indexOf(id)];
        return index >= 0 && pressed[index] === true;
      };
      let lit = 0;
      for (let i = 0; i < LIT.length; i++) if (pressed[litAt[i]] === true) lit |= 1 << i;

      // A little perspective, so the near edge reads as near. The pad as large as its box lets
      // it be, with a little room round it for the sensors' arrows: a pad lying flat, as it
      // mostly does, fits with all of them in a box of any shape, and only one tipped well up can
      // reach past the box's top and bottom.
      const scale = Math.min(w / 2.3, h / 1.3);
      const next = {
        w,
        h,
        dpr,
        colours,
        labels,
        lit,
        gyro,
        accel,
        axes: [turn([1, 0, 0]), turn([0, 1, 0]), turn([0, 0, 1])]
      };
      if (unchanged(next, scale)) return;
      last = next;

      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      const g = canvas.getContext('2d')!;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      const project = ([a, b, c]: Point3): [number, number] => {
        const k = 5 / (5 - c);
        return [w / 2 + a * scale * k, h / 2 - b * scale * k];
      };
      const at = (p: Point3) => project(turn(p));
      const polygon = (points: [number, number][], fill: string) => {
        g.beginPath();
        points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
        g.closePath();
        g.fillStyle = fill;
        g.fill();
        g.strokeStyle = colours['--border'];
        g.lineWidth = 1.2;
        g.lineJoin = 'miter';
        g.stroke();
      };

      const t = THICKNESS;
      const outline = outlineOf(labels);
      // Each point of the outline on the face and on the back, turned and seen once a frame.
      const top = outline.map(([x, y]) => at([x, y, t]));
      const bottom = outline.map(([x, y]) => at([x, y, -t]));
      // The side walls that face the viewer, as one band: the outline is a curve in many short
      // walls, all of one colour, so they are filled together, with no seam between them, and the
      // band is edged above and below.
      const band = new Path2D();
      const edges = new Path2D();
      for (let k = 0; k < outline.length; k++) {
        const [x1, y1] = outline[k];
        const [x2, y2] = outline[(k + 1) % outline.length];
        if (turn([-(y2 - y1), x2 - x1, 0])[2] <= 0) continue;
        const next = (k + 1) % outline.length;
        const [a, b, c, d] = [top[k], top[next], bottom[next], bottom[k]];
        band.moveTo(...a);
        band.lineTo(...b);
        band.lineTo(...c);
        band.lineTo(...d);
        band.closePath();
        edges.moveTo(...a);
        edges.lineTo(...b);
        edges.moveTo(...d);
        edges.lineTo(...c);
      }
      g.fillStyle = colours['--border-subtle'];
      g.fill(band);
      g.strokeStyle = colours['--border'];
      g.lineWidth = 1.2;
      g.stroke(edges);
      /** What the sensors read, over the pad: the gyroscope's turning arrows round the pad's axes,
       * and the accelerometer's arrow from its centre. */
      const sensors = () => {
        g.lineCap = 'round';
        GYRO_AXES.forEach(({ axis, radius }, i) => {
          const rate = gyro[i];
          if (Math.abs(rate) < LEAST_TURN) return;
          const points = turningArc(axis, radius, rate).map(at);
          g.globalAlpha = Math.min(1, 0.35 + Math.abs(rate) / 300);
          g.strokeStyle = colours[AXIS_TOKENS[i]];
          g.lineWidth = 3;
          g.beginPath();
          points.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y)));
          g.stroke();
          arrowHead(points[points.length - 2], points[points.length - 1], colours[AXIS_TOKENS[i]]);
        });
        g.globalAlpha = 1;
        const from = at([0, 0, t]);
        const to = at(accelArrow(accel).map((v, k) => (k === 2 ? v + t : v)) as Point3);
        g.strokeStyle = colours['--text'];
        g.lineWidth = 2.5;
        g.beginPath();
        g.moveTo(...from);
        g.lineTo(...to);
        g.stroke();
        arrowHead(from, to, colours['--text']);
      };

      /** A filled head at the end of a line from `a` to `b`. */
      const arrowHead = (a: [number, number], b: [number, number], colour: string) => {
        const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
        const size = 9;
        g.fillStyle = colour;
        g.beginPath();
        g.moveTo(...b);
        g.lineTo(b[0] - size * Math.cos(angle - 0.45), b[1] - size * Math.sin(angle - 0.45));
        g.lineTo(b[0] - size * Math.cos(angle + 0.45), b[1] - size * Math.sin(angle + 0.45));
        g.closePath();
        g.fill();
      };

      if (!faceUp(turn)) {
        polygon(bottom, colours['--surface']);
        sensors();
        return;
      }
      polygon(top, colours['--surface-raised']);

      const face = faceOf(labels);
      const z = t + 0.004;
      const fill = (lit: boolean) => (lit ? colours['--accent'] : colours['--bg']);
      const onFace = (px: number, py: number) => at([...onPad(px, py), z]);
      const circle = (px: number, py: number, r: number, lit: boolean) => {
        const [x, y] = onPad(px, py);
        const points = Array.from({ length: 20 }, (_, k) => {
          const a = (k / 20) * Math.PI * 2;
          return at([x + Math.cos(a) * r, y + Math.sin(a) * r, z]);
        });
        polygon(points, fill(lit));
      };
      if (face.touchpad) {
        const [x0, y0, tw, th] = face.touchpad;
        const corners: [number, number][] = [
          [x0, y0],
          [x0 + tw, y0],
          [x0 + tw - 12, y0 + th],
          [x0 + 12, y0 + th]
        ];
        polygon(
          corners.map(([x, y]) => onFace(x, y)),
          fill(held('touchpad'))
        );
      }
      for (const [x, y, control] of face.sticks) circle(x, y, 0.1, held(control));
      const [dx, dy] = face.dpad;
      const a = 30;
      const b = 9;
      const cross: [number, number][] = [
        [-b, -a],
        [b, -a],
        [b, -b],
        [a, -b],
        [a, b],
        [b, b],
        [b, a],
        [-b, a],
        [-b, b],
        [-a, b],
        [-a, -b],
        [-b, -b]
      ];
      const dpadHeld = ['dpad_up', 'dpad_down', 'dpad_left', 'dpad_right'].some(held);
      polygon(
        cross.map(([u, v]) => onFace(dx + u, dy + v)),
        fill(dpadHeld)
      );
      const [fx, fy] = face.buttons;
      const buttons: [string, number, number][] = [
        ['north', 0, -40],
        ['west', -40, 0],
        ['east', 40, 0],
        ['south', 0, 40]
      ];
      for (const [control, u, v] of buttons) circle(fx + u, fy + v, 0.055, held(control));
      sensors();
    });
    return () => {
      cancelAnimationFrame(frame);
      stop();
      box.stop();
    };
  });
</script>

<canvas class="pad3d" bind:this={canvas} aria-hidden="true" data-pad3d></canvas>

<style>
  @layer components {
    /* Left to right in every language, as the drawing is. It fills the box it is put in, which
       sets its size, so the canvas, resized to draw sharply, never resizes what holds it. */
    .pad3d {
      position: absolute;
      inset: 0;
      display: block;
      inline-size: 100%;
      block-size: 100%;
    }
  }
</style>
