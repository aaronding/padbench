<!--
  The first-person shooter test's look settings (docs/plan.md, The first-person shooter test): the
  look sensitivity, from 1 to 10; the response curve, how a push of the right stick becomes a speed
  of turning; and gyro aim, where the pad's motion sensors are read, which adds the pad's turn to
  the stick's. Defaults sets them back, and the browser forgets them.
-->
<script lang="ts">
  import { CURVES, type Curve } from '$lib/model/response';
  import {
    GYRO_AIMS,
    SENSITIVITIES,
    type GyroAim,
    type LookSettings
  } from '$lib/model/shooter/player';
  import { m } from '$lib/paraglide/messages.js';

  let {
    look,
    gyro,
    defaults,
    onchange,
    onreset
  }: {
    look: LookSettings;
    /** Whether the pad's motion sensors are read, which gyro aim needs. */
    gyro: boolean;
    /** Whether the settings are the defaults. */
    defaults: boolean;
    onchange: (look: Partial<LookSettings>) => void;
    onreset: () => void;
  } = $props();

  const id = $props.id();

  const CURVE_NAMES: Record<Curve, () => string> = {
    linear: m.shooter_curve_linear,
    exponential: m.shooter_curve_exponential,
    dynamic: m.shooter_curve_dynamic
  };
  const GYRO_NAMES: Record<GyroAim, () => string> = {
    off: m.shooter_gyro_off,
    aiming: m.shooter_gyro_aiming,
    always: m.shooter_gyro_always
  };
</script>

<section class="settings" aria-labelledby="{id}-heading" data-look-settings>
  <h3 id="{id}-heading">{m.shooter_settings()}</h3>
  <label class="setting">
    <span class="name">{m.shooter_sensitivity()}</span>
    <span class="slider">
      <input
        type="range"
        min={SENSITIVITIES.least}
        max={SENSITIVITIES.most}
        step="1"
        value={look.sensitivity}
        oninput={(event) => onchange({ sensitivity: Number(event.currentTarget.value) })}
        data-sensitivity
      />
      <output class="num">{look.sensitivity}</output>
    </span>
  </label>
  <div class="setting">
    <span class="name" id="{id}-curve">{m.shooter_curve()}</span>
    <div class="segments" role="group" aria-labelledby="{id}-curve">
      {#each CURVES as curve (curve)}
        <button
          type="button"
          aria-pressed={look.curve === curve}
          onclick={() => onchange({ curve })}
          data-curve={curve}
        >
          <span class="bold-width" data-text={CURVE_NAMES[curve]()}>{CURVE_NAMES[curve]()}</span>
        </button>
      {/each}
    </div>
  </div>
  <div class="setting">
    <span class="name" id="{id}-gyro">{m.shooter_gyro()}</span>
    <div
      class="segments"
      role="group"
      aria-labelledby="{id}-gyro"
      aria-describedby={gyro ? undefined : `${id}-no-gyro`}
    >
      {#each GYRO_AIMS as aim (aim)}
        <button
          type="button"
          aria-pressed={gyro && look.gyro === aim}
          disabled={!gyro}
          onclick={() => onchange({ gyro: aim })}
          data-gyro={aim}
        >
          <span class="bold-width" data-text={GYRO_NAMES[aim]()}>{GYRO_NAMES[aim]()}</span>
        </button>
      {/each}
    </div>
    {#if !gyro}
      <p class="note" id="{id}-no-gyro">{m.shooter_gyro_unavailable()}</p>
    {/if}
  </div>
  <button type="button" class="defaults" disabled={defaults} onclick={onreset}>
    {m.shooter_defaults()}
  </button>
</section>

<style>
  @layer components {
    .settings {
      display: grid;
      gap: 10px;
      padding-block-start: 10px;
      border-block-start: 1px solid var(--border-subtle);
    }

    h3 {
      margin: 0;
      font-size: 11px;
      font-weight: 650;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--text-muted);
    }

    .setting {
      display: grid;
      gap: 4px;
    }

    .name {
      font-size: 13px;
    }

    .slider {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    input[type='range'] {
      flex: 1;
      min-inline-size: 0;
      accent-color: var(--accent);
    }

    output {
      min-inline-size: 2ch;
      font-weight: 650;
      text-align: end;
    }

    .segments {
      flex-wrap: wrap;
    }

    .segments > button {
      font-size: 12px;
      padding-inline: 8px;
    }

    .note {
      margin: 0;
      font-size: 12px;
      color: var(--text-muted);
    }

    .defaults {
      justify-self: start;
    }
  }
</style>
