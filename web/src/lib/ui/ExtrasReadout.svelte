<!--
  A pad's touchpad, motion sensors and battery as its source reads them, in its Raw tab, so they
  can be checked on hardware. It renders terms and descriptions for the tab's list. Of the motion
  it says only whether the source reads it, and whether calibrated by the pad's own calibration
  or in the sensors' nominal units, and so approximate, though at rest the accelerometer reads
  about 1 g either way: the tab's motion section shows the values (MotionReadout.svelte). A finger
  moves with every report, so its place is taken at most ten times a second, and reads rather than
  flickers.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import type { BatteryStatus, ExtraSupport } from '$lib/input/contract';
  import type { Controller } from '$lib/input/controllers.svelte';
  import { NumberPace } from '$lib/model/axes';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';

  let { controller }: { controller: Controller } = $props();

  const whole = new Intl.NumberFormat(getLocale(), { useGrouping: false });

  const statusText: Record<BatteryStatus, () => string> = {
    discharging: m.details_battery_discharging,
    charging: m.details_battery_charging,
    full: m.details_battery_full,
    error: m.details_battery_error,
    unknown: m.details_battery_unknown
  };

  /** What to say of an extra the source does not read for this pad. */
  function unread(support: ExtraSupport | undefined): string {
    return support === 'after_switch' ? m.details_extra_after_switch() : m.details_extra_none();
  }

  const info = $derived(controller.info);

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
    {unread(info.capabilities.touch)}
  {/if}
</dd>
<dt>{m.details_motion()}</dt>
<dd data-motion>
  {#if info.motion}
    {info.motion.calibrated ? m.details_motion_calibrated() : m.details_motion_uncalibrated()}
  {:else}
    {unread(info.capabilities.motion)}
  {/if}
</dd>
<dt>{m.details_battery()}</dt>
<dd data-battery>
  {#if info.battery && controller.battery}
    {m.details_battery_value({
      level: whole.format(controller.battery.level),
      max: whole.format(info.battery.max),
      status: statusText[controller.battery.status]()
    })}
  {:else}
    {unread(info.capabilities.battery)}
  {/if}
</dd>

<style>
  @layer components {
    .contact:not(:last-child)::after {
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
