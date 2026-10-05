<!--
  The motor test the PlayStation and Nintendo stages share (docs/plan.md, The stage): a card for one
  side's motor, in the stick circles' place under the drawing, headed Left or Right, which screen
  readers reach as a group named so; or on a phone, one panel for both, with Left, Right and Both as
  segments, Both playing the two at once. Its strength, and where its source plays it as a tone, as
  a Switch Pro Controller's actuators and a DualSense's over USB, its frequency, along the steps the
  pad takes (switchpro-rumble.ts, haptics.ts), as sliders that play as they move while its Play is
  pressed, which plays the motor for four seconds, as long as a sweep, counted again from each move
  of a slider, asked for again every half second, unless Play is pressed again sooner. Through
  Chrome's Gamepad API, which plays a Nintendo pad's actuators each at a frequency of its own, the
  card says so in the frequency's place. And Sweep, which plays it alone and climbs: a tone's
  frequency from its lowest to its highest in four seconds at the strength set, the frequency shown
  as it climbs, then asks whether the player felt it rise; or a motor's strength from nothing to
  full in four seconds, the strength shown as it climbs, while the player presses Felt it, or any of
  the pad's buttons, the moment they feel it, which stops it there, since a worn spinning motor
  starts late. The answers are kept for the test details. One motor plays at a time, the other
  resting, so each is felt alone. Nothing plays until the player asks, on a Bluetooth Sony pad in
  its reduced mode only after the warning, and the test stops as it closes, which it also does as
  another pad is chosen, and as the page is hidden. The phone's panel says so where the source
  reading the pad cannot play its motors yet, that the pad did not take what played, and why a
  DualSense plays no frequencies; for the cards, the stage says each once for both.
