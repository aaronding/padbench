<!--
  A stick circle, beside the drawing (docs/plan.md, The stage): one stick's both axes at once. The
  gate is traced in 72 sectors as the stick is rotated along its edge, each filled as far as the
  stick reached in it; the dashed ring marks a quarter of the travel, inside which a let-go stick's
  rest is measured; the disc at the centre is where it reads as at rest, its drift, how far from
  centre it reads once let go, and three times its typical wander there, never past the ring; and
  the diamond is the stick now. Beneath: its drift, its values now, or "At rest" within the disc,
  and its reach along the edge once it has gone round; `beside` puts them to its right instead, for
  a row of circles under the drawing. Its size never follows the numbers, so a moving stick never
  resizes the drawing beside it. It is a canvas, redrawn each frame outside Svelte's reactivity,
  while its numbers change at most ten times a second, and hidden from screen readers, who get the
  Sticks tab. Like the drawing, it keeps a stick's left on the left in every language. What only
  changes as the stick reaches further, the gate's sectors, the rings and the cross, is drawn into
  a canvas of its own then, and copied each frame under the rest and the stick now.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { normalizeAxis } from '$lib/input/contract';
  import type { Controller } from '$lib/input/controllers.svelte';
  import { NumberPace } from '$lib/model/axes';
  import { STILL_WITHIN } from '$lib/model/rest';
  import { SECTORS, type StickTrace } from '$lib/model/stats';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';
  import { onColoursChange, resolveColours } from './colours';

  let {
    controller,
    side,
    beside = false
  }: { controller: Controller; side: 'left' | 'right'; beside?: boolean } = $props();

  let canvas: HTMLCanvasElement;
  let drift: HTMLElement;
  let edge: HTMLElement;
  let live: HTMLElement;

  const TOKENS = ['--accent', '--accent-soft', '--border', '--border-subtle'] as const;

  /** The traced reach is drawn out to 1.2 of full travel, so a square gate's corners show. */
  const OUTER = 1.2;
  /** Reach traced in this share of the sectors counts as round the whole edge. */
  const ROUND = 0.9;

  const percent = new Intl.NumberFormat(getLocale(), {
    style: 'percent',
    maximumFractionDigits: 1,
    signDisplay: 'negative'
  });
  const whole = new Intl.NumberFormat(getLocale(), { style: 'percent', maximumFractionDigits: 0 });

  function write(element: HTMLElement, text: string): void {
    if (element.textContent !== text) element.textContent = text;
  }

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

    // How far the stick reached, sector by sector.
    g.fillStyle = colours['--accent-soft'];
    g.strokeStyle = colours['--accent'];
    g.lineWidth = 1.5;
    for (let k = 0; k < SECTORS; k++) {
      if (!reach[k]) continue;
      const from = (k / SECTORS) * 2 * Math.PI;
      const to = ((k + 1) / SECTORS) * 2 * Math.PI;
      const r = Math.min(reach[k], OUTER) * full;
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
    const pace = new NumberPace();
    /** The gate, and what it was drawn for. */
    const gate = document.createElement('canvas');
    let gateTrace: StickTrace | undefined;
    let gateVersion = -1;
    let gateColours = colours;
    /** Its size and the screen's pixel density, apart: a zoom can change both and keep the
     * canvas's pixels, while its lines and margins follow each. */
    let gateSize = 0;
    let gateDpr = 0;

    let frame = requestAnimationFrame(function draw(time) {
      frame = requestAnimationFrame(draw);
      const { info, axes } = controller;
      const x = info.axes.findIndex((axis) => axis.id === `${side}x`);
      const y = info.axes.findIndex((axis) => axis.id === `${side}y`);
      if (x < 0 || y < 0) return;
      const at = [normalizeAxis(info.axes[x], axes[x]), normalizeAxis(info.axes[y], axes[y])];
      const trace = side === 'left' ? controller.stats.left : controller.stats.right;

      const size = canvas.clientWidth;
      if (size === 0) return;
      const dpr = devicePixelRatio || 1;
      const pixels = Math.round(size * dpr);
      square(canvas, pixels);
      const g = canvas.getContext('2d');
      if (!g) return;
      if (
        gateSize !== size ||
        gateDpr !== dpr ||
        gateTrace !== trace ||
        gateVersion !== trace.reachVersion ||
        gateColours !== colours
      ) {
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
      const c = size / 2;
      const full = (size / 2 - 3) / OUTER;

      // Where it reads as at rest once let go.
      const now = performance.now() * 1000;
      const rest = trace.rest(now);
      if (rest && rest.radius > 0) {
        g.fillStyle = colours['--border'];
        g.beginPath();
        g.arc(c, c, rest.radius * full, 0, 2 * Math.PI);
        g.fill();
      }

      // The stick now.
      const px = c + Math.max(-OUTER, Math.min(OUTER, at[0])) * full;
      const py = c + Math.max(-OUTER, Math.min(OUTER, at[1])) * full;
      const d = 4.5;
      g.fillStyle = colours['--accent'];
      g.beginPath();
      g.moveTo(px, py - d);
      g.lineTo(px + d, py);
      g.lineTo(px, py + d);
      g.lineTo(px - d, py);
      g.closePath();
      g.fill();

      // The numbers change at most ten times a second, so they read rather than flicker.
      if (!pace.due(time)) return;
      write(drift, rest ? percent.format(rest.drift) : '—');
      const reach = trace.edge();
      write(
        edge,
        reach && trace.covered() >= ROUND
          ? m.stick_edge_value({ low: whole.format(reach.low), high: whole.format(reach.high) })
          : m.stick_edge_rotate()
      );
      // Up reads as positive, as in the Sticks tab.
      write(
        live,
        rest && Math.hypot(at[0], at[1]) <= rest.radius
          ? m.stick_at_rest()
          : m.stick_live_value({ x: percent.format(at[0]), y: percent.format(-at[1]) })
      );
    });
    return () => {
      cancelAnimationFrame(frame);
      stop();
    };
  });
