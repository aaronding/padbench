<!--
  The motor test on Nintendo's stage (docs/plan.md, The stage): a card for one of a Switch Pro
  Controller's actuators, in the stick circles' place under the drawing, headed Left or Right,
  which screen readers reach as a group named so; or on a phone, one panel for both, with Left,
  Right and Both as segments, Both playing the two at once. Its frequency, along the steps the pad
  takes (switchpro-rumble.ts), and its strength, as sliders that play as they move while its Play
  is pressed, the tone held, asked for again every half second, until Play is pressed again; and
  Sweep, which plays it alone from its lowest frequency to its highest in four seconds at the
  strength set, the frequency shown as it climbs, then asks whether the player felt it rise, and
  keeps the answer for the test details. One actuator plays at a time, the other resting, so each
  is felt alone. Nothing plays until the player asks, and the test stops as it closes, which it
  also does as another pad is chosen, and as the page is hidden. The phone's panel says so where
  the source reading the pad cannot play tones yet, and that the pad did not take one; for the
  cards, the stage says each once for both.
-->
<script lang="ts">
  import { onDestroy } from 'svelte';
  import type { Controller } from '$lib/input/controllers.svelte';
  import type { ToneSide } from '$lib/input/hid/formats';
  import { FREQUENCIES } from '$lib/input/hid/switchpro-rumble';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';
  import PanelSource from './PanelSource.svelte';
  import { getPadWrites, TONE_HOLD_MS, type Side } from './pad-writes.svelte';

  let {
    controller,
    side: given,
    choose = false
  }: {
    controller: Controller;
    /** The actuator it plays, or with `choose`, the one it starts on. */
    side: Side;
    /** On a phone, one test for both actuators, chosen by segments. */
    choose?: boolean;
  } = $props();

  const writes = getPadWrites();
  const id = $props.id();

  const info = $derived(controller.info);
  const support = $derived(writes.support(info, 'tones'));
  /** The actuator the segments chose, on a phone. */
  let chosen = $state<ToneSide | undefined>();
  const side = $derived<ToneSide>(chosen ?? given);

  /** How long a sweep takes, and how often it moves on. */
  const SWEEP_MS = 4000;
  const SWEEP_STEP_MS = 50;
  /** How long before a held tone runs out it is asked for again. */
  const AGAIN_MS = TONE_HOLD_MS / 2;
  /** Where the sliders start: 160 Hz, the low band's rest, and half the strength. */
  const START = FREQUENCIES.indexOf(160);

  let step = $state(START);
  let strength = $state(50);
  /** Whether a sweep plays, how far it has climbed, and whether it asks if the player felt it. */
  let sweeping = $state(false);
  let asking = $state(false);
  /** Counts sweeps started, so one cut short stops where it is. */
  let run = 0;

  const hz = $derived(FREQUENCIES[step]);
  const amplitude = $derived(strength * 10);
  const playing = $derived(
    writes.playing?.device === info.id && writes.playing.side === side && !sweeping
  );
  const percent = new Intl.NumberFormat(getLocale(), { style: 'percent' });
  const whole = new Intl.NumberFormat(getLocale(), { useGrouping: false });
  const hertz = (value: number) => m.effect_hertz({ hz: whole.format(value) });

  const NAMES: Record<ToneSide, () => string> = {
    left: m.motors_left,
    right: m.motors_right,
    both: m.motors_both
  };
  const segments: ToneSide[] = ['left', 'right', 'both'];

  /** Plays its tone now, at the sliders' settings, or stops it. */
  function play(): void {
    if (playing) writes.stopTone(info.id);
    else writes.tone(info, side, hz, amplitude);
  }

  /** A slider moved: the tone follows it while it plays. */
  function moved(): void {
    if (playing) writes.tone(info, side, hz, amplitude);
  }

  // While it plays, the tone is asked for again before it runs out.
  $effect(() => {
    if (!playing) return;
    const again = setInterval(() => writes.tone(info, side, hz, amplitude), AGAIN_MS);
    return () => clearInterval(again);
  });

  async function sweep(): Promise<void> {
    const mine = ++run;
    sweeping = true;
    asking = false;
    const start = performance.now();
    for (;;) {
      const done = Math.min(1, (performance.now() - start) / SWEEP_MS);
      step = Math.round(done * (FREQUENCIES.length - 1));
      writes.tone(info, side, FREQUENCIES[step], amplitude);
      if (done >= 1) break;
      await new Promise((resolve) => setTimeout(resolve, SWEEP_STEP_MS));
      if (run !== mine) return;
      // Another actuator played meanwhile, which takes the pad: one plays at a time.
      if (writes.playing?.device !== info.id || writes.playing.side !== side) {
        sweeping = false;
        return;
      }
    }
    writes.stopTone(info.id);
    sweeping = false;
    asking = true;
  }

  function answer(rose: boolean): void {
    writes.felt(info.id, side, rose);
    asking = false;
  }

  /** Chooses the actuator on a phone, which stops what the other played. */
  function pick(next: ToneSide): void {
    if (next === side) return;
    stop();
    asking = false;
    chosen = next;
  }

  function stop(): void {
    run++;
    sweeping = false;
    writes.stopTone(info.id);
  }

  // Hidden, the page stops every tone; a sweep going on stops with it.
  $effect(() => {
    const hidden = () => {
      if (document.visibilityState === 'hidden') stop();
    };
    document.addEventListener('visibilitychange', hidden);
    return () => document.removeEventListener('visibilitychange', hidden);
  });

  onDestroy(stop);

  const answered = $derived(writes.sweeps(info.id)[side]);
