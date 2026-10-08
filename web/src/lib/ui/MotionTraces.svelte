<!--
  The motion sensors over the last five seconds, in the Motion card (docs/plan.md, The cards): the
  gyroscope's three axes in degrees a second, and the accelerometer's in g, each axis in its own
  line and in the same colour as its turning arrow on the 3D pad, with no legend. Each plot's range
  grows and shrinks in steps with what it shows, and says what it is. Canvases, redrawn each frame
  outside Svelte's reactivity, and hidden from screen readers, who get the values in the Raw tab.
  Each pixel's column of a line draws the lowest and highest the readings in it reached, which is
  what every reading drawn would show, so a pad reporting a thousand times a second costs no more;
  the columns are fixed in time and kept from frame to frame (TraceColumns), so each frame takes in
  only the readings that came since the last.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import type { Controller } from '$lib/input/controllers.svelte';
  import { HISTORY_US, TraceColumns } from '$lib/model/motion-history';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';
  import { canvasBox, type CanvasBox } from './canvas-box';
  import { onColoursChange, resolveColours } from './colours';

  let { controller }: { controller: Controller } = $props();

  let gyroCanvas: HTMLCanvasElement;
  let accelCanvas: HTMLCanvasElement;

  /** Each plot's range, either way from zero, in steps. */
  const GYRO_STEPS = [90, 250, 500, 1000, 2000];
  const ACCEL_STEPS = [2, 4, 8, 16];
  let gyroRange = $state(GYRO_STEPS[0]);
  let accelRange = $state(ACCEL_STEPS[0]);

  const whole = new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 0 });

  const TOKENS = ['--accent', '--good', '--warn', '--border', '--border-subtle'] as const;
  const AXES = ['--accent', '--good', '--warn'] as const;

  onMount(() => {
    let colours = resolveColours(gyroCanvas, TOKENS);
    const stop = onColoursChange(() => (colours = resolveColours(gyroCanvas, TOKENS)));

    const gyroBox = canvasBox(gyroCanvas);
    const accelBox = canvasBox(accelCanvas);

    /** Sizes a canvas to its box, at the screen's pixel density, and gives its context. */
    function prepare(canvas: HTMLCanvasElement, box: CanvasBox) {
      const { width: w, height: h } = box;
      const dpr = devicePixelRatio || 1;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      const g = canvas.getContext('2d')!;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      return { g, w, h };
    }

    /** The smallest step that holds `peak` with a little room. */
    const stepFor = (steps: number[], peak: number) =>
      steps.find((step) => peak * 1.1 <= step) ?? steps[steps.length - 1];

    /** The readings by pixel column, lowest and highest, kept from frame to frame while the plots
     * keep their width. */
    let trace: TraceColumns | undefined;

    let frame = requestAnimationFrame(function draw() {
      frame = requestAnimationFrame(draw);
      const history = controller.motionHistory;
      const latest = history.latest;
      const plots = [
        { ...prepare(gyroCanvas, gyroBox), offset: 0, range: gyroRange },
        { ...prepare(accelCanvas, accelBox), offset: 3, range: accelRange }
      ];
      for (const { g, w, h } of plots) {
        g.strokeStyle = colours['--border-subtle'];
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(0, h / 2);
        g.lineTo(w, h / 2);
        g.stroke();
      }
      if (latest === undefined) return;
      const columns = Math.max(1, Math.round(plots[0].w));
      if (trace?.count !== columns) trace = new TraceColumns(columns, HISTORY_US);
      history.update(trace);
      const { low, high, newest } = trace;
      if (newest === undefined) return;
      /** The oldest column's slot, from which they run on, round to the start. */
      const oldest = trace.slotOf(newest - columns + 1);

      let gyroPeak = 0;
      let accelPeak = 0;
      for (let k = 0; k < columns * 6; k++) {
        // An empty column is NaN, which is never past a peak.
        const peak = Math.max(Math.abs(low[k]), Math.abs(high[k]));
        if (k % 6 < 3) {
          if (peak > gyroPeak) gyroPeak = peak;
        } else if (peak > accelPeak) accelPeak = peak;
      }
      const nextGyro = stepFor(GYRO_STEPS, gyroPeak);
      const nextAccel = stepFor(ACCEL_STEPS, accelPeak);
      if (nextGyro !== gyroRange) gyroRange = nextGyro;
      if (nextAccel !== accelRange) accelRange = nextAccel;

      for (const { g, w, h, offset, range } of plots) {
        const y = (v: number) =>
          h / 2 - (Math.max(-range, Math.min(range, v)) / range) * (h / 2 - 2);
        for (let axis = 0; axis < 3; axis++) {
          g.strokeStyle = colours[AXES[axis]];
          g.lineWidth = 1.5;
          g.beginPath();
          let first = true;
          for (let column = 0; column < columns; column++) {
            const slot = oldest + column < columns ? oldest + column : oldest + column - columns;
            const k = slot * 6 + offset + axis;
            const lowest = low[k];
            if (Number.isNaN(lowest)) continue;
            const x = ((column + 0.5) / columns) * w;
            if (first) g.moveTo(x, y(lowest));
            else g.lineTo(x, y(lowest));
            if (high[k] !== lowest) g.lineTo(x, y(high[k]));
            first = false;
          }
          g.stroke();
        }
      }
    });
    return () => {
      cancelAnimationFrame(frame);
      stop();
      gyroBox.stop();
      accelBox.stop();
    };
  });
</script>

<div class="traces" data-motion-traces>
  <p class="label">
    <span>{m.motion_gyro()}</span>
    <span class="num" data-gyro-range>±{whole.format(gyroRange)}</span>
  </p>
  <canvas bind:this={gyroCanvas} aria-hidden="true"></canvas>
  <p class="label">
    <span>{m.motion_accel()}</span>
    <span class="num" data-accel-range>±{whole.format(accelRange)}</span>
  </p>
  <canvas bind:this={accelCanvas} aria-hidden="true"></canvas>
</div>

<style>
  @layer components {
    .traces {
      display: grid;
      gap: 4px;
    }

    .label {
      display: flex;
      justify-content: space-between;
      margin: 0;
      font-size: 11px;
      color: var(--text-muted);
    }

    /* Time runs left to right in every language, as a plot's axis does. */
    canvas {
      display: block;
      inline-size: 100%;
      block-size: 64px;
      border: 1px solid var(--border-subtle);
      background: var(--surface);
      direction: ltr;
    }
  }
</style>
