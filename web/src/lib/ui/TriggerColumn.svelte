<!--
  A trigger's column on the PlayStation stage (docs/plan.md, The stage), in place of its meter on
  the drawing: a tall meter of the trigger's travel in its ten zones, its label and percentage over
  it, the live fill, the dotted tick where it counts as released and the solid one where it counts
  as pressed, and the highest it reached; and the effect the trigger test set, drawn over the zones
  as each zone's strength, striped where it buzzes. Under the drawing it lies along the stage
  instead. The
  meter is redrawn each frame outside Svelte's reactivity (meters.ts), its percentage at most ten
  times a second, and hidden from screen readers, who get the Sticks tab. Under it, where `test`
  is given, the trigger test, which screen readers reach as a group named for the trigger.
-->
<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import { TRIGGER_PRESS, TRIGGER_RELEASE } from '$lib/input/contract';
  import type { Controller } from '$lib/input/controllers.svelte';
  import { deviceLabel, type Labelling } from '$lib/model/labels';
  import { vibrates, zoneStrengths, type TriggerEffect } from '$lib/model/trigger-effects';
  import type { TriggerId } from '$lib/model/triggers';
  import { getLocale } from '$lib/paraglide/runtime';
  import { driveMeters } from './meters';

  let {
    controller,
    trigger,
    labelling,
    lying = false,
    narrow = false,
    effect,
    test
  }: {
    controller: Controller;
    trigger: TriggerId;
    labelling: Labelling;
    /** Under the drawing, the meter lies along the stage. */
    lying?: boolean;
    /** A DualShock 4's, which has no trigger test, is narrower. */
    narrow?: boolean;
    /** The effect the trigger test set on this trigger, if any. */
    effect?: TriggerEffect;
    test?: Snippet;
  } = $props();

  const percent = new Intl.NumberFormat(getLocale(), {
    style: 'percent',
    maximumFractionDigits: 0
  });

  const index = $derived(controller.info.axes.findIndex((axis) => axis.id === trigger));
  const label = $derived(index < 0 ? '' : deviceLabel(controller.info.axes[index], labelling));

  let root: HTMLElement;
  onMount(() => driveMeters(root, () => controller, percent));
</script>

<div
  class="column {trigger === 'left_trigger' ? 'left' : 'right'}"
  class:lying
  class:narrow
  bind:this={root}
  data-trigger-column={trigger}