</script>

{#snippet controls()}
  <label class="field">
    <span>{m.motors_frequency()}</span>
    <input
      type="range"
      min="0"
      max={FREQUENCIES.length - 1}
      step="1"
      bind:value={step}
      aria-valuetext={hertz(hz)}
      disabled={sweeping}
      oninput={moved}
    />
    <output class="num" data-frequency>{hertz(hz)}</output>
  </label>
  <label class="field">
    <span>{m.motors_strength()}</span>
    <input
      type="range"
      min="0"
      max="100"
      step="5"
      bind:value={strength}
      aria-valuetext={percent.format(strength / 100)}
      disabled={sweeping}
      oninput={moved}
    />
    <output class="num">{percent.format(strength / 100)}</output>
  </label>
  <div class="actions">
    <button type="button" aria-pressed={playing} disabled={sweeping} onclick={play} data-play
      >{m.motors_play()}</button
    >
    <button type="button" disabled={sweeping} onclick={() => void sweep()} data-sweep
      >{m.motors_sweep()}</button
    >
  </div>
  <p class="said" role="status" data-motor-test={sweeping ? 'sweep' : asking ? 'ask' : ''}>
    {#if sweeping}
      {m.motors_sweeping({ hz: hertz(hz) })}
    {:else if asking}
      {m.motors_ask_sweep()}
    {:else if choose && writes.failedOn(info.id, 'tones')}
      {m.motors_failed()}
    {/if}
  </p>
  {#if asking}
    <div class="actions">
      <button type="button" onclick={() => answer(true)}>{m.light_yes()}</button>
      <button type="button" onclick={() => answer(false)}>{m.light_no()}</button>
    </div>
  {:else if answered !== undefined}
    <p class="answer" data-answer="sweep">{answered ? m.motors_rose() : m.motors_not_rose()}</p>
  {/if}
{/snippet}

{#if choose}
  <section class="motor-test card cut" aria-labelledby="{id}-heading" data-motor-test-panel>
    <h3 id="{id}-heading">{m.toolbar_motors()}</h3>
    {#if support === 'none'}
      <PanelSource sets="tones" />
    {:else}
      <div class="segments" role="group" aria-label={m.motors_side()}>
        {#each segments as key (key)}
          <button type="button" aria-pressed={side === key} onclick={() => pick(key)}
            >{NAMES[key]()}</button
          >
        {/each}
      </div>
      {@render controls()}
    {/if}
  </section>
{:else}
  <section
    class="motor-test card cut"
    role="group"
    aria-labelledby="{id}-heading"
    data-motor-card={side}
  >
    <h3 id="{id}-heading">{NAMES[side]()}</h3>
    {#if support === 'none'}
      <PanelSource sets="tones" />
    {:else}
      {@render controls()}
    {/if}
  </section>
{/if}

<style>
  @layer components {
    .motor-test {
      display: grid;
      align-content: start;
      gap: 8px;
      min-inline-size: 0;
      font-size: 12px;
    }

    /* A card in the stage's style, as the light panel and the trigger test are. */
    .card {
      --c: 9px;
      --cut-fill: var(--surface);
      --cut-line: var(--border-subtle);
      padding: 10px 12px;
    }

    h3 {
      margin: 0;
      font-size: 11px;
      font-weight: 650;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--text-muted);
    }

    .field {
      display: grid;
      grid-template-columns: 1fr auto;
      align-items: center;
      gap: 2px 8px;
      line-height: 1.25;
    }

    .field span {
      grid-column: 1 / -1;
      color: var(--text-muted);
    }

    .field input {
      min-inline-size: 0;
    }

    output {
      min-inline-size: 5.5em;
      text-align: end;
    }

    .actions,
    .segments {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .actions button {
      min-block-size: 28px;
      padding-inline: 10px;
      font-size: 12px;
    }

    /* Play, while its tone plays: bordered and filled, not only coloured, as an icon button that
       is on. */
    .actions button[aria-pressed='true'] {
      border-color: var(--accent);
      box-shadow: inset 0 0 0 1px var(--accent);
      background: var(--accent-soft);
      font-weight: 700;
    }

    .segments {
      flex-wrap: nowrap;
      gap: 0;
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

    .said,
    .answer {
      margin: 0;
      min-block-size: 1lh;
      color: var(--text-muted);
    }

    /* Empty, it takes no room, and stays in the accessibility tree, so what it says later is
       heard. */
    .said:empty {
      position: absolute;
    }

    @media (forced-colors: active) {
      .actions button[aria-pressed='true'],
      .segments button[aria-pressed='true'] {
        forced-color-adjust: none;
        border-color: Highlight;
        background: Highlight;
        color: HighlightText;
      }
    }
  }
</style>
