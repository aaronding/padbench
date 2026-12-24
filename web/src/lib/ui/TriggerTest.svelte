<!--
  The trigger test on the PlayStation stage (docs/plan.md, Trigger test, and The stage): one card,
  Triggers, among the stage's cards, with a part for each of a DualSense's triggers, headed by its
  label, which screen readers reach as a group named so: L2 and R2 side by side with a line between
  them where the card is wide, L2 on the left whatever the page's direction, as on the pad, or one
  over the other where it is narrow. Each has Sony's effects in a dropdown and the chosen one's
  settings as sliders that write as they move, in as many columns as its part has room for,
  positions shown as shares of the travel and strengths as levels over their scale, and ten zone
  sliders for the multi-position effects. R2's has "Same as L2": while it is on, R2 follows L2,
  whose settings write both. Nothing is written until the player picks an effect, a Bluetooth pad
  in its reduced mode only after the warning; the test sets the triggers back to off as it closes,
  which it also does as another pad is chosen (pad-writes.svelte.ts). Where the source reading the
  pad cannot set the effects yet, the card says so; under the parts, that the pad did not take a
  write.
-->
<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import type { Controller } from '$lib/input/controllers.svelte';
  import { EXPLAINED } from '$lib/help/explain';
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
  import Explain from './Explain.svelte';
  import PanelSource from './PanelSource.svelte';
  import { getPadWrites, type Side } from './pad-writes.svelte';

  let {
    controller,
    labels
  }: {
    controller: Controller;
    /** The triggers' labels, as the pad's labels name them: each part's heading, and L2's for
     * "Same as L2". */
    labels: Record<Side, string>;
  } = $props();

  const writes = getPadWrites();
  const id = $props.id();

  const info = $derived(controller.info);
  /** The reading the card sets the pad through, by which it puts back what it set as it closes.
   * The stage keys the card by the pad, so this follows a new reading of the pad that takes the
   * place of one gone silent (see Controllers.disconnected), kept as it changes rather than read
   * as the card closes: reading the pad as the stage takes it away would run again what derives
   * from it (see Controllers.#remove). */
  let device = untrack(() => controller.info.id);
  $effect.pre(() => {
    device = info.id;
  });
  const support = $derived(writes.support(info, 'triggers'));
  const same = $derived(writes.same(info.id));
  const SIDES: readonly Side[] = ['left', 'right'];

  /** A trigger's effect, as the test last set it, or Off. */
  const effectOf = (side: Side): TriggerEffect => writes.of(info.id)[side] ?? DEFAULT_EFFECTS.off;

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

  /** Sets an effect on a trigger, after the Bluetooth Sony warning where the write would switch
   * the pad. */
  function set(side: Side, next: TriggerEffect): void {
    if (writes.ask(info, 'triggers', () => writes.setEffect(info, side, next))) {
      openDialog('switch', info.id);
    }
  }

  /** "Same as L2": R2 takes L2's effect at once, or both go off where only R2 had one; nothing is
   * written where neither has one yet. */
  function follow(on: boolean): void {
    writes.setSame(info.id, on);
    if (!on) return;
    const { left, right } = writes.of(info.id);
    if (left || right) set('left', left ?? DEFAULT_EFFECTS.off);
  }

  const value = (effect: TriggerEffect, key: string) =>
    (effect as unknown as Record<string, number>)[key];
  const zonesOf = (effect: TriggerEffect) =>
    effect.kind === 'multi-feedback'
      ? effect.strengths
      : effect.kind === 'multi-vibration'
        ? effect.amplitudes
        : undefined;

  /** What the pad did not take. */
  const failed = $derived(writes.failedOn(info.id, 'triggers') ? m.effect_failed() : '');
  const hasActiveEffect = $derived(
    effectOf('left').kind !== 'off' || effectOf('right').kind !== 'off'
  );

  function resetEffects(): void {
    writes.setSame(info.id, false);
    writes.putBackTriggers(info.id);
  }

  // Closed, or another pad chosen, which closes it for this one: its triggers go back to off.
  onDestroy(() => writes.putBackTriggers(device));
</script>

