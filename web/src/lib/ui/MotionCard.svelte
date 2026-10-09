<!--
  The Motion card, among the cards beside the drawing and under it (docs/plan.md, The cards), where
  the source reads the motion sensors, through WebHID and the app's engine: the 3D pad, large,
  turned as the controller is, with the accelerometer's arrow and the gyroscope's turning arrows
  (Pad3D.svelte), and the two sensors' traces over the last five seconds, one over the other
  (MotionTraces.svelte), on its right where the card is wide enough for both, or under it. Recentre
  turns the pad's yaw back to zero, and a link opens Help's Motion article, which says what the
  arrows and traces show, so the card carries no notes. The tilt and the sensors' values are in the
  Raw tab (MotionReadout.svelte); the pitch, roll and yaw stay here for screen readers alone, since
  the pad and the traces are canvases that say nothing to them, written at most ten times a second
  outside Svelte, as the sensors can report a thousand. Tinted with the accent, since it shows what
  most testers cannot. Before the source reads the sensors, as for a Bluetooth Sony pad in its
  reduced report, whose motion comes only with its full one, the card says so, with the switch the
  Controller tab offers, which warns first (SwitchDialog.svelte); or where a known issue says motion
  can't be tested here (known-issues.ts), the issue, with a link to it in Help, in the switch's
  place. The pad and the traces show once the source reads the sensors.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { resolve } from '$app/paths';
  import type { Pathname } from '$app/types';
  import type { Controller } from '$lib/input/controllers.svelte';
  import { MOTION_HELP } from '$lib/help/entries';
  import { NumberPace } from '$lib/model/axes';
  import type { LabelSet } from '$lib/model/controls';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale, localizeHref } from '$lib/paraglide/runtime';
  import { openDialog } from './dialogs/dialogs';
  import Icon from './Icon.svelte';
  import IssueNote from './IssueNote.svelte';
  import { issuesOf } from './known-issues';
  import MotionTraces from './MotionTraces.svelte';
  import Pad3D from './Pad3D.svelte';
  import { getPadWrites } from './pad-writes.svelte';
  import { getScreen } from './screen/screen-state.svelte';
  import { intoHelp } from './screen/window';

  let { controller, labels }: { controller: Controller; labels: LabelSet } = $props();

  const helpHref = resolve(localizeHref(MOTION_HELP) as Pathname);
  const id = $props.id();
  const writes = getPadWrites();
  const screen = getScreen();
  const info = $derived(controller.info);
  /** Whether the source reads the pad's motion sensors, rather than the card showing before the
   * switch that brings them, or for a known issue alone. */
  const read = $derived(info.motion !== undefined);
  /** Whether the card offers the switch to the pad's full report, which brings its motion: where
   * padbench can switch it, and no known issue says motion can't be tested here. */
  const switchable = $derived(
    !read &&
      writes.support(info, 'full') === 'after_switch' &&
      issuesOf(info, screen.recognise(info), 'motion').length === 0
  );
  const switchText = $derived.by(() => {
    if (writes.switching === info.id) return m.switch_switching();
    return writes.switched(info.id)?.full === false ? m.switch_not_taken() : '';
  });

  /** Switching changes what a running game sees, so the warning asks first, and switches. */
  function switchToFull(): void {
    if (writes.switching === info.id) return;
    writes.askSwitch(info);
    openDialog('switch', info.id);
  }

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
    <span class="actions">
      {#if read}
        <button type="button" class="link" onclick={() => controller.orientation.recentre()}
          >{m.motion_recentre()}</button
        >
      {/if}
      <a
        class="help"
        href={helpHref}
        target="_blank"
        rel="noopener"
        onclick={intoHelp}
        aria-label={m.tile_motion_help()}
        title={m.tile_motion_help()}><Icon name="help" /></a
      >
    </span>
  </div>
  <IssueNote {controller} affects="motion" />
  {#if switchable}
    <div class="switch" data-switch>
      <p id="{id}-offer">{m.motion_after_switch()}</p>
      <button
        type="button"
        aria-describedby="{id}-title {id}-offer {id}-switch"
        onclick={switchToFull}
      >
        {m.switch_to_full()}
      </button>
      <!-- Said aloud as it changes, and shown. -->
      <span id="{id}-switch" role="status">{switchText}</span>
    </div>
  {/if}
  {#if read}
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
      justify-content: space-between;
      gap: 8px;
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

    .help {
      display: inline-grid;
      place-items: center;
      inline-size: 24px;
      block-size: 24px;
      color: var(--text-muted);
    }

    .help:hover {
      color: var(--accent-text);
    }

    .help :global(.icon) {
      inline-size: 16px;
      block-size: 16px;
    }

    /* What the full report brings, over the switch and how it went. */
    .switch {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px 12px;
      font-size: 12px;
    }

    .switch p {
      flex-basis: 100%;
      margin: 0;
      color: var(--text-muted);
      text-wrap: pretty;
    }

    .switch button {
      min-block-size: 28px;
      padding-inline: 10px;
      font-size: 12px;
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
