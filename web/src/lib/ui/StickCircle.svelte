<!--
  A stick circle (docs/plan.md, The stage, and The cards): one stick's both axes at once,
  beside the Sticks card's figures, which say what it draws. The gate is traced in 32 sectors,
  centred on the axes, as the stick is rotated along its edge, each filled as far as the stick
  reached in it and coloured by how far that is from full travel, either way, as other testers
  colour a gate: blue on the circle, through green and yellow to red at 40% off; the dashed
  ring marks a quarter of the travel, inside which a let-go stick's rest is measured; the disc at
  the centre is where it reads as at rest, its drift, how far from centre it reads once let go,
  and three times its typical wander there, never past the ring; and the diamond is the stick now.
  It takes the size its place gives it, never one its figures would, so a moving stick never
  resizes what is beside it. It is a canvas, drawn outside Svelte's reactivity by a frame loop
  that draws only a frame in which what it shows has changed, so a stick lying still costs no
  drawing, and hidden from screen readers, who get the Sticks card's figures. Like the drawing, it
  keeps a stick's left on the left in every language. What only changes as the stick reaches
  further, the gate's sectors, the rings and the cross, is drawn into a canvas of its own then,
  and copied under the rest and the stick now each time the circle is drawn.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { normalizeAxis } from '$lib/input/contract';
  import type { Controller } from '$lib/input/controllers.svelte';
  import { STILL_WITHIN } from '$lib/model/rest';
  import { SECTORS, type StickTrace } from '$lib/model/stats';
  import { canvasBox } from './canvas-box';
  import { onColoursChange, resolveColours } from './colours';

  let { controller, side }: { controller: Controller; side: 'left' | 'right' } = $props();

  let canvas: HTMLCanvasElement;

  const TOKENS = ['--accent', '--border', '--border-subtle'] as const;

  /** The traced reach is drawn out to 1.2 of full travel, so a square gate's corners show. */
  const OUTER = 1.2;

  /** A sector's hue by how far its reach is from full travel, either way: blue on the circle,
   * through green and yellow, to red at `RED_AT` off. */
  const RED_AT = 0.4;
  const hueOf = (reach: number) => 220 * (1 - Math.min(1, Math.abs(reach - 1) / RED_AT));

  /** Makes a canvas `pixels` square. Both sides are checked: a new canvas is 300 by 150, so one
   * that needs 300 pixels, as a 200-pixel circle does at 150% scaling, would keep half its height
   * and draw the circle stretched and cut at its centre. */
  function square(target: HTMLCanvasElement, pixels: number): void {
    if (target.width !== pixels) target.width = pixels;
    if (target.height !== pixels) target.height = pixels;
  }

  /** Draws what changes only as the stick reaches further: the cross, the sectors as far as it
   * reached in each, full travel, and the ring a let-go stick's rest is measured within. */
  function drawGate(
    g: CanvasRenderingContext2D,
    reach: Float64Array,
    colours: Record<(typeof TOKENS)[number], string>,
    size: number
  ): void {
    g.clearRect(0, 0, size, size);
    const c = size / 2;
    const full = (size / 2 - 3) / OUTER;

    g.lineWidth = 1;
    g.strokeStyle = colours['--border-subtle'];
    g.beginPath();
    g.moveTo(c - full * 1.15, c);
    g.lineTo(c + full * 1.15, c);
    g.moveTo(c, c - full * 1.15);
    g.lineTo(c, c + full * 1.15);
    g.stroke();

    // How far the stick reached, sector by sector, each centred on its angle.
    g.lineWidth = 1.5;
    for (let k = 0; k < SECTORS; k++) {
      if (!reach[k]) continue;
      const from = ((k - 0.5) / SECTORS) * 2 * Math.PI;
      const to = ((k + 0.5) / SECTORS) * 2 * Math.PI;
      const r = Math.min(reach[k], OUTER) * full;
      const hue = Math.round(hueOf(reach[k]));
      g.fillStyle = `hsl(${hue} 85% 60% / 0.5)`;
      g.strokeStyle = `hsl(${hue} 85% 55%)`;
      g.beginPath();
      g.moveTo(c, c);
      g.arc(c, c, r, from, to);
      g.closePath();
      g.fill();
      g.beginPath();
      g.arc(c, c, r, from, to);
      g.stroke();
    }

    // Full travel, and where the stick counts as at rest.
    g.strokeStyle = colours['--border'];
    g.lineWidth = 1;
    g.beginPath();
    g.arc(c, c, full, 0, 2 * Math.PI);
    g.stroke();
    g.setLineDash([3, 3]);
    g.beginPath();
    g.arc(c, c, full * STILL_WITHIN, 0, 2 * Math.PI);
    g.stroke();
    g.setLineDash([]);
  }

  onMount(() => {
    let colours = resolveColours(canvas, TOKENS);
    const stop = onColoursChange(() => (colours = resolveColours(canvas, TOKENS)));
    const box = canvasBox(canvas);
    /** The gate, and what it was drawn for. */
    const gate = document.createElement('canvas');
    let gateTrace: StickTrace | undefined;
    let gateVersion = -1;
    let gateColours = colours;
    /** Its size and the screen's pixel density, apart: a zoom can change both and keep the
     * canvas's pixels, while its lines and margins follow each. */
    let gateSize = 0;
    let gateDpr = 0;
    /** What the canvas shows: its size in pixels, and the stick's place and its rest's radius, in
     * quarters of a pixel, finer than a move shows. A frame that would draw the same draws
     * nothing, so a stick lying still costs no drawing at all (docs/plan.md, Performance). */
    let shownPixels = 0;
    let shownX = NaN;
    let shownY = NaN;
    let shownRest = NaN;
    // A canvas whose pixels the browser lost, as a reset of the graphics card can make it, comes
    // back empty, so the gate and the circle are drawn again.
    const restored = () => {
      shownPixels = 0;
      gateSize = 0;
    };
    canvas.addEventListener('contextrestored', restored);

    let frame = requestAnimationFrame(function draw() {
      frame = requestAnimationFrame(draw);
      const { info, axes } = controller;
      const x = info.axes.findIndex((axis) => axis.id === `${side}x`);
      const y = info.axes.findIndex((axis) => axis.id === `${side}y`);
      if (x < 0 || y < 0) return;
      const trace = side === 'left' ? controller.stats.left : controller.stats.right;

      const size = box.width;
      if (size === 0) return;
      const dpr = devicePixelRatio || 1;
      const pixels = Math.round(size * dpr);
      const c = size / 2;
      const full = (size / 2 - 3) / OUTER;
      // Where it reads as at rest once let go, and the stick now.
      const rest = trace.rest(performance.now() * 1000);
      const radius = rest && rest.radius > 0 ? rest.radius * full : 0;
      const px = c + Math.max(-OUTER, Math.min(OUTER, normalizeAxis(info.axes[x], axes[x]))) * full;
      const py = c + Math.max(-OUTER, Math.min(OUTER, normalizeAxis(info.axes[y], axes[y]))) * full;
      const atX = Math.round(px * dpr * 4);
      const atY = Math.round(py * dpr * 4);
      const atRest = Math.round(radius * dpr * 4);
      const gateStale =
        gateSize !== size ||
        gateDpr !== dpr ||
        gateTrace !== trace ||
        gateVersion !== trace.reachVersion ||
        gateColours !== colours;
      if (
        !gateStale &&
        pixels === shownPixels &&
        atX === shownX &&
        atY === shownY &&
        atRest === shownRest
      ) {
        return;
      }

      square(canvas, pixels);
      const g = canvas.getContext('2d');
      if (!g) return;
      if (gateStale) {
        square(gate, pixels);
        const gg = gate.getContext('2d');
        if (!gg) return;
        gg.setTransform(dpr, 0, 0, dpr, 0, 0);
        drawGate(gg, trace.reach, colours, size);
        gateTrace = trace;
        gateVersion = trace.reachVersion;
        gateColours = colours;
        gateSize = size;
        gateDpr = dpr;
      }
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, pixels, pixels);
      g.drawImage(gate, 0, 0);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (radius > 0) {
        g.fillStyle = colours['--border'];
        g.beginPath();
        g.arc(c, c, radius, 0, 2 * Math.PI);
        g.fill();
      }
      const d = 4.5;
      g.fillStyle = colours['--accent'];
      g.beginPath();
      g.moveTo(px, py - d);
      g.lineTo(px + d, py);
      g.lineTo(px, py + d);
      g.lineTo(px - d, py);
      g.closePath();
      g.fill();
      shownPixels = pixels;
      shownX = atX;
      shownY = atY;
      shownRest = atRest;
    });
    return () => {
      cancelAnimationFrame(frame);
      canvas.removeEventListener('contextrestored', restored);
      stop();
      box.stop();
    };
  });
</script>

<canvas class="stick-circle" bind:this={canvas} aria-hidden="true" data-stick-circle={side}
></canvas>

<style>
  @layer components {
    /* As wide as its place says, and square. */
    .stick-circle {
      display: block;
      inline-size: 100%;
      aspect-ratio: 1;
    }
  }
</style>
