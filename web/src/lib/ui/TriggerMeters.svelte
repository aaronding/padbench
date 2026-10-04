<!--
  The trigger meters, beside the triggers on the drawing's own box (docs/plan.md, The stage): each
  trigger's pull now as a fill and a percentage, the dotted tick where it counts as released and
  the solid one where it counts as pressed, and the highest it reached. The label lights while the
  trigger counts as pressed. A trigger that only clicks, as a Switch pad's ZL and ZR, has none: it
  lights on the drawing as a button does. Redrawn each frame outside Svelte's reactivity, while the percentage
  changes at most ten times a second, and hidden from screen readers, who get the Sticks tab. The
  drawing never mirrors, so neither do these.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { TRIGGER_PRESS, TRIGGER_RELEASE } from '$lib/input/contract';
  import type { Controller } from '$lib/input/controllers.svelte';
  import type { LabelSet } from '$lib/model/controls';
  import { deviceLabel } from '$lib/model/labels';
  import { triggerClicks } from '$lib/model/triggers';
  import { getLocale } from '$lib/paraglide/runtime';
  import { driveMeters } from './meters';
  import { getScreen } from './screen/screen-state.svelte';

  let { controller, labels }: { controller: Controller; labels: LabelSet } = $props();

  const screen = getScreen();
  /** What the pad is recognised as: the family whose words it prints, for the triggers' names,
   * and its own, which says whether its triggers only click. */
  const recognised = $derived(screen.recognise(controller.info));
  const printed = $derived(recognised.printed);
  const clicks = $derived({
    layout: screen.drawn(controller.info).layout,
    family: recognised.family
  });

  const percent = new Intl.NumberFormat(getLocale(), {
    style: 'percent',
    maximumFractionDigits: 0
  });

  const meters = $derived(
    (['left_trigger', 'right_trigger'] as const).flatMap((id) => {
      const index = controller.info.axes.findIndex((axis) => axis.id === id);
      if (index < 0 || triggerClicks(controller.info, index, clicks)) return [];
      return [{ id, index, label: deviceLabel(controller.info.axes[index], { labels, printed }) }];
    })
  );

  let root: HTMLDivElement;

  onMount(() => driveMeters(root, () => controller, percent));
</script>

<div class="meters" bind:this={root} aria-hidden="true">
  {#each meters as { id, index, label } (id)}
    <div
      class="meter {id === 'left_trigger' ? 'left' : 'right'}"
      data-meter={id}
      data-index={index}
      style:--release={TRIGGER_RELEASE}
      style:--press={TRIGGER_PRESS}
    >
      <div class="head">
        <span class="label">{label}</span>
        <span class="value num">0%</span>
      </div>
      <div class="track">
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

    .meter {
      position: absolute;
      inset-block-start: 0.8%;
      inline-size: 16.5%;
      display: grid;
      gap: 0.35em;
      font-size: max(9px, 2.05cqi);
    }

    .left {
      inset-inline-start: 0.4%;
    }

    .right {
      inset-inline-end: 0.4%;
    }

    .head {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 4px;
    }

    .right .head {
      flex-direction: row-reverse;
    }

    .label {
      font-weight: 800;
    }

    .value {
      color: var(--text-muted);
    }

    .meter:global(.on) .label {
      color: var(--accent-text);
      text-decoration: underline;
      text-underline-offset: 2px;
    }

    .meter:global(.on) .value {
      color: var(--text);
    }

    .track {
      position: relative;
      block-size: max(6px, 1.4cqi);
      background: var(--surface);
      border: 1px solid var(--border);
    }

    .right .track {
      transform: scaleX(-1);
    }

    .fill {
      position: absolute;
      inset-block: 0;
      inset-inline-start: 0;
      inline-size: calc(var(--value, 0) * 100%);
      background: var(--accent);
    }

    .mark {
      position: absolute;
      inset-block: -3px;
      inline-size: 0;
    }

    .release {
      inset-inline-start: calc(var(--release) * 100%);
      border-inline-start: 1px dotted var(--text-muted);
    }

    .press {
      inset-inline-start: calc(var(--press) * 100%);
      border-inline-start: 1px solid var(--text);
    }

    .high {
      position: absolute;
      inset-block: -4px;
      inset-inline-start: calc(var(--high, 0) * 100%);
      inline-size: 2px;
      translate: -1px 0;
      background: var(--text);
    }

    @media (forced-colors: active) {
      .fill,
      .high {
        background: Highlight;
      }
    }
  }
</style>