{#snippet part(side: Side)}
  {@const effect = effectOf(side)}
  {@const zones = zonesOf(effect)}
  <div class="part" role="group" aria-labelledby="{id}-{side}" data-trigger-test={side}>
    <div class="top">
      <h4 id="{id}-{side}">{labels[side]}</h4>
      {#if side === 'right'}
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
    {#if side === 'right' && same}
      <p class="follows">{m.effect_follows({ trigger: labels.left })}</p>
    {:else}
      <label class="effect">
        <span>{m.effect()}</span>
        <select
          value={effect.kind}
          onchange={(event) =>
            set(side, DEFAULT_EFFECTS[event.currentTarget.value as TriggerEffectKind])}
        >
          {#each TRIGGER_EFFECTS as kind (kind)}
            <option value={kind}>{NAMES[kind]()}</option>
          {/each}
        </select>
      </label>
      {#if EFFECT_SETTINGS[effect.kind].length > 0 || zones}
        <div class="settings">
          {#each EFFECT_SETTINGS[effect.kind] as setting (setting.key)}
            <label class="slider">
              <span class="name">{SETTING_NAMES[setting.key]()}</span>
              <span class="num">{shown(setting, value(effect, setting.key))}</span>
              <input
                type="range"
                min={setting.min}
                max={setting.max}
                step="1"
                value={value(effect, setting.key)}
                oninput={(event) =>
                  set(side, withSetting(effect, setting.key, event.currentTarget.valueAsNumber))}
              />
            </label>
          {/each}
          {#if zones}
            <div class="zones" role="group" aria-labelledby="{id}-{side}-zones">
              <span id="{id}-{side}-zones" class="name">{m.effect_zones()}</span>
              {#each zones as level, zone (zone)}
                <input
                  type="range"
                  min="0"
                  max="8"
                  step="1"
                  value={level}
                  aria-label={m.effect_zone({ from: percent.format(zone / 10) })}
                  oninput={(event) =>
                    set(side, withZone(effect, zone, event.currentTarget.valueAsNumber))}
                />
              {/each}
            </div>
          {/if}
        </div>
      {/if}
    {/if}
  </div>
{/snippet}

<section class="trigger-test cut" aria-labelledby="{id}-title" data-trigger-card>
  <div class="head">
    <h3 id="{id}-title">{m.toolbar_triggers()}</h3>
    <Explain explanation={EXPLAINED.triggers} />
    {#if support !== 'none' && hasActiveEffect}
      <button type="button" class="link reset" onclick={resetEffects}>
        {m.sticks_reset()}
      </button>
    {/if}
  </div>
  {#if support === 'none'}
    <PanelSource sets="triggers" {info} />
  {:else}
    <!-- Each trigger's part in the order the pad has them, a line between the two. -->
    <div class="parts">
      {#each SIDES as side, i (side)}
        {#if i > 0}<div class="rule" aria-hidden="true"></div>{/if}
        {@render part(side)}
      {/each}
    </div>
    <!-- A write the pad did not take, there for screen readers from the start, so it is said as it
         changes. -->
    <p class="said" role="status">{failed}</p>
  {/if}
</section>

<style>
  @layer components {
    /* A card as the stage's others are, cut as they are (see components.css). */
    .trigger-test {
      container-type: inline-size;
      --c: 12px;
      --cut-fill: var(--surface);
      --cut-line: var(--border-subtle);
      --cut-notch: var(--accent);
      position: relative;
      display: grid;
      align-content: start;
      gap: 8px;
      min-inline-size: 0;
      padding-block: 8px 10px;
      padding-inline: 12px;
      font-size: 12px;
    }

    .head {
      display: flex;
      align-items: center;
      gap: 2px;
      min-block-size: 24px;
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

    .reset {
      margin-inline-start: auto;
    }

    .link {
      --cut-control: 0px;
      min-block-size: 24px;
      padding-block: 0;
      padding-inline: 4px;
      border: 0;
      background: none;
      color: var(--extra-text);
      font-size: 12px;
      font-weight: 600;
      text-decoration: underline;
      text-underline-offset: 2px;
    }

    .link:hover {
      background: none;
      text-decoration-thickness: 2px;
    }

    /* One part over the other, a line between them; side by side where the card is wide, L2 on
       the left whatever the page's direction, as on the pad, each part in the page's direction. */
    .parts {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 10px;
    }

    .rule {
      block-size: 1px;
      background: var(--border-subtle);
    }

    @container (width >= 28rem) {
      .parts {
        grid-template-columns: minmax(0, 1fr) 1px minmax(0, 1fr);
        gap: 12px;
        direction: ltr;
      }

      :global([dir='rtl']) .part {
        direction: rtl;
      }

      .rule {
        block-size: auto;
      }
    }

    .part {
      display: grid;
      align-content: start;
      gap: 8px;
      min-inline-size: 0;
    }

    .top {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 4px 12px;
      min-block-size: 20px;
    }

    h4 {
      margin: 0;
      font-size: 12px;
      font-weight: 650;
    }

    .settings {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(6.5rem, 1fr));
      align-items: end;
      gap: 6px 12px;
    }

    .name,
    .effect span {
      color: var(--text-muted);
    }

    /* The dropdown beside its label, or under it where the part has no room, and as wide as its
       longest effect, so no name is cut short. */
    .effect {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px 8px;
    }

    select {
      flex: 0 1 auto;
      min-inline-size: 0;
      min-block-size: 28px;
      font-size: 12px;
    }

    .slider {
      display: grid;
      grid-template-columns: 1fr auto;
      gap: 2px 8px;
      line-height: 1.25;
    }

    .slider input {
      grid-column: 1 / -1;
      inline-size: 100%;
      margin: 0;
    }

    .num {
      color: var(--text);
    }

    /* Ten zone sliders standing side by side, the travel's start on the left, across the part.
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
