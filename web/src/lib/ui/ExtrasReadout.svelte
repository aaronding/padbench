<!--
  A pad's touchpad, motion sensors and battery as its source reads them, in its Raw tab, so they
  can be checked on hardware until their panels come (milestone 6). It renders terms and
  descriptions for the tab's list. Motion is in the sensors' nominal units, calibrated where
  the source read the pad's own calibration, and approximate where it did not: at rest the
  accelerometer reads about 1 g either way. A finger and the sensors move with every report, so
  what they read is taken at most ten times a second, and reads rather than flickers.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import type { BatteryStatus, ExtraSupport } from '$lib/input/contract';
  import type { Controller } from '$lib/input/controllers.svelte';
  import { NumberPace } from '$lib/model/axes';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';

  let { controller }: { controller: Controller } = $props();

  /** A raw 16-bit motion value's share of the sensor's full scale. */
  const FULL_SCALE = 32768;

  // No sign on a value that rounds to zero, so a still sensor does not flicker between 0 and -0.
  const gyroFormat = new Intl.NumberFormat(getLocale(), {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
    signDisplay: 'negative'
  });
  const accelFormat = new Intl.NumberFormat(getLocale(), {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    signDisplay: 'negative'
  });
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

  /** The touchpad's contacts and the sensors' values, as last taken. */
  let touched: readonly number[] | undefined = $state.raw();
  let moved: readonly number[] | undefined = $state.raw();
  onMount(() => {
    const pace = new NumberPace();
    let frame = requestAnimationFrame(function take(time) {
      frame = requestAnimationFrame(take);
      if (!pace.due(time)) return;
      touched = controller.touch;
      moved = controller.motion;
    });
    return () => cancelAnimationFrame(frame);
  });

  /** The fingers on the touchpad: each contact whose id says one is down. */
  const fingers = $derived.by(() => {
    const touch = touched ?? [];
    const down: { id: number; x: number; y: number }[] = [];
    for (let i = 0; i + 2 < touch.length; i += 3) {
      if (touch[i] >= 0) down.push({ id: touch[i], x: touch[i + 1], y: touch[i + 2] });
    }
    return down;
  });

  const motionText = $derived.by(() => {
    const motion = moved;
    if (!info.motion || !motion) return unread(info.capabilities.motion);
    const gyro = (i: number) =>
      gyroFormat.format((motion[i] * info.motion!.gyroRange) / FULL_SCALE);
    const accel = (i: number) =>
      accelFormat.format((motion[i] * info.motion!.accelRange) / FULL_SCALE);
    return m.details_motion_value({
      x: gyro(0),
      y: gyro(1),
      z: gyro(2),
      ax: accel(3),
      ay: accel(4),
      az: accel(5)
    });
  });
</script>

<dt>{m.details_touch()}</dt>
<dd data-touch>
  {#if info.touch && touched}
    {#each fingers as { id, x, y }, i (i)}
      <span class="contact">
        {m.details_touch_contact({ id: whole.format(id), x: whole.format(x), y: whole.format(y) })}
      </span>
    {:else}
      {m.details_touch_lifted()}
    {/each}
  {:else}
    {unread(info.capabilities.touch)}
  {/if}
</dd>
<dt>{info.motion?.calibrated ? m.details_motion_calibrated() : m.details_motion()}</dt>
<dd data-motion>{motionText}</dd>
{#if info.motion}
  <dt>{m.details_motion_samples()}</dt>
  <dd data-motion-samples>
    {controller.motionSamples === undefined
      ? m.details_samples_counting()
      : m.details_samples_value({ count: String(controller.motionSamples) })}
  </dd>
{/if}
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
  }
</style>