-->
<script lang="ts">
  import { onDestroy, tick } from 'svelte';
  import type { Controller } from '$lib/input/controllers.svelte';
  import { toneSteps } from '$lib/input/haptics';
  import type { ToneSide } from '$lib/input/hid/formats';
  import { FREQUENCIES } from '$lib/input/hid/switchpro-rumble';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';
  import { openDialog } from './dialogs/dialogs';
  import FrequencyNote from './FrequencyNote.svelte';
  import { hasWebHid } from './pad-source';
  import PanelSource from './PanelSource.svelte';
  import { getPadWrites, TONE_HOLD_MS, type Side, type SweepAnswer } from './pad-writes.svelte';

  let {
    controller,
    side: given,
    choose = false
  }: {
    controller: Controller;
    /** The motor it plays, or with `choose`, the one it starts on. */
    side: Side;
    /** On a phone, one test for both motors, chosen by segments. */
    choose?: boolean;
  } = $props();

  const writes = getPadWrites();
  const id = $props.id();

  const info = $derived(controller.info);
  /** Whether its source plays the motor as a tone, at a frequency, or by its strength alone; and
   * whether it can play it at all, and must warn first. */
  const tones = $derived(writes.motors(info).tones);
  const support = $derived(writes.motors(info).support);
  /** The frequencies its tones step through. */
  const steps = $derived(toneSteps(info));
  /** The motor the segments chose, on a phone. */
  let chosen = $state<ToneSide | undefined>();
  const side = $derived<ToneSide>(chosen ?? given);

  /** How long a sweep takes, and how often it moves on. */
  const SWEEP_MS = 4000;
  const SWEEP_STEP_MS = 50;
  /** How long Play plays a motor, as long as a sweep, counted again from each move of a slider,
   * so a motor is never left playing. */
  const PLAY_MS = 4000;
  /** How long before a held motor runs out it is asked for again. */
  const AGAIN_MS = TONE_HOLD_MS / 2;
  /** Where the sliders start: 160 Hz, the Switch Pro Controller's low band's rest, at the same
   * step in every pad's frequencies, and half the strength. */
  const START = FREQUENCIES.indexOf(160);

  let step = $state(START);
  let strength = $state(50);
  /** Whether a sweep plays, how far a strength sweep has climbed, from 0 to 1, and whether a
   * frequency sweep asks if the player felt it rise. */
  let sweeping = $state(false);
  let climbed = $state(0);
  let asking = $state(false);
  /** Counts sweeps started, so one cut short stops where it is. */
  let run = 0;
  /** Felt it, which takes focus as a strength sweep starts. */
  let feltButton = $state<HTMLButtonElement>();
  /** Counts the times the player set the motor playing, by Play or by a slider moved while it
   * plays, so Play's time counts from the latest. */
  let asked = $state(0);

  const hz = $derived(steps[Math.min(step, steps.length - 1)]);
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

  /** Where Chrome's Gamepad API plays a Nintendo pad's actuators, which it does by the dual
   * rumble, each at one frequency of its own, and the right at no more than a tenth of its
   * strength: what the card says of that, in place of a frequency. Only Chrome's kind of browser
   * has WebHID, so one with it plays them so. */
  const NINTENDO = 0x057e;
  const browserPlays = $derived(
    !tones && info.source === 'gamepad' && info.vendor === NINTENDO && hasWebHid()
  );
  const BROWSER: Record<ToneSide, () => string> = {
    left: m.motors_browser_left,
    right: m.motors_browser_right,
    both: m.motors_browser_both
  };
  const segments: ToneSide[] = ['left', 'right', 'both'];

  /** Plays the motor now: at the sliders' settings, or at `share` of its strength. */
  function sound(share = strength / 100): void {
    if (tones) writes.tone(info, side, hz, amplitude);
    else writes.motor(info, side, share);
  }

  /** Carries out a first write, after the Bluetooth Sony warning where it would switch the pad. */
  function ask(write: () => void): void {
    if (writes.ask(info, tones ? 'tones' : 'rumble', write)) openDialog('switch', info.id);
  }

  /** Plays its motor now, at the sliders' settings, or stops it. */
  function play(): void {
    if (playing) writes.stop(info.id);
    else
      ask(() => {
        asked++;
        sound();
      });
  }

  /** A slider moved: the motor follows it while it plays, its time counted from now. */
  function moved(): void {
    if (!playing) return;
    asked++;
    sound();
  }

  // While it plays, the motor is asked for again before it runs out, until Play's time is up.
  $effect(() => {
    if (!playing) return;
    void asked;
    const again = setInterval(() => sound(), AGAIN_MS);
    const end = setTimeout(() => writes.stop(info.id), PLAY_MS);
    return () => {
      clearInterval(again);
      clearTimeout(end);
    };
  });

  /** The pad's buttons as last seen while a strength sweep climbs, so a press marks it, and one
   * held as the sweep started does not. */
  let held: boolean[] = [];

  async function sweep(): Promise<void> {
    const mine = ++run;
    sweeping = true;
    asking = false;
    held = [...controller.pressed];
    if (!tones) void tick().then(() => feltButton?.focus());
    const start = performance.now();
    for (;;) {
      const done = Math.min(1, (performance.now() - start) / SWEEP_MS);
      if (tones) {
        step = Math.round(done * (steps.length - 1));
        writes.tone(info, side, steps[step], amplitude);
      } else {
        // From its first step, since a strength of nothing stops it.
        climbed = Math.max(done, SWEEP_STEP_MS / SWEEP_MS);
        writes.motor(info, side, climbed);
      }
      if (done >= 1) break;
      await new Promise((resolve) => setTimeout(resolve, SWEEP_STEP_MS));
      if (run !== mine) return;
      // Another motor played meanwhile, which takes the pad: one plays at a time.
      if (writes.playing?.device !== info.id || writes.playing.side !== side) {
        sweeping = false;
        return;
      }
    }
    writes.stop(info.id);
    sweeping = false;
    if (tones) asking = true;
    else answer({ feltAt: null });
  }

  /** Felt it, or a press of the pad, while a strength sweep climbs: it stops there, and keeps the
   * strength it had. */
  function felt(): void {
    if (!sweeping || tones) return;
    run++;
    sweeping = false;
    writes.stop(info.id);
    answer({ feltAt: climbed });
  }

  // A press of any of the pad's buttons while a strength sweep climbs is the player feeling it.
  $effect(() => {
    if (!sweeping || tones) return;
    const pressed = controller.pressed;
    const now = pressed.map((down, i) => down && !held[i]);
    held = [...pressed];
    if (now.some(Boolean)) felt();
  });

  function answer(result: SweepAnswer): void {
    writes.felt(info.id, side, result);
    asking = false;
  }

  /** Chooses the motor on a phone, which stops what the other played. */
  function pick(next: ToneSide): void {
    if (next === side) return;
    stop();
    asking = false;
    chosen = next;
  }

  function stop(): void {
    run++;
    sweeping = false;
    writes.stop(info.id);
  }

  // Hidden, the page stops every motor; a sweep going on stops with it.
  $effect(() => {
    const hidden = () => {
      if (document.visibilityState === 'hidden') stop();
    };
    document.addEventListener('visibilitychange', hidden);
    return () => document.removeEventListener('visibilitychange', hidden);
  });

  onDestroy(stop);

  const answered = $derived(writes.sweeps(info.id)[side]);
  /** What the latest sweep's answer says, in words. */
  const result = $derived.by(() => {
    if (!answered) return undefined;
    if ('rose' in answered) return answered.rose ? m.motors_rose() : m.motors_not_rose();
    return answered.feltAt === null
      ? m.motors_not_felt()
      : m.motors_felt_at({ strength: percent.format(answered.feltAt) });
  });
  /** What the pad did not take, said in the phone's panel: a tone or a rumble. */
  const failed = $derived(writes.failedOn(info.id, tones ? 'tones' : 'motors'));