>
  {#if index >= 0}
    <div
      class="meter"
      aria-hidden="true"
      data-meter={trigger}
      data-index={index}
      style:--release={TRIGGER_RELEASE}
      style:--press={TRIGGER_PRESS}
    >
      <div class="head">
        <span class="label">{label}</span>
        <span class="value num">0%</span>
      </div>
      <div class="track">
        {#if effect && effect.kind !== 'off'}
          <span class="effect" class:buzz={vibrates(effect)} data-effect={effect.kind}>
            {#each zoneStrengths(effect) as strength, zone (zone)}
              <i style:--strength={strength}></i>
            {/each}
          </span>
        {/if}
        <div class="fill"></div>
        <i class="zones"></i>
        <i class="mark release"></i>
        <i class="mark press"></i>
        <i class="high"></i>
      </div>
    </div>
  {/if}
  {#if test}
    <div class="test" role="group" aria-label={label}>
      {@render test()}
    </div>
  {/if}
</div>

<style>
  @layer components {
    /* Left to right in every language, as the drawing and its triggers are. */
    .column {
      display: grid;
      grid-template-rows: minmax(0, 1fr) auto;
      gap: 10px;
      inline-size: 8.5rem;
      min-block-size: 0;
      direction: ltr;
    }

    .column.narrow {
      inline-size: 6rem;
    }

    .column.lying {
      grid-template-rows: auto auto;
      inline-size: auto;
      min-block-size: auto;
    }

    /* A meter, as the drawing's are, so not for selecting (see base.css). */
    .meter {
      display: grid;
      grid-template-rows: auto minmax(0, 1fr);
      gap: 6px;
      min-block-size: 0;
      font-size: 13px;
      user-select: none;
      contain: layout style;
    }

    .lying .meter {
      grid-template-rows: auto auto;
      min-block-size: auto;
    }

    .head {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 4px;
    }

    .label {
      font-weight: 800;
    }

    /* As wide as its widest number, so a new one never moves the label. */
    .value {
      min-inline-size: 4ch;
      text-align: end;
      color: var(--text-muted);
    }

    .lying.right .value {
      text-align: start;
    }

    .meter:global(.on) .label {
      color: var(--accent-text);
      text-decoration: underline;
      text-underline-offset: 2px;
    }

    .meter:global(.on) .value {
      color: var(--text);
    }

    /* Standing, the trigger's travel runs up from rest at the bottom; lying, from the start. */
    .track {
      position: relative;
      justify-self: center;
      inline-size: 2.75rem;
      min-block-size: 6rem;
      background: var(--surface);
      border: 1px solid var(--border);
    }

    .lying .track {
      justify-self: stretch;
      inline-size: auto;
      min-block-size: 0;
      block-size: 1.25rem;
    }

    /* Lying, R2's runs from the right, as the drawing's R2 is on the right. */
    .lying.right .track {
      transform: scaleX(-1);
    }

    .lying.right .head {
      flex-direction: row-reverse;
    }

    /* Scaled rather than sized, so a trigger's pull, which changes every frame, needs no
       layout. */
    .fill {
      position: absolute;
      inset: 0;
      background: var(--accent);
      transform-origin: bottom;
      transform: scaleY(var(--value, 0));
    }

    .lying .fill {
      transform-origin: left;
      transform: scaleX(var(--value, 0));
    }

    /* The effect the trigger test set, each zone's strength as a band from the track's start, under
       the live fill, and striped where the effect buzzes rather than pushes back. */
    .effect {
      position: absolute;
      inset: 0;
      display: flex;
      flex-direction: column-reverse;
      pointer-events: none;
    }

    .lying .effect {
      flex-direction: row;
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

    .lying .effect i {
      background: linear-gradient(
        to top,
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

    .lying .effect.buzz i {
      background:
        linear-gradient(to top, transparent calc(var(--strength) * 100%), var(--surface) 0),
        var(--band);
    }

    /* The ten zones the trigger test's effects are set in, a tenth of the travel each. */
    .zones {
      position: absolute;
      inset: 0;
      background: repeating-linear-gradient(
        to top,
        transparent 0 calc(10% - 1px),
        color-mix(in oklab, var(--border), transparent 40%) calc(10% - 1px) 10%
      );
      pointer-events: none;
    }

    .lying .zones {
      background: repeating-linear-gradient(
        to right,
        transparent 0 calc(10% - 1px),
        color-mix(in oklab, var(--border), transparent 40%) calc(10% - 1px) 10%
      );
    }

    .mark {
      position: absolute;
      inset-inline: -4px;
      block-size: 0;
    }

    .release {
      inset-block-end: calc(var(--release) * 100%);
      border-block-start: 1px dotted var(--text-muted);
    }

    .press {
      inset-block-end: calc(var(--press) * 100%);
      border-block-start: 1px solid var(--text);
    }

    .high {
      position: absolute;
      inset-inline: -5px;
      inset-block-end: calc(var(--high, 0) * 100%);
      block-size: 2px;
      translate: 0 1px;
      background: var(--text);
    }

    .lying :is(.mark, .high) {
      inset-block: -3px;
      inset-inline-end: auto;
      inline-size: 0;
      block-size: auto;
      translate: none;
      border-block-start: 0;
    }

    .lying .release {
      inset-inline-start: calc(var(--release) * 100%);
      border-inline-start: 1px dotted var(--text-muted);
    }

    .lying .press {
      inset-inline-start: calc(var(--press) * 100%);
      border-inline-start: 1px solid var(--text);
    }

    .lying .high {
      inset-block: -4px;
      inset-inline-start: calc(var(--high, 0) * 100%);
      inline-size: 2px;
      translate: -1px 0;
    }

    /* The test keeps to the column's width, and the meter over it keeps a height to read. */
    .test {
      display: grid;
      gap: 8px;
      min-inline-size: 0;
      font-size: 12px;
    }

    .column:has(.test) {
      grid-template-rows: minmax(7rem, 1fr) auto;
    }

    .lying:has(.test) {
      grid-template-rows: auto auto;
    }

    @media (forced-colors: active) {
      .fill,
      .high {
        background: Highlight;
      }
    }
  }
</style>
