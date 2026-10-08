<!--
  The trigger meters, each standing beside its trigger, just off the pad's edge, in the margin its
  drawing's box leaves empty there or past it, from the box's top down a third of its height
  (docs/plan.md, The stage), the stage keeping room for them: the trigger's pull now as a fill from
  the bottom, with its percentage over it, the dashed line where it counts as released and the solid
  one where it counts as pressed, both reaching past the track, and the highest it reached, in the
  accent. The percentage is bold while the trigger counts as pressed. They carry no label, since
  each stands by the trigger it measures; to screen readers, which the drawing says nothing to,
  each is a meter named by its trigger's label, its value the pull now, with the lowest and highest
  it reached in words. A trigger that only clicks, as a Switch pad's ZL and ZR, has none: it lights
  on the drawing as a button does. On a DualSense the effect the trigger test set is drawn over the
  track in its ten zones, as each zone's strength, striped where it buzzes, under a fill light
  enough to show it. Redrawn each frame outside Svelte's reactivity (meters.ts), the percentage and
  what screen readers hear at most ten times a second. The drawing never mirrors, so neither do
  these.
-->
<script lang="ts">
  import { TRIGGER_PRESS, TRIGGER_RELEASE } from '$lib/input/contract';
  import type { Controller } from '$lib/input/controllers.svelte';
  import { deviceLabel } from '$lib/model/labels';
  import { vibrates, zoneStrengths, type TriggerEffect } from '$lib/model/trigger-effects';
  import { meteredTriggers } from '$lib/model/triggers';
  import { getLocale } from '$lib/paraglide/runtime';
  import { meter } from './meters';
  import type { Side } from './pad-writes.svelte';
  import { getScreen } from './screen/screen-state.svelte';

  let {
    controller,
    effects = {}
  }: {
    controller: Controller;
    /** The effect the trigger test set on each trigger, if any. */
    effects?: Partial<Record<Side, TriggerEffect>>;
  } = $props();

  const screen = getScreen();

  const percent = new Intl.NumberFormat(getLocale(), {
    style: 'percent',
    maximumFractionDigits: 0
  });

  const meters = $derived(
    meteredTriggers(controller.info, {
      layout: screen.drawn(controller.info).layout,
      family: screen.recognise(controller.info).family
    })
  );
</script>

<div class="meters">
  {#each meters as { id, index } (id)}
    {@const side = id === 'left_trigger' ? 'left' : 'right'}
    {@const effect = effects[side]}
    <!-- What it shows, for screen readers, is written with its percentage (meters.ts). -->
    <div
      class="meter {side}"
      role="meter"
      aria-label={deviceLabel(controller.info.axes[index], screen.drawn(controller.info))}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={0}
      aria-valuetext={percent.format(0)}
      data-meter={id}
      style:--release={TRIGGER_RELEASE}
      style:--press={TRIGGER_PRESS}
      {@attach meter(() => controller, index, percent)}
    >
      <span class="value num"><span class="live-figure">0%</span></span>
      <div class="track">
        {#if effect && effect.kind !== 'off'}
          <span class="effect" class:buzz={vibrates(effect)} data-effect={effect.kind}>
            {#each zoneStrengths(effect) as strength, zone (zone)}
              <i style:--strength={strength}></i>
            {/each}
          </span>
          <i class="zones"></i>
        {/if}
        <div class="fill"></div>
        <i class="mark release"></i>
        <i class="mark press"></i>
        <i class="high"></i>
      </div>
    </div>
  {/each}
</div>

<style>
  @layer components {
    /* Left to right in every language, as the drawing and its triggers are. */
    .meters {
      position: absolute;
      inset: 0;
      pointer-events: none;
      direction: ltr;
    }

    /* The stage keeps --side free on each side of the drawing for these: the meter's width and
       the gap between it and the drawing. */
    .meter {
      position: absolute;
      inset-block-start: 0;
      block-size: 33%;
      inline-size: calc(var(--side, 3rem) - 0.5rem);
      display: grid;
      grid-template-rows: auto minmax(0, 1fr);
      justify-items: center;
      gap: 3px;
      font-size: 12px;
      user-select: none;
      contain: size layout style;
    }

    /* Inside the --inset of the drawing's box that it leaves empty beside its triggers, as close
       to the pad as that lets them stand. */
    .left {
      right: calc((1 - var(--inset, 0)) * 100% + 0.5rem);
    }

    .right {
      left: calc((1 - var(--inset, 0)) * 100% + 0.5rem);
    }

    /* The percentage, in a box as wide as the widest it says, laid out alone. Bold while the
       trigger counts as pressed, which only that box lays out again. */
    .value {
      --figure-width: 4.5ch;
      color: var(--text-muted);
      line-height: 1.2;
      text-align: center;
    }

    .meter:global(.on) .value {
      color: var(--accent-text);
    }

    .meter:global(.on) .live-figure {
      font-weight: 700;
    }

    .track {
      position: relative;
      inline-size: 1.25rem;
      min-block-size: 0;
      background: var(--surface);
      border: 1px solid var(--border);
    }

    /* Scaled rather than sized, so a trigger's pull, which changes every frame, needs no
       layout; the scale is set on it as its transform (meters.ts), which restyles it alone, and
       more cheaply than a custom property it reads. */
    .fill {
      position: absolute;
      inset: 0;
      background: var(--accent);
      transform-origin: bottom;
      transform: scaleY(0);
    }

    /* Over an effect, the fill lets its bands show through, so the effect stays in view where the
       finger is. */
    .effect ~ .fill {
      background: color-mix(in oklab, var(--accent), transparent 50%);
    }

    /* The effect the trigger test set, each zone's strength as a band from the track's start,
       under the live fill, and striped where the effect buzzes rather than pushes back. */
    .effect {
      position: absolute;
      inset: 0;
      display: flex;
      flex-direction: column-reverse;
    }

    .effect i {
      flex: 1;
      --band: color-mix(in oklab, var(--warn), transparent 45%);
      background: linear-gradient(
        to right,
        var(--band) 0 calc(var(--strength) * 100%),
        transparent 0
      );
    }

    .effect.buzz i {
      --band: repeating-linear-gradient(45deg, var(--warn) 0 2px, transparent 2px 5px);
      background:
        linear-gradient(to right, transparent calc(var(--strength) * 100%), var(--surface) 0),
        var(--band);
    }

    /* The ten zones the effect is set in, a tenth of the travel each, while one is set. */
    .zones {
      position: absolute;
      inset: 0;
      background: repeating-linear-gradient(
        to top,
        transparent 0 calc(10% - 1px),
        color-mix(in oklab, var(--border), transparent 40%) calc(10% - 1px) 10%
      );
    }

    /* Where the trigger counts as released, dashed, and as pressed, solid: both 2px, reaching well
       past the track on each side, so they read as the meter's two thresholds. */
    .mark {
      position: absolute;
      inset-inline: -7px;
      z-index: 1;
      block-size: 0;
      translate: 0 1px;
    }

    .release {
      inset-block-end: calc(var(--release) * 100%);
      border-block-start: 2px dashed var(--text);
    }

    .press {
      inset-block-end: calc(var(--press) * 100%);
      border-block-start: 2px solid var(--text);
    }

    /* The highest it reached, in the accent, so it is never taken for a threshold. */
    .high {
      position: absolute;
      inset-inline: 0;
      inset-block-end: calc(var(--high, 0) * 100%);
      block-size: 2px;
      translate: 0 1px;
      background: var(--accent-text);
    }

    @media (forced-colors: active) {
      .fill,
      .effect ~ .fill,
      .high {
        background: Highlight;
      }
    }
  }
</style>
