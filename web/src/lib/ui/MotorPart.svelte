<!--
  One motor of the motor test (MotorTest.svelte): a side's grip motor, or on an Xbox pad its
  trigger's. Its strength, and where its source plays it as a tone, as a Switch Pro Controller's
  actuators and a DualSense's over USB, its frequency, along the steps the pad takes
  (switchpro-rumble.ts, haptics.ts), as sliders that play as they move while its Play is pressed,
  which plays the motor for four seconds, as long as a sweep, counted again from each move of a
  slider, asked for again every half second, unless Play is pressed again sooner. Through Chrome's
  Gamepad API, which plays a Nintendo pad's actuators each at a frequency of its own, it says so in
  the frequency's place. And Sweep, which plays it alone and climbs: a tone's frequency from its
  lowest to its highest in four seconds at the strength set, the frequency shown as it climbs, then
  asks whether the player felt it rise; or a motor's strength from nothing to full in four seconds,
  the strength shown as it climbs, while the player presses Felt it, or any of the pad's buttons,
  the moment they feel it, which stops it there, since a worn spinning motor starts late. The
  answers are kept for the test details. Playing it stops whatever else the test played on the pad,
  so each motor is felt alone. Nothing plays until the player asks, on a Bluetooth Sony pad in its
  reduced mode only after the warning, and it stops as the test closes and as the page is hidden. A
  motor its source cannot play says why in its place: a grip's that its source cannot play yet, and
  a trigger's, as trigger-motors.ts tells.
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
  import { hasWebHid } from './pad-source';
  import PanelSource from './PanelSource.svelte';
  import {
    getPadWrites,
    motorKey,
    TONE_HOLD_MS,
    type MotorPart,
    type SweepAnswer
  } from './pad-writes.svelte';
  import { noTriggers, type NoTriggers } from './trigger-motors';

  let {
    controller,
    side,
    part = 'grip',
    heading
  }: {
    controller: Controller;
    /** The side it plays, or both. */
    side: ToneSide;
    part?: MotorPart;
    /** Its name, where its card holds another motor beside it. */
    heading?: string;
  } = $props();

  const writes = getPadWrites();
  const id = $props.id();

  const info = $derived(controller.info);
  /** Whether its source plays it as a tone, at a frequency, or by its strength alone; and whether
   * it can play it at all, and must warn first. */
  const tones = $derived(part === 'grip' && writes.motors(info).tones);
  const support = $derived(
    part === 'grip' ? writes.motors(info).support : writes.support(info, 'triggerRumble')
  );
  /** Whether the page runs on Windows, which drives an Xbox pad's trigger motors only by cable,
   * and why a trigger's motor cannot run here, where it cannot. */
  const windows = typeof navigator !== 'undefined' && /Windows/.test(navigator.userAgent ?? '');
  const why = $derived(part === 'trigger' ? noTriggers(info, support, windows) : undefined);
  const WHY: Record<NoTriggers, () => string> = {
    bluetooth: m.motors_trigger_bluetooth,
    browser: m.motors_trigger_browser,
    press: m.motors_trigger_press
  };
  /** The frequencies its tones step through. */
  const steps = $derived(toneSteps(info));
  /** Where Chrome's Gamepad API plays a Nintendo pad's actuators, which it does by the dual
   * rumble, each at one frequency of its own, and the right at no more than a tenth of its
   * strength: what the part says of that, in place of a frequency. Only Chrome's kind of browser
   * has WebHID, so one with it plays them so. */
  const NINTENDO = 0x057e;
  const browserPlays = $derived(
    part === 'grip' &&
      !tones &&
      info.source === 'gamepad' &&
      info.vendor === NINTENDO &&
      hasWebHid()
  );
  const BROWSER: Record<ToneSide, () => string> = {
    left: m.motors_browser_left,
    right: m.motors_browser_right,
    both: m.motors_browser_both
  };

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
  /** Whether a sweep plays, how far a strength sweep has climbed, from 0 to 1, and the side a
   * frequency sweep asks about, whether the player felt it rise. */
  let sweeping = $state(false);
  let climbed = $state(0);
  let asked = $state<ToneSide | undefined>();
  const asking = $derived(asked === side);
  /** Counts sweeps started, so one cut short stops where it is. */
  let run = 0;
  /** Felt it, which takes focus as a strength sweep starts. */
  let feltButton = $state<HTMLButtonElement>();
  /** Counts the times the player set the motor playing, by Play or by a slider moved while it
   * plays, so Play's time counts from the latest. */
  let played = $state(0);

  const hz = $derived(steps[Math.min(step, steps.length - 1)]);
  const amplitude = $derived(strength * 10);
  /** Whether this motor is the one the test plays on the pad. */
  const mine = () =>
    writes.playing?.device === info.id &&
    writes.playing.side === side &&
    writes.playing.part === part;
  const playing = $derived(mine() && !sweeping);
  const percent = new Intl.NumberFormat(getLocale(), { style: 'percent' });
  const whole = new Intl.NumberFormat(getLocale(), { useGrouping: false });
  const hertz = (value: number) => m.effect_hertz({ hz: whole.format(value) });

  /** Plays the motor now: at the sliders' settings, or at `share` of its strength. */
  function sound(share = strength / 100): void {
    if (tones) writes.tone(info, side, hz, amplitude);
    else writes.motor(info, side, share, part);
  }

  /** Carries out a first write, after the Bluetooth Sony warning where it would switch the pad. */
  function ask(write: () => void): void {
    const what = tones ? 'tones' : part === 'trigger' ? 'triggerRumble' : 'rumble';
    if (writes.ask(info, what, write)) openDialog('switch', info.id);
  }

  /** Plays its motor now, at the sliders' settings, or stops it. */
  function play(): void {
    if (playing) writes.stop(info.id);
    else
      ask(() => {
        played++;
        sound();
      });
  }

  /** A slider moved: the motor follows it while it plays, its time counted from now. */
  function moved(): void {
    if (!playing) return;
    played++;
    sound();
  }

  // While it plays, the motor is asked for again before it runs out, until Play's time is up.
  $effect(() => {
    if (!playing) return;
    void played;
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
    const turn = ++run;
    sweeping = true;
    asked = undefined;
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
        writes.motor(info, side, climbed, part);
      }
      if (done >= 1) break;
      await new Promise((resolve) => setTimeout(resolve, SWEEP_STEP_MS));
      if (run !== turn) return;
      // Another motor played meanwhile, or another side was chosen, which takes the pad: one
      // plays at a time.
      if (!mine()) {
        sweeping = false;
        return;
      }
    }
    writes.stop(info.id);
    sweeping = false;
    if (tones) asked = side;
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
    writes.felt(info.id, motorKey(side, part), result);
    asked = undefined;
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

  const answered = $derived(writes.sweeps(info.id)[motorKey(side, part)]);
  /** What the latest sweep's answer says, in words. */
  const result = $derived.by(() => {
    if (!answered) return undefined;
    if ('rose' in answered) return answered.rose ? m.motors_rose() : m.motors_not_rose();
    return answered.feltAt === null
      ? m.motors_not_felt()
      : m.motors_felt_at({ strength: percent.format(answered.feltAt) });
  });
