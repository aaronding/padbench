<!--
  The trigger test on the PlayStation stage (docs/plan.md, Trigger test, and The stage), under a
  DualSense's trigger column, or on a phone in one panel with L2 | R2 | Both as segments: Sony's
  effects in a dropdown, the chosen one's settings as sliders that write as they move, positions
  shown as shares of the travel and strengths as levels from 1 to 8, ten zone sliders for the
  multi-position effects, and "Same on both", which gives the other trigger the same effect.
  Nothing is written until the player picks an effect, a Bluetooth pad in its reduced mode only
  after the warning; the test sets its trigger back to off as it closes, which it also does as
  another pad is chosen (pad-writes.svelte.ts). Where nothing here can set the effects yet, it
  says what can.
-->
<script lang="ts">
  import { onDestroy } from 'svelte';
  import type { Controller } from '$lib/input/controllers.svelte';
  import {
    DEFAULT_EFFECTS,
    EFFECT_SETTINGS,
    TRIGGER_EFFECTS,
    withSetting,
    withZone,
    type EffectSetting,
    type TriggerEffect,
    type TriggerEffectKind
  } from '$lib/model/trigger-effects';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';
  import { openDialog } from './dialogs/dialogs';
  import PanelSource from './PanelSource.svelte';
  import { getPadWrites, type Side } from './pad-writes.svelte';

  let {
    controller,
    side: given,
    choose = false
  }: {
    controller: Controller;
    /** The trigger it sets, or with `choose`, the one it starts on. */
    side: Side;
    /** On a phone, one test for both triggers, chosen by segments. */
    choose?: boolean;
  } = $props();

  const writes = getPadWrites();
  const id = $props.id();

  const info = $derived(controller.info);
  const support = $derived(writes.support(info, 'triggers'));
  /** The trigger the segments chose, on a phone. */
  let chosen = $state<Side | undefined>();
  const side = $derived(chosen ?? given);
  const same = $derived(writes.same(info.id));
  const effect = $derived<TriggerEffect>(writes.of(info.id)[side] ?? DEFAULT_EFFECTS.off);

  const percent = new Intl.NumberFormat(getLocale(), { style: 'percent' });
  const whole = new Intl.NumberFormat(getLocale(), { useGrouping: false });

  const NAMES: Record<TriggerEffectKind, () => string> = {
    off: m.effect_off,
    feedback: m.effect_feedback,
    weapon: m.effect_weapon,
    vibration: m.effect_vibration,
    slope: m.effect_slope,
    'multi-feedback': m.effect_multi_feedback,
    'multi-vibration': m.effect_multi_vibration,
    bow: m.effect_bow,
    galloping: m.effect_galloping,
    machine: m.effect_machine
  };

  const SETTING_NAMES: Record<string, () => string> = {
    position: m.effect_setting_position,
    start: m.effect_setting_start,
    end: m.effect_setting_end,
    strength: m.effect_setting_strength,
    amplitude: m.effect_setting_amplitude,
    frequency: m.effect_setting_frequency,
    startStrength: m.effect_setting_start_strength,
    endStrength: m.effect_setting_end_strength,
    snap: m.effect_setting_snap,
    firstFoot: m.effect_setting_first_foot,
    secondFoot: m.effect_setting_second_foot,
    amplitudeA: m.effect_setting_amplitude_a,
    amplitudeB: m.effect_setting_amplitude_b,
    period: m.effect_setting_period
  };

  /** A setting's value as the test shows it: a position as its share of the travel. */
  function shown(setting: EffectSetting, value: number): string {
    switch (setting.unit) {
      case 'position':
        return percent.format(value / 10);
      case 'hertz':
        return m.effect_hertz({ hz: whole.format(value) });
      case 'tenths':
        return m.effect_seconds({ s: (value / 10).toLocaleString(getLocale()) });
      default:
        return whole.format(value);
    }
  }

  /** Sets the effect, after the Bluetooth Sony warning where the write would switch the pad. */
  function set(next: TriggerEffect): void {
    if (writes.ask(info, 'triggers', () => writes.setEffect(info, side, next))) {
      openDialog('switch', info.id);
    }
  }

  function pickSide(next: Side | 'both'): void {
    if (next === 'both') {
      sameOnBoth(true);
      return;
    }
    if (same) writes.setSame(info.id, false);
    chosen = next;
  }

  /** "Same on both": the other trigger takes this one's effect as it turns on. */
  function sameOnBoth(on: boolean): void {
    writes.setSame(info.id, on);
    if (on && effect.kind !== 'off') set(effect);
  }

  const value = (key: string) => (effect as unknown as Record<string, number>)[key];
  const zones = $derived(
    effect.kind === 'multi-feedback'
      ? effect.strengths
      : effect.kind === 'multi-vibration'
        ? effect.amplitudes
        : undefined
  );

  // Closed, or another pad chosen, which closes it for this one: its trigger goes back to off.
  onDestroy(() => writes.putBackTriggers(info.id));
