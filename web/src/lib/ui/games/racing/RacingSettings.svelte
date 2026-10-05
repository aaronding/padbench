<!--
  The racing test's settings (docs/plan.md, The racing test): full lock, how far the pad turns for
  the most the front wheels turn, and the response curve, how a turn, or a push of the stick,
  becomes the steering; Recentre, also on the pad, which takes how the pad is held now as straight
  ahead; and the unit the speed is shown in. Where the stick steers, full lock and Recentre are
  unavailable, and say why. Defaults sets the settings back, and the browser forgets them.
-->
<script lang="ts">
  import type { RacingSettings } from '$lib/input/racing-test.svelte';
  import { CURVES, type Curve } from '$lib/model/response';
  import { SPEED_UNITS, type SpeedUnit } from '$lib/model/racing/speed';
  import { LOCKS } from '$lib/model/racing/steering';
  import { m } from '$lib/paraglide/messages.js';

  let {
    settings,
    motion,
    recentre,
    defaults,
    onchange,
    onreset,
    onrecentre
  }: {
    settings: RacingSettings;
    /** Whether the pad's turn steers, its motion sensors read. */
    motion: boolean;
    /** The label of the control on the pad that recentres too, where it has one. */
    recentre: string | undefined;
    /** Whether the settings are the defaults. */
    defaults: boolean;
    onchange: (settings: Partial<RacingSettings>) => void;
    onreset: () => void;
    onrecentre: () => void;
  } = $props();

  const id = $props.id();

  const CURVE_NAMES: Record<Curve, () => string> = {
    linear: m.racing_curve_linear,
    exponential: m.racing_curve_exponential,
    dynamic: m.racing_curve_dynamic
  };
  const UNIT_NAMES: Record<SpeedUnit, () => string> = {
    kmh: m.racing_kmh,
    mph: m.racing_mph
  };
</script>

<section class="settings" aria-labelledby="{id}-heading" data-racing-settings>
  <h3 id="{id}-heading">{m.racing_settings()}</h3>
  <label class="setting">
    <span class="name">{m.racing_lock()}</span>
    <span class="slider">
      <input
        type="range"
        min={LOCKS.least}
        max={LOCKS.most}
        step={LOCKS.step}
        value={settings.lock}
        disabled={!motion}
        aria-describedby={motion ? undefined : `${id}-no-motion`}
        oninput={(event) => onchange({ lock: Number(event.currentTarget.value) })}
        data-lock
      />
      <output class="num">{m.racing_degrees({ degrees: String(settings.lock) })}</output>
    </span>
  </label>
  <div class="setting">
    <span class="name" id="{id}-curve">{m.racing_curve()}</span>
    <div class="segments" role="group" aria-labelledby="{id}-curve">
      {#each CURVES as curve (curve)}
        <button
          type="button"
          aria-pressed={settings.curve === curve}
          onclick={() => onchange({ curve })}
          data-curve={curve}
        >
          <span class="bold-width" data-text={CURVE_NAMES[curve]()}>{CURVE_NAMES[curve]()}</span>
        </button>
      {/each}
    </div>
  </div>
  <div class="setting recentre">
    <button
      type="button"
      disabled={!motion}
      aria-describedby={motion ? `${id}-recentre` : `${id}-no-motion`}
      onclick={onrecentre}
      data-recentre
    >
      {m.racing_recentre()}
    </button>
    <span class="note" id="{id}-recentre">
      {recentre ? m.racing_recentre_about_on({ control: recentre }) : m.racing_recentre_about()}
    </span>
  </div>
  {#if !motion}
    <p class="note" id="{id}-no-motion">{m.racing_settings_no_motion()}</p>
  {/if}
  <div class="setting">
    <span class="name" id="{id}-speed">{m.racing_speed()}</span>
    <div class="segments" role="group" aria-labelledby="{id}-speed">
      {#each SPEED_UNITS as unit (unit)}
        <button
          type="button"
          aria-pressed={settings.speed === unit}
          onclick={() => onchange({ speed: unit })}
          data-unit={unit}
        >
          <span class="bold-width" data-text={UNIT_NAMES[unit]()}>{UNIT_NAMES[unit]()}</span>
        </button>
      {/each}
    </div>
  </div>
  <button type="button" class="defaults" disabled={defaults} onclick={onreset}>
    {m.racing_defaults()}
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
      min-inline-size: 4ch;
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

    .recentre > button,
    .defaults {
      justify-self: start;
    }

    .note {
      margin: 0;
      font-size: 12px;
      color: var(--text-muted);
    }
  }
</style>