</script>

<div
  class="motor"
  role={heading ? 'group' : undefined}
  aria-labelledby={heading ? `${id}-heading` : undefined}
  data-motor-part={part}
>
  {#if heading}
    <h4 id="{id}-heading">{heading}</h4>
  {/if}
  {#if why}
    <p class="why" data-no-triggers={why}>{WHY[why]()}</p>
  {:else if support === 'none'}
    <PanelSource sets="motors" />
  {:else}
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
      {/if}
    </p>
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
  {/if}
</div>

<style>
  @layer components {
    .motor {
      display: grid;
      align-content: start;
      gap: 8px;
      min-inline-size: 0;
    }

    /* A trigger's motor under the grip's, set apart by a line. */
    .motor + :global(.motor) {
      padding-block-start: 8px;
      border-block-start: 1px solid var(--border-subtle);
    }

    h4 {
      margin: 0;
      font-size: 12px;
      font-weight: 650;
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

    .actions {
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

    .said,
    .answer,
    .why {
      margin: 0;
      min-block-size: 1lh;
      color: var(--text-muted);
    }

    .note {
      margin: 0;
      color: var(--text-muted);
      text-wrap: pretty;
    }

    .why {
      text-wrap: pretty;
    }

    /* Empty, it takes no room, and stays in the accessibility tree, so what it says later is
       heard. */
    .said:empty {
      position: absolute;
    }

    @media (forced-colors: active) {
      .actions button[aria-pressed='true'],
      .actions .felt {
        forced-color-adjust: none;
        border-color: Highlight;
        background: Highlight;
        color: HighlightText;
      }
    }
  }
</style>
