<!--
  The Motion tab (docs/plan.md, Details panel), where the source reads the pad's sensors. First,
  what the sensors read: the larger 3D pad, turned as the pad is (model/orientation.ts), with the
  accelerometer's arrow and the gyroscope's turning arrows, and five seconds of both as traces.
  Then its pitch, roll and yaw, with Recentre, which turns yaw back to zero; the gyroscope in
  degrees a second, with its drift at rest once the pad has lain still; and the accelerometer in g.
  Elsewhere it says why there is nothing, and links to WebHID where it can read the pad.
-->
<script lang="ts">
  import type { Controller } from '$lib/input/controllers.svelte';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { getWebHid } from '$lib/input/webhid';
  import type { LabelSet } from '$lib/model/controls';
  import { hasNoMotion, motionUnits } from '$lib/model/motion';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';
  import { webHidOffered, chooseWebHid } from '../pad-source';
  import Pad3D from '../Pad3D.svelte';
  import { getScreen } from '../screen/screen-state.svelte';
  import MotionTraces from './MotionTraces.svelte';

  let { controller, labels }: { controller: Controller; labels: LabelSet } = $props();

  const controllers = getControllers();
  const webhid = getWebHid();
  const screen = getScreen();

  const one = new Intl.NumberFormat(getLocale(), {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
    signDisplay: 'negative'
  });
  const two = new Intl.NumberFormat(getLocale(), {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    signDisplay: 'negative'
  });

  const info = $derived(controller.info);
  const reading = $derived.by(() => {
    const values = controller.motion;
    if (!info.motion || !values) return undefined;
    const { gyro, accel } = motionUnits(values, info.motion.gyroRange, info.motion.accelRange);
    const { orientation } = controller;
    return { gyro, accel, ...orientation.angles(), drift: orientation.drift };
  });
  const none = $derived(hasNoMotion(info));

  function recentre(): void {
    controller.orientation.recentre();
  }
</script>

{#if reading}
  <section>
    <h3>{m.motion_sensors()}</h3>
    <Pad3D {controller} {labels} big />
    <p class="note">{m.motion_sensors_note()}</p>
    <MotionTraces {controller} />
  </section>
  <section>
    <h3>{m.motion_tilt()}</h3>
    <dl class="num" data-motion-tilt>
      <dt>{m.motion_pitch()}</dt>
      <dd>{m.degrees({ value: one.format(reading.pitch) })}</dd>
      <dt>{m.motion_roll()}</dt>
      <dd>{m.degrees({ value: one.format(reading.roll) })}</dd>
      <dt>{m.motion_yaw()}</dt>
      <dd>{m.degrees({ value: one.format(reading.yaw) })}</dd>
    </dl>
    <p><button type="button" onclick={recentre}>{m.motion_recentre()}</button></p>
    <p class="note">{m.motion_tilt_note()}</p>
  </section>
  <section>
    <h3>{m.motion_gyro()}</h3>
    <dl class="num">
      {#each ['X', 'Y', 'Z'] as axis, i (axis)}
        <dt>{axis}</dt>
        <dd>{one.format(reading.gyro[i])}</dd>
      {/each}
    </dl>
    <p class="note" data-gyro-drift>
      {#if reading.drift}
        {@const [x, y, z] = reading.drift.map((v) => two.format(v))}
        {m.motion_drift({ x, y, z })}
      {:else}
        {m.motion_drift_unmeasured()}
      {/if}
    </p>
  </section>
  <section>
    <h3>{m.motion_accel()}</h3>
    <dl class="num">
      {#each ['X', 'Y', 'Z'] as axis, i (axis)}
        <dt>{axis}</dt>
        <dd>{two.format(reading.accel[i])}</dd>
      {/each}
    </dl>
    <p class="note">
      {m.motion_gravity({ g: two.format(Math.hypot(...reading.accel)) })}
    </p>
  </section>
{:else if none}
  <p class="lead">{m.tile_motion_none()}</p>
  <p class="note">{m.motion_none_note()}</p>
{:else}
  <p class="lead">{m.tile_motion_unread()}</p>
  <p class="note">{m.motion_unread_note()}</p>
  {#if webHidOffered(info, controllers, screen)}
    <p>
      <button type="button" onclick={() => chooseWebHid({ webhid, screen, controllers }, info)}
        >{m.tile_use_webhid()}</button
      >
    </p>
  {/if}
{/if}

<style>
  @layer components {
    section {
      display: grid;
      gap: 6px;
    }

    h3 {
      margin: 0;
      font-size: 11px;
      font-weight: 650;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--text-muted);
    }

    dl {
      display: grid;
      grid-template-columns: minmax(5rem, auto) 1fr;
      gap: 5px 12px;
      margin: 0;
      font-size: 13px;
    }

    dt {
      color: var(--text-muted);
    }

    dd {
      margin: 0;
    }

    p {
      margin: 0;
    }

    .lead {
      font-size: 18px;
      font-weight: 700;
    }

    .note {
      font-size: 12px;
      color: var(--text-muted);
    }
  }
</style>
