<!--
  A pad's touchpad, motion sensors and battery as its source reads them, in its Raw tab, so they
  can be checked on hardware. It renders terms and descriptions for the tab's list. Of the motion
  it says only whether the source reads it, and whether calibrated by the pad's own calibration
  or in the sensors' nominal units, and so approximate, though at rest the accelerometer reads
  about 1 g either way: the tab's motion section shows the values (MotionReadout.svelte). A finger
  moves with every report, so its place is taken at most ten times a second, and reads rather than
  flickers. A pad with touch sensors, as the Steam Controller's in its sticks and grips, has a
  line more, naming those touched as they are touched, a tap among them (controllers.svelte.ts,
  `capsenseShown`). What it says of each is extras.ts's, which Copy details says too. Where it says the
  source does not read one, or only once the pad is switched to its full report, the first that
  says so has a "?", chosen by that value, which the others saying the same do without.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import type { ExtraSupport } from '$lib/input/contract';
  import type { Controller } from '$lib/input/controllers.svelte';
  import { unreadExplained } from '$lib/help/explain';
  import { NumberPace } from '$lib/model/axes';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';
  import Explain from './Explain.svelte';
  import { batteryText, capSenseNames, motionText, unreadText } from './extras';

  let { controller }: { controller: Controller } = $props();

  const whole = new Intl.NumberFormat(getLocale(), { useGrouping: false });

  const info = $derived(controller.info);

  /** Why one of the three is not read, as extras.ts says it: only once the pad is switched, or not
   * through this source. */
  type Why = 'after_switch' | 'none';

  /** Why each of the three is not read, where it is not. */
  const unread = $derived.by(() => {
    const why = (support: ExtraSupport | undefined): Why =>
      support === 'after_switch' ? 'after_switch' : 'none';
    return {
      touch: info.touch ? undefined : why(info.capabilities.touch),
      motion: info.motion ? undefined : why(info.capabilities.motion),
      battery: info.battery && controller.battery ? undefined : why(info.capabilities.battery)
    };
  });
  /** Which of the three has the "?" for why it is not read: the first that says each reason. */
  const explained = $derived.by(() => {
    const { touch, motion, battery } = unread;
    return {
      touch,
      motion: motion === touch ? undefined : motion,
      battery: battery === touch || battery === motion ? undefined : battery
    };
  });

  /** The touchpad's contacts, as last taken. */
  let touched: readonly number[] | undefined = $state.raw();
  onMount(() => {
    const pace = new NumberPace();
    let frame = requestAnimationFrame(function take(time) {
      frame = requestAnimationFrame(take);
      if (pace.due(time)) touched = controller.touch;
    });
    return () => cancelAnimationFrame(frame);
  });

  /** Where a contact's x and y go in its message: markers it is split round, so its words stay
   * text in whatever order the language puts them, and its x and y are figures, each in a box as
   * wide as the touchpad's widest on that axis, which a finger moving lays out alone and never
   * resizes, so the words after it never move (utilities.css). */
  const AT_X = '\uE000';
  const AT_Y = '\uE001';

  /** How many digits the touchpad's widest x and y have, which their boxes are as wide as. */
  const digits = $derived({
    x: whole.format(Math.max(0, (info.touch?.width ?? 1) - 1)).length,
    y: whole.format(Math.max(0, (info.touch?.height ?? 1) - 1)).length
  });

  /** The fingers on the touchpad, each contact whose id says one is down, as its message's words
   * and its place's figures: each figure with its box's width in digits, and whether words follow
   * it, which it then ends against, so they stand where they would beside its digits alone. */
  const fingers = $derived.by(() => {
    const touch = touched ?? [];
    const down: { text: string; width?: number; end?: boolean }[][] = [];
    for (let i = 0; i + 2 < touch.length; i += 3) {
      if (touch[i] < 0) continue;
      const x = whole.format(touch[i + 1]);
      const y = whole.format(touch[i + 2]);
      const said = m.details_touch_contact({ id: whole.format(touch[i]), x: AT_X, y: AT_Y });
      const parts = said.split(/(\uE000|\uE001)/).filter((part) => part !== '');
      down.push(
        parts.map((part, k) => {
          const end = k < parts.length - 1;
          if (part === AT_X) return { text: x, width: digits.x, end };
          if (part === AT_Y) return { text: y, width: digits.y, end };
          return { text: part };
        })
      );
    }
    return down;
  });
</script>

<dt>{m.details_touch()}</dt>
<dd data-touch>
  {#if info.touch && touched}
    {#each fingers as parts, i (i)}
      <span class="contact"
        >{#each parts as { text, width, end }, k (k)}{#if width}<span
              class="live-figure"
              class:end
              style:--figure-width="{width}ch">{text}</span
            >{:else}{text}{/if}{/each}</span
      >
    {:else}
      {m.details_touch_lifted()}
    {/each}
  {:else}
    {unreadText(info.capabilities.touch)}
  {/if}
  {@render why(explained.touch)}
</dd>
<dt>{m.details_motion()}</dt>
<dd data-motion>{motionText(info)}{@render why(explained.motion)}</dd>
<dt>{m.details_battery()}</dt>
<dd data-battery>{batteryText(info, controller.battery)}{@render why(explained.battery)}</dd>
{#if info.capsense}
  <dt>{m.details_capsense()}</dt>
  <dd data-capsense>
    {#each capSenseNames(info.capsense, controller.capsenseShown) as name (name)}
      <span class="sensor">{name}</span>
    {:else}
      {m.details_capsense_none()}
    {/each}
  </dd>
{/if}

{#snippet why(support: Why | undefined)}
  {#if support}<Explain explanation={unreadExplained(support)} />{/if}
{/snippet}

<style>
  @layer components {
    .contact:not(:last-child)::after,
    .sensor:not(:last-child)::after {
      content: ' · ';
    }

    /* Tabular, so each digit is one ch and a box as many ch wide as the widest's digits fits any:
       against the words after it, where some follow, so they stand by its digits. */
    .contact .live-figure {
      font-variant-numeric: tabular-nums;
    }

    .contact .live-figure.end {
      text-align: end;
    }
  }
</style>
