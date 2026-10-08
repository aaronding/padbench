<!--
  The motion as padbench reads it, in the Raw tab (docs/plan.md, Details panel), where the source
  reads the sensors: the tilt, its pitch, roll and yaw, as the Motion card's 3D pad is turned, which
  its Recentre sets back; the gyroscope's three values in degrees a second, with its drift at rest
  once the pad has lain still, which the turning pad leaves out; and the accelerometer's in g, with
  the gravity they add up to. The Motion card draws both sensors' traces. A pad's sensors can report
  a thousand times a second, so the values never pass through Svelte: a frame loop writes them into
  the markup at most ten times a second, so they read rather than flicker. Nothing shows for a pad
  whose sensors are not read.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import type { Controller } from '$lib/input/controllers.svelte';
  import { NumberPace } from '$lib/model/axes';
  import { motionUnits } from '$lib/model/motion';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';

  let { controller }: { controller: Controller } = $props();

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

  /** Whether the source reads the pad's sensors, and so whether there is a readout. */
  const read = $derived(controller.info.motion !== undefined);

  const AXES = ['X', 'Y', 'Z'] as const;
  /** What the frame loop writes to, bound by the markup. */
  const tilt: Partial<Record<'pitch' | 'roll' | 'yaw', HTMLElement>> = {};
  const gyro: (HTMLElement | undefined)[] = [];
  const accel: (HTMLElement | undefined)[] = [];
  const notes: Partial<Record<'drift' | 'gravity', HTMLElement>> = {};

  function write(element: HTMLElement | undefined, text: string): void {
    if (element && element.textContent !== text) element.textContent = text;
  }

  /** Writes the tilt and the sensors' values, once a motion row has come. */
  function draw(): void {
    const values = controller.motion;
    const sensors = controller.info.motion;
    if (!sensors || !values) return;
    const units = motionUnits(values, sensors.gyroRange, sensors.accelRange);
    const { orientation } = controller;
    const angles = orientation.angles();
    for (const angle of ['pitch', 'roll', 'yaw'] as const) {
      write(tilt[angle], m.degrees({ value: one.format(angles[angle]) }));
    }
    AXES.forEach((_, i) => {
      write(gyro[i], one.format(units.gyro[i]));
      write(accel[i], two.format(units.accel[i]));
    });
    const [x, y, z] = orientation.drift?.map((v) => two.format(v)) ?? [];
    write(
      notes.drift,
      orientation.drift ? m.motion_drift({ x, y, z }) : m.motion_drift_unmeasured()
    );
    write(notes.gravity, m.motion_gravity({ g: two.format(Math.hypot(...units.accel)) }));
  }

  onMount(() => {
    const pace = new NumberPace();
    let frame = requestAnimationFrame(function loop(time) {
      frame = requestAnimationFrame(loop);
      if (pace.due(time)) draw();
    });
    return () => cancelAnimationFrame(frame);
  });
</script>

{#if read}
  <section class="readout">
    <h3>{m.motion_sensors()}</h3>
    <div class="sets">
      <figure>
        <figcaption>{m.motion_tilt()}</figcaption>
        <dl class="num" data-motion-tilt>
          <dt>{m.motion_pitch()}</dt>
          <dd><span class="live-figure" bind:this={tilt.pitch}>—</span></dd>
          <dt>{m.motion_roll()}</dt>
          <dd><span class="live-figure" bind:this={tilt.roll}>—</span></dd>
          <dt>{m.motion_yaw()}</dt>
          <dd><span class="live-figure" bind:this={tilt.yaw}>—</span></dd>
        </dl>
      </figure>
      <figure>
        <figcaption>{m.motion_gyro()}</figcaption>
        <dl class="num" data-motion-gyro>
          {#each AXES as axis, i (axis)}
            <dt>{axis}</dt>
            <dd><span class="live-figure" bind:this={gyro[i]}>—</span></dd>
          {/each}
        </dl>
      </figure>
      <figure>
        <figcaption>{m.motion_accel()}</figcaption>
        <dl class="num" data-motion-accel>
          {#each AXES as axis, i (axis)}
            <dt>{axis}</dt>
            <dd><span class="live-figure" bind:this={accel[i]}>—</span></dd>
          {/each}
        </dl>
      </figure>
    </div>
    <p class="note" bind:this={notes.drift} data-gyro-drift>{m.motion_drift_unmeasured()}</p>
    <p class="note" bind:this={notes.gravity}></p>
  </section>
{/if}

<style>
  @layer components {
    .readout {
      display: grid;
      gap: 8px;
      font-size: 13px;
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

    .sets {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      gap: 1rem 2rem;
    }

    figure {
      margin: 0;
    }

    figcaption {
      font-weight: 600;
    }

    /* Tabular digits and a fixed width, so a moving value does not shake what is beside it. */
    dl {
      display: grid;
      grid-template-columns: auto 8ch;
      gap: 0.2rem 0.75rem;
      margin-block: 0.4rem 0;
    }

    dt {
      color: var(--text-muted);
    }

    dd {
      --figure-width: 8ch;
      margin: 0;
      font-variant-numeric: tabular-nums;
      text-align: end;
    }

    .note {
      margin: 0;
      font-size: 12px;
      color: var(--text-muted);
    }
  }
</style>
