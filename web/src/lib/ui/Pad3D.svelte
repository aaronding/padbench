<!--
  The 3D pad (docs/plan.md, Tiles and Details panel): the controller's shape given thickness,
  turned as the controller is, by the pitch and roll gravity gives and the yaw the gyroscope adds
  up, and seen from where the player sits. Its sticks, d-pad, face buttons and touchpad light as
  they are pressed, as the drawing's do. Small in the Motion tile, larger in the Motion tab. It is
  a canvas, redrawn each frame outside Svelte's reactivity, and hidden from screen readers, who
  get the angles beside it.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import type { Controller } from '$lib/input/controllers.svelte';
  import type { LabelSet } from '$lib/model/controls';
  import { motionUnits, tilt } from '$lib/model/motion';
  import { onColoursChange, resolveColours } from './colours';
  import { FACES, THICKNESS, faceUp, onPad, outlineOf, turner, type Point3 } from './pad3d';

  let {
    controller,
    labels,
    big = false
  }: { controller: Controller; labels: LabelSet; big?: boolean } = $props();

  let canvas: HTMLCanvasElement;

  const TOKENS = [
    '--surface-raised',
    '--surface',
    '--border',
    '--border-subtle',
    '--accent',
    '--bg'
  ] as const;

  onMount(() => {
    let colours = resolveColours(canvas, TOKENS);
    const stop = onColoursChange(() => (colours = resolveColours(canvas, TOKENS)));

    let frame = requestAnimationFrame(function draw() {
      frame = requestAnimationFrame(draw);
      const { info, motion, pressed } = controller;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (!info.motion || !motion || w === 0 || h === 0) return;
      const dpr = devicePixelRatio || 1;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      const g = canvas.getContext('2d')!;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);

      const { accel } = motionUnits(motion, info.motion.gyroRange, info.motion.accelRange);
      const { pitch, roll } = tilt(...accel);
      const turn = turner(pitch, roll, controller.stats.yaw);
      const held = (id: string) => {
        const index = info.buttons.findIndex((button) => button.id === id);
        return index >= 0 && pressed[index] === true;
      };

      // A little perspective, so the near edge reads as near.
      const scale = Math.min(w / 2.45, h / 1.3);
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
        g.lineWidth = big ? 1.2 : 0.9;
        g.lineJoin = 'miter';
        g.stroke();
      };

      const t = THICKNESS;
      const outline = outlineOf(labels);
      // The side walls that face the viewer, the far ones first.
      const walls: { quad: Point3[]; depth: number }[] = [];
      for (let k = 0; k < outline.length; k++) {
        const [x1, y1] = outline[k];
        const [x2, y2] = outline[(k + 1) % outline.length];
        if (turn([-(y2 - y1), x2 - x1, 0])[2] <= 0) continue;
        const quad: Point3[] = [
          [x1, y1, t],
          [x2, y2, t],
          [x2, y2, -t],
          [x1, y1, -t]
        ];
        walls.push({ quad, depth: quad.reduce((sum, p) => sum + turn(p)[2], 0) });
      }
      walls.sort((a, b) => a.depth - b.depth);
      for (const wall of walls) polygon(wall.quad.map(at), colours['--border-subtle']);
      if (!faceUp(turn)) {
        polygon(
          outline.map(([x, y]) => at([x, y, -t])),
          colours['--surface']
        );
        return;
      }
      polygon(
        outline.map(([x, y]) => at([x, y, t])),
        colours['--surface-raised']
      );

      const face = FACES[labels];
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
    });
    return () => {
      cancelAnimationFrame(frame);
      stop();
    };
  });
</script>

<canvas class="pad3d" class:big bind:this={canvas} aria-hidden="true" data-pad3d></canvas>

<style>
  @layer components {
    /* Left to right in every language, as the drawing is. */
    .pad3d {
      display: block;
      inline-size: 100px;
      block-size: 56px;
      flex: none;
    }

    .pad3d.big {
      inline-size: min(100%, 22rem);
      block-size: auto;
      aspect-ratio: 16 / 9;
    }
  }
</style>
