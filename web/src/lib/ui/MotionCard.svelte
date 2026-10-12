<!--
  The Motion card, among the cards beside the drawing and under it (docs/plan.md, The cards), where
  the source reads the motion sensors, through WebHID and the app's engine: the 3D pad, large,
  turned as the controller is, with the accelerometer's arrow and the gyroscope's turning arrows
  (Pad3D.svelte), and the two sensors' traces over the last five seconds, one over the other
  (MotionTraces.svelte), on its right where the card is wide enough for both, or under it. Recentre
  turns the pad's yaw back to zero, and the "?" beside its title says what the arrows and traces
  show, with Read more to Help's Motion article, so the card carries no notes. The tilt and the sensors' values are in the
  Raw tab (MotionReadout.svelte); the pitch, roll and yaw stay here for screen readers alone, since
  the pad and the traces are canvases that say nothing to them, written at most ten times a second
  outside Svelte, as the sensors can report a thousand. Tinted with the accent, since it shows what
  most testers cannot.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import type { Controller } from '$lib/input/controllers.svelte';
  import { EXPLAINED } from '$lib/help/explain';
  import { NumberPace } from '$lib/model/axes';
  import type { LabelSet } from '$lib/model/controls';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';
  import Explain from './Explain.svelte';
  import MotionTraces from './MotionTraces.svelte';
  import Pad3D from './Pad3D.svelte';

  let { controller, labels }: { controller: Controller; labels: LabelSet } = $props();

  const id = $props.id();

  const degrees = new Intl.NumberFormat(getLocale(), {
    maximumFractionDigits: 1,
    minimumFractionDigits: 1,
    signDisplay: 'negative'
  });

  /** Where the frame loop writes the pad's pitch, roll and yaw, once a motion row has come. */
  const cells: Partial<Record<'pitch' | 'roll' | 'yaw', HTMLElement>> = {};

  onMount(() => {
    const pace = new NumberPace();
    let frame = requestAnimationFrame(function loop(time) {
      frame = requestAnimationFrame(loop);
      if (!pace.due(time) || !controller.motion) return;
      const angles = controller.orientation.angles();
      for (const angle of ['pitch', 'roll', 'yaw'] as const) {
        const text = m.degrees({ value: degrees.format(angles[angle]) });
        const cell = cells[angle];
        if (cell && cell.textContent !== text) cell.textContent = text;
      }
    });
    return () => cancelAnimationFrame(frame);
  });
</script>

<section class="motion-card cut featured" aria-labelledby="{id}-title" data-tile="motion">
  <div class="head">
    <h3 id="{id}-title">{m.tile_motion()}</h3>
    <Explain explanation={EXPLAINED.motion} />
    <span class="actions">
      <button type="button" class="link" onclick={() => controller.orientation.recentre()}
        >{m.motion_recentre()}</button
      >
    </span>
  </div>
  <div class="body">
    <div class="pad">
      <Pad3D {controller} {labels} />
    </div>
    <div class="plots">
      <MotionTraces {controller} />
    </div>
    <!-- What the pad shows, for screen readers alone, which it says nothing to. -->
    <dl class="angles visually-hidden">
      <dt>{m.motion_pitch()}</dt>
      <dd><span class="live-figure" bind:this={cells.pitch}>—</span></dd>
      <dt>{m.motion_roll()}</dt>
      <dd><span class="live-figure" bind:this={cells.roll}>—</span></dd>
      <dt>{m.motion_yaw()}</dt>
      <dd><span class="live-figure" bind:this={cells.yaw}>—</span></dd>
    </dl>
  </div>
</section>

<style>
  @layer components {
    /* Each angle in a box of its own, laid out alone as it changes. */
    .angles {
      --figure-width: 8ch;
    }

    /* Cut corners, drawn behind the card (see components.css). */
    .motion-card {
      container-type: inline-size;
      --c: 12px;
      --cut-notch: var(--accent);
      position: relative;
      display: grid;
      align-content: start;
      gap: 6px;
      min-inline-size: 0;
      padding-block: 8px 10px;
      padding-inline: 12px;
    }

    /* What WebHID and the app add, which most testers cannot show: in the violet that marks
       them, its corner notched in it. */
    .featured {
      --cut-fill: color-mix(in oklab, var(--surface), var(--extra-soft) 70%);
      --cut-line: color-mix(in oklab, var(--extra), var(--border-subtle) 55%);
      --cut-notch: var(--extra);
    }

    .head {
      display: flex;
      align-items: center;
      gap: 2px;
      min-block-size: 24px;
    }

    h3 {
      margin: 0;
      font-size: 11px;
      font-weight: 650;
      font-family: var(--font-mono);
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: var(--text-muted);
    }

    .actions {
      display: flex;
      align-items: center;
      gap: 10px;
      margin-inline-start: auto;
    }

    .link {
      --cut-control: 0px;
      min-block-size: 24px;
      padding: 0;
      border: 0;
      background: none;
      color: var(--accent-text);
      font-size: 12px;
      font-weight: 600;
      text-decoration: underline;
      text-underline-offset: 2px;
    }

    .link:hover {
      background: none;
      text-decoration-thickness: 2px;
    }

    /* The pad, large, and the two traces, one over the other: on its right where the card is wide
       enough for both, or under it. Over the traces, the pad's box is wider than tall, as a pad
       lying flat is; beside them, it is in the proportion the pad is drawn to fit with its arrows
       (Pad3D.svelte), 2.5 by 1.6, as tall as the traces at 17rem across, and never wider, so the
       pad is as large as their height allows and the traces take the rest of the card's width.
       The pad fills its box, whatever its shape. */
    .body {
      display: grid;
      gap: 10px 16px;
      align-items: center;
      min-inline-size: 0;
    }

    .pad {
      position: relative;
      inline-size: 100%;
      aspect-ratio: 5 / 2;
      max-block-size: 16rem;
    }

    .plots {
      min-inline-size: 0;
    }

    @container (width >= 30rem) {
      .body {
        grid-template-columns: minmax(0, 17rem) minmax(10.5rem, 1fr);
      }

      .pad {
        max-block-size: none;
        aspect-ratio: 25 / 16;
      }
    }
  }
</style>
