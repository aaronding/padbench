<!--
  The trigger test on the PlayStation stage (docs/plan.md, Trigger test, and The stage): a card for
  one of a DualSense's triggers, in the stick circles' place under the drawing, headed by its
  label, which screen readers reach as a group named so; or on a phone, one panel for both, with
  the two triggers, named by the pad's labels, and Both as segments. Sony's effects in a dropdown,
  the chosen one's settings as sliders that write as they move, in as many columns as the card has
  room for, positions shown as shares of the travel and strengths as levels over their scale, and
  ten zone sliders for the multi-position effects. R2's card has "Same as L2": while it is on, R2
  follows L2, whose settings write both. Nothing is written until the player picks an effect, a
  Bluetooth pad in its reduced mode only after the warning; the test sets its trigger back to off
  as it closes, which it also does as another pad is chosen (pad-writes.svelte.ts). The phone's
  panel says what can set the effects where nothing here can yet, and that the pad did not take a
  write; for the cards, the stage says each once for both.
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
    labels,
    choose = false
  }: {
    controller: Controller;
    /** The trigger it sets, or with `choose`, the one it starts on. */
    side: Side;
    /** The triggers' labels, as the pad's labels name them: the card's heading, and L2's for
     * "Same as L2". */
    labels: Record<Side, string>;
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
  /** R2's card while it follows L2, whose settings write both. */
  const following = $derived(!choose && side === 'right' && same);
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

  /** A setting's value as the test shows it: a position as its share of the travel, a level over
   * its scale. */
  function shown(setting: EffectSetting, value: number): string {
    switch (setting.unit) {
      case 'position':
        return percent.format(value / 10);
      case 'level':
        return m.effect_level({ level: whole.format(value), max: whole.format(setting.max) });
      case 'hertz':
        return m.effect_hertz({ hz: whole.format(value) });
      case 'tenths':
        return m.effect_seconds({ s: (value / 10).toLocaleString(getLocale()) });
      default:
        return whole.format(value);
    }
  }

  /** Sets an effect on a trigger, this one unless given, after the Bluetooth Sony warning where
   * the write would switch the pad. */
  function set(next: TriggerEffect, on: Side = side): void {
    if (writes.ask(info, 'triggers', () => writes.setEffect(info, on, next))) {
      openDialog('switch', info.id);
    }
  }

  /** On a phone, the segments: the two triggers, named as the pad's labels name them, then Both. */
  const segments = $derived([
    ['left', labels.left || 'L2'],
    ['right', labels.right || 'R2'],
    ['both', m.effect_both()]
  ] as const);

  function pickSide(next: Side | 'both'): void {
    if (next === 'both') {
      sameOnBoth(true);
      return;
    }
    if (same) writes.setSame(info.id, false);
    chosen = next;
  }

  /** On a phone, Both: the other trigger takes the shown one's effect as it turns on, Off too
   * where only the other had one; nothing is written where neither has one yet. */
  function sameOnBoth(on: boolean): void {
    writes.setSame(info.id, on);
    if (!on) return;
    const { left, right } = writes.of(info.id);
    if (left || right) set(effect);
  }

  /** "Same as L2": R2 takes L2's effect at once, or both go off where only R2 had one; nothing is
   * written where neither has one yet. */
  function follow(on: boolean): void {
    writes.setSame(info.id, on);
    if (!on) return;
    const { left, right } = writes.of(info.id);
    if (left || right) set(left ?? DEFAULT_EFFECTS.off, 'left');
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

{#snippet effectField()}
  <label class="field effect">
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
{/snippet}

{#snippet settings()}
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
{/snippet}

{#if choose}
  {#if support === 'none'}
    <PanelSource {info} sets="triggers" />
  {:else}
    <div class="trigger-test" data-trigger-test={side}>
      <div class="segments" role="group" aria-label={m.effect_trigger()}>
        {#each segments as [key, label] (key)}
          <button
            type="button"
            aria-pressed={key === 'both' ? same : !same && side === key}
            onclick={() => pickSide(key)}>{label}</button
          >
        {/each}
      </div>
      {@render effectField()}
      {@render settings()}
      <!-- A write the pad did not take, there for screen readers from the start, so it is said as
           it changes. -->
      <p class="said" role="status">
        {writes.failedOn(info.id, 'triggers') ? m.effect_failed() : ''}
      </p>
    </div>
  {/if}
{:else}
  <section
    class="trigger-test card cut"
    role="group"
    aria-labelledby="{id}-heading"
    data-trigger-test={side}
  >
    <div class="top">
      <h3 id="{id}-heading">{labels[side]}</h3>
      {#if side === 'right' && support !== 'none'}
        <label class="same">
          <input
            type="checkbox"
            checked={same}
            onchange={(event) => follow(event.currentTarget.checked)}
          />
          {m.effect_same_as({ trigger: labels.left })}
        </label>
      {/if}
    </div>
    {#if support === 'none'}
      <PanelSource {info} sets="triggers" />
    {:else if following}
      <p class="follows">{m.effect_follows({ trigger: labels.left })}</p>
    {:else}
      {@render effectField()}
      {#if EFFECT_SETTINGS[effect.kind].length > 0 || zones}
        <div class="settings">{@render settings()}</div>
      {/if}
    {/if}
  </section>
{/if}

<style>
  @layer components {
    .trigger-test {
      display: grid;
      gap: 8px;
      min-inline-size: 0;
      font-size: 12px;
    }

    /* A card in the stage's style, as the light panel is, its settings in as many columns as it
       has room for. */
    .card {
      --c: 9px;
      --cut-fill: var(--surface);
      --cut-line: var(--border-subtle);
      align-content: start;
      padding: 10px 12px;
    }

    .top {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 4px 12px;
      min-block-size: 20px;
    }

    h3 {
      margin: 0;
      font-size: 11px;
      font-weight: 650;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--text-muted);
    }

    .settings {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(7rem, 1fr));
      align-items: end;
      gap: 6px 16px;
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
      gap: 2px;
      line-height: 1.25;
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

    /* In a card, the dropdown beside its label, or under it where the card has no room, and as
       wide as its longest effect, so no name is cut short. */
    .card .effect {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px 8px;
    }

    .card .effect select {
      flex: 0 1 auto;
    }

    .slider {
      grid-template-columns: 1fr auto;
      column-gap: 8px;
    }

    .slider input {
      grid-column: 1 / -1;
      inline-size: 100%;
      margin: 0;
    }

    .num {
      color: var(--text);
    }

    /* Ten zone sliders standing side by side, the travel's start on the left, across the card.
       Standing, a slider's inline size is its height and its block size its width. */
    .zones {
      display: grid;
      grid-template-columns: repeat(10, minmax(0, 1fr));
      grid-column: 1 / -1;
      justify-items: center;
      direction: ltr;
    }

    .zones .name {
      grid-column: 1 / -1;
      justify-self: start;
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

    .same input {
      margin: 0;
    }

    .follows {
      margin: 0;
      color: var(--text-muted);
      text-wrap: pretty;
    }

    .said {
      margin: 0;
      color: var(--text-muted);
    }

    /* With nothing to say, it takes no room and adds no gap, but stays for screen readers. */
    .said:empty {
      position: absolute;
      inset-block-start: 0;
      inline-size: 1px;
      block-size: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  }
</style>