</script>

<figure class="stick-circle" class:beside data-stick-circle={side}>
  <figcaption>{side === 'left' ? m.stick_left() : m.stick_right()}</figcaption>
  <canvas bind:this={canvas} aria-hidden="true"></canvas>
  <dl>
    <dt>{m.stick_drift()}</dt>
    <dd class="num" data-drift bind:this={drift}>—</dd>
    <dt>{m.stick_live()}</dt>
    <dd class="num" data-live bind:this={live}>—</dd>
    <dt>{m.stick_edge()}</dt>
    <dd data-edge bind:this={edge}>—</dd>
  </dl>
</figure>

<style>
  @layer components {
    /* A fixed width, whatever the readouts say: the stage sizes the drawing from what is left. */
    .stick-circle {
      --circle: clamp(6.5rem, min(15cqi, 34cqb), 12.5rem);
      display: grid;
      justify-items: center;
      gap: 6px;
      inline-size: max(9rem, var(--circle));
      margin: 0;
    }

    figcaption {
      font-size: 12px;
      font-weight: 700;
    }

    /* The readouts to the circle's right, at a fixed width unless the row is too narrow for it,
       with the name over the circle. */
    .beside {
      grid-template-columns: var(--circle) minmax(0, 10.5rem);
      grid-template-areas:
        'caption .'
        'circle readout';
      align-items: center;
      column-gap: 12px;
      inline-size: auto;
      max-inline-size: 100%;
    }

    .beside figcaption {
      grid-area: caption;
    }

    .beside canvas {
      grid-area: circle;
    }

    .beside dl {
      grid-area: readout;
    }

    /* Two lines exactly, however narrow the row, so the row's height never changes when the reach
       replaces the hint. */
    .beside dd[data-edge] {
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      line-clamp: 2;
      block-size: 2lh;
      overflow: hidden;
    }

    canvas {
      display: block;
      inline-size: var(--circle);
      aspect-ratio: 1;
    }

    dl {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      gap: 1px 10px;
      inline-size: 100%;
      margin: 0;
      font-size: 12px;
    }

    dt {
      color: var(--text-muted);
    }

    dd {
      margin: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    /* The hint to rotate the stick may take two lines, which stay kept once the reach replaces
       it, so the circle does not move up when it does. */
    dd[data-edge] {
      min-block-size: 2lh;
      white-space: normal;
    }
  }
</style>