</script>

{#if support === 'none'}
  <PanelSource {info} sets="triggers" />
{:else}
  <div class="trigger-test" data-trigger-test={side}>
    {#if choose}
      <div class="segments" role="group" aria-label={m.effect_trigger()}>
        {#each [['left', 'L2'], ['right', 'R2'], ['both', m.effect_both()]] as const as [key, label] (key)}
          <button
            type="button"
            aria-pressed={key === 'both' ? same : !same && side === key}
            onclick={() => pickSide(key)}>{label}</button
          >
        {/each}
      </div>
    {/if}
    <label class="field">
      <span>{m.effect()}</span>
      <select
        value={effect.kind}
        onchange={(event) => set(DEFAULT_EFFECTS[event.currentTarget.value as TriggerEffectKind])}
      >
        {#each TRIGGER_EFFECTS as kind (kind)}
          <option value={kind}>{NAMES[kind]()}</option>
        {/each}
      </select>
    </label>
    {#each EFFECT_SETTINGS[effect.kind] as setting (setting.key)}
      <label class="field slider">
        <span class="name">{SETTING_NAMES[setting.key]()}</span>
        <span class="num">{shown(setting, value(setting.key))}</span>
        <input
          type="range"
          min={setting.min}
          max={setting.max}
          step="1"
          value={value(setting.key)}
          oninput={(event) =>
            set(withSetting(effect, setting.key, event.currentTarget.valueAsNumber))}
        />
      </label>
    {/each}
    {#if zones}
      <div class="zones" role="group" aria-labelledby="{id}-zones">
        <span id="{id}-zones" class="name">{m.effect_zones()}</span>
        {#each zones as level, zone (zone)}
          <input
            type="range"
            min="0"
            max="8"
            step="1"
            value={level}
            aria-label={m.effect_zone({ from: percent.format(zone / 10) })}
            oninput={(event) => set(withZone(effect, zone, event.currentTarget.valueAsNumber))}
          />
        {/each}
      </div>
    {/if}
    {#if !choose}
      <label class="same">
        <input
          type="checkbox"
          checked={same}
          onchange={(event) => sameOnBoth(event.currentTarget.checked)}
        />
        {m.effect_same()}
      </label>
    {/if}
    <p class="said" role="status">{writes.failed === info.id ? m.effect_failed() : ''}</p>
  </div>
{/if}

<style>
  @layer components {
    .trigger-test {
      display: grid;
      gap: 8px;
      min-inline-size: 0;
      font-size: 12px;
    }

    .segments {
      display: flex;
    }

    .segments button {
      flex: 1;
      min-block-size: 28px;
      padding-inline: 8px;
      font-size: 12px;
    }

    .segments button[aria-pressed='true'] {
      background: var(--accent-soft);
      color: var(--accent-text);
    }

    .field {
      display: grid;
      gap: 4px;
    }

    .field span,
    .name {
      color: var(--text-muted);
    }

    select {
      min-inline-size: 0;
      min-block-size: 28px;
      font-size: 12px;
    }

    .slider {
      grid-template-columns: 1fr auto;
    }

    .slider input {
      grid-column: 1 / -1;
      inline-size: 100%;
    }

    .num {
      color: var(--text);
    }

    /* Ten zone sliders standing side by side, the travel's start on the left. Standing, a
       slider's inline size is its height and its block size its width. */
    .zones {
      display: grid;
      grid-template-columns: repeat(10, minmax(0, 1fr));
      direction: ltr;
    }

    .zones .name {
      grid-column: 1 / -1;
    }

    .zones input {
      inline-size: 4.5rem;
      block-size: 100%;
      min-block-size: 0;
      margin: 0;
      writing-mode: vertical-lr;
      direction: rtl;
    }

    .same {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .said {
      margin: 0;
      color: var(--text-muted);
    }
  }
</style>
