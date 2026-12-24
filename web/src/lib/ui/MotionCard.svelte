<!--
  The Motion card, among the cards beside the drawing and under it (docs/plan.md, The cards), where
  the source reads the motion sensors, through WebHID and the app's engine: the 3D pad, turned as
  the controller is, with the accelerometer's arrow and the gyroscope's turning arrows
  (Pad3D.svelte), and the two sensors' traces over the last five seconds, one over the other
  (MotionTraces.svelte), on its right, or under it on a phone. Recentre turns the pad's yaw back to
  zero, and the "?" beside its title says what the arrows and traces show, with Read more to Help's
  Motion article, so the card carries no notes. The tilt and the sensors' values are in the Raw tab
  (MotionReadout.svelte); the pitch, roll and yaw stay here for screen readers alone, since the pad
  and the traces are canvases that say nothing to them, written at most ten times a second outside
  Svelte, as the sensors can report a thousand. Tinted with the accent, since it shows what most
  testers cannot.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import type { Controller } from '$lib/input/controllers.svelte';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { getWebHid } from '$lib/input/webhid';
  import { EXPLAINED } from '$lib/help/explain';
  import { NumberPace } from '$lib/model/axes';
  import type { LabelSet } from '$lib/model/controls';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';
  import Explain from './Explain.svelte';
  import MotionTraces from './MotionTraces.svelte';
  import Pad3D from './Pad3D.svelte';
  import { chooseWebHid, webHidOffered } from './pad-source';
  import { getScreen } from './screen/screen-state.svelte';

  let { controller, labels }: { controller: Controller; labels: LabelSet } = $props();

  const controllers = getControllers();
  const screen = getScreen();
  const webhid = getWebHid();
  const id = $props.id();
  const available = $derived(controller.info.motion !== undefined);
  const offered = $derived(!available && webHidOffered(controller.info, controllers, screen));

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
    {#if available}
      <span class="actions">
        <button type="button" class="link" onclick={() => controller.orientation.recentre()}
          >{m.motion_recentre()}</button
        >
      </span>
    {/if}
  </div>
  {#if available}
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
  {:else}
    <div class="unavailable" data-motion-unavailable>
      <div class="line">
        <span class="big">—</span>
        <span class="aside">{m.device_rate_none()}</span>
      </div>
      {#if offered}
        <button
          type="button"
          class="use-webhid"
          onclick={() => chooseWebHid({ webhid, screen, controllers }, controller.info)}
        >
          {m.tile_use_webhid()}
        </button>
      {/if}
    </div>
  {/if}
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
      grid-template-rows: auto 1fr;
      align-content: start;
      gap: 6px;
      min-inline-size: 0;
      padding-block: 8px 10px;
      padding-inline: 12px;
    }

    .unavailable {
      display: grid;
      align-self: start;
      justify-items: start;
      gap: 8px;
    }

    .unavailable .line {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 2px 12px;
    }

    .unavailable .big {
      font-size: 18px;
      font-weight: 700;
      line-height: 1.2;
      color: var(--accent-text);
    }

    .unavailable .aside {
      font-size: 12px;
      color: var(--text-muted);
    }

    .use-webhid {
      min-block-size: 30px;
      padding-inline: 10px;
      border-color: var(--extra-line);
      background: var(--extra-soft);
      color: var(--extra-text);
      font-size: 12.5px;
      font-weight: 600;
    }

    .use-webhid:hover {
      background: color-mix(in oklab, var(--extra-soft), var(--extra) 18%);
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

    /* The pad and the two traces, one over the other, on its right, at any width off a phone: the
       pad small, in the proportion it is drawn to fit with its arrows (Pad3D.svelte), 2.3 by
       1.3, about a third of the card's width, and the traces the rest, so in one row the card is
       as wide as the others and, two to a row, no taller than Polling rate beside it. On a phone,
       where the card is across the stage, the pad is large over the traces, its box wider than
       tall, as a pad lying flat is. The pad fills its box, whatever its shape. */
    .body {
      display: grid;
      grid-template-columns: minmax(0, 36%) minmax(0, 1fr);
      gap: 10px 12px;
      align-items: center;
      align-self: center;
      min-inline-size: 0;
    }

    .pad {
      position: relative;
      inline-size: 100%;
      aspect-ratio: 23 / 13;
    }

    .plots {
      min-inline-size: 0;
    }

    /* Only stack the 3D pad above the traces when the card is too narrow for side-by-side. */
    @container (max-width: 15.5rem) {
      .body {
        grid-template-columns: minmax(0, 1fr);
        align-self: start;
        gap: 6px;
      }

      .pad {
        max-block-size: 5rem;
      }
    }

    :global(:where(:root[data-phone])) .body {
      grid-template-columns: minmax(0, 1fr);
    }

    :global(:where(:root[data-phone])) .pad {
      aspect-ratio: 5 / 2;
      max-block-size: 16rem;
    }
  }
</style>