</script>

{#snippet controls()}
  {#if tones}
    <label class="field">
      <span>{m.motors_frequency()}</span>
      <input
        type="range"
        min="0"
        max={steps.length - 1}
        step="1"
        bind:value={step}
        aria-valuetext={hertz(hz)}
        disabled={sweeping}
        oninput={moved}
      />
      <output class="num" data-frequency>{hertz(hz)}</output>
    </label>
  {:else if browserPlays}
    <p class="note" data-browser-motor>{BROWSER[side]()}</p>
  {/if}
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
      data-strength
    />
    <output class="num">{percent.format(strength / 100)}</output>
  </label>
  <div class="actions">
    <button type="button" aria-pressed={playing} disabled={sweeping} onclick={play} data-play
      >{m.motors_play()}</button
    >
    <button type="button" disabled={sweeping} onclick={() => ask(() => void sweep())} data-sweep
      >{m.motors_sweep()}</button
    >
    {#if sweeping && !tones}
      <button type="button" class="felt" bind:this={feltButton} onclick={felt} data-felt
        >{m.motors_felt_it()}</button
      >
    {/if}
  </div>
  <p class="said" role="status" data-motor-test={sweeping ? 'sweep' : asking ? 'ask' : ''}>
    {#if sweeping && tones}
      {m.motors_sweeping({ hz: hertz(hz) })}
    {:else if sweeping}
      {m.motors_sweeping_strength({ strength: percent.format(climbed) })}
    {:else if asking}
      {m.motors_ask_sweep()}
    {:else if choose && failed}
      {tones ? m.motors_failed() : m.motors_rumble_failed()}
    {/if}
  </p>
  {#if choose}
    <FrequencyNote {controller} />
  {/if}
  {#if asking}
    <div class="actions">
      <button type="button" onclick={() => answer({ rose: true })}>{m.light_yes()}</button>
      <button type="button" onclick={() => answer({ rose: false })}>{m.light_no()}</button>
    </div>
  {:else if sweeping && !tones}
    <p class="answer">{m.motors_press_when_felt()}</p>
  {:else if result !== undefined}
    <p class="answer" data-answer="sweep">{result}</p>
  {/if}
{/snippet}

{#if choose}
  <section class="motor-test card cut" aria-labelledby="{id}-heading" data-motor-test-panel>
    <h3 id="{id}-heading">{m.vibrate()}</h3>
    {#if support === 'none'}
      <PanelSource sets="motors" />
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
      <PanelSource sets="motors" />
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

    /* Play, while its motor plays, and Felt it, while a sweep waits for it: bordered and filled,
       not only coloured, as an icon button that is on. */
    .actions button[aria-pressed='true'],
    .actions .felt {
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

    .note {
      margin: 0;
      color: var(--text-muted);
      text-wrap: pretty;
    }

    /* Empty, it takes no room, and stays in the accessibility tree, so what it says later is
       heard. */
    .said:empty {
      position: absolute;
    }

    @media (forced-colors: active) {
      .actions button[aria-pressed='true'],
      .actions .felt,
      .segments button[aria-pressed='true'] {
        forced-color-adjust: none;
        border-color: Highlight;
        background: Highlight;
        color: HighlightText;
      }
    }
  }
</style>
