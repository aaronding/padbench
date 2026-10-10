<!--
  The motor test the PlayStation, Nintendo and Xbox stages share (docs/plan.md, The stage): one
  card, Vibrate, among the stage's cards. Its strength, and where its source plays the grips' motors
  as tones, as a Switch Pro Controller's actuators and a DualSense's over USB, their frequency, along
  the steps the pad takes (switchpro-rumble.ts, haptics.ts), are sliders every motor shares; under
  them a row for each motor, each side's grip's, and on an Xbox pad, where `triggers` names them,
  each trigger's, by the pad's label, LT or RT. Play plays its motor for four seconds, counted again
  from each move of a slider, asked for again every half second, and reads Stop with the seconds
  left while it plays. Sweep plays it climbing in four seconds, a tone's frequency from its lowest
  to its highest at the strength set, the frequency slider following it, or a motor's strength from
  nothing to full, and shows the frequency or the strength it has reached. Pressed again, either
  stops. One motor plays at a time, the others resting, so each is felt alone. Nothing plays until
  the player asks, on a Bluetooth Sony pad in its reduced mode only after the warning, and it stops
  as the card closes, which it also does as another pad is chosen, and as the page is hidden. Where
  the source reading the pad can play none of its motors, the card says so instead; where it cannot
  play an Xbox pad's trigger motors, a line says why (trigger-motors.ts); and through Chrome's
  Gamepad API, which plays a Nintendo pad's actuators each at a frequency of its own, a line says
  so in the frequency's place; on a Switch 2 Pro Controller, whose actuators padbench plays by
  their strength alone, since how the pad sets their frequencies is not yet known, a line says that
  instead. Under the rows, that the pad did not take what played, and why a DualSense plays no
  frequencies (FrequencyNote.svelte).
-->
<script lang="ts">
  import { resolve } from '$app/paths';
  import type { Pathname } from '$app/types';
  import { onDestroy, untrack } from 'svelte';
  import type { Controller } from '$lib/input/controllers.svelte';
  import { toneSteps } from '$lib/input/haptics';
  import { FREQUENCIES } from '$lib/input/hid/switchpro-rumble';
  import { MOTORS_HELP } from '$lib/help/entries';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale, localizeHref } from '$lib/paraglide/runtime';
  import { openDialog } from './dialogs/dialogs';
  import FrequencyNote from './FrequencyNote.svelte';
  import Icon from './Icon.svelte';
  import { hasWebHid } from './pad-source';
  import PanelSource from './PanelSource.svelte';
  import { getPadWrites, TONE_HOLD_MS, type MotorPart, type Side } from './pad-writes.svelte';
  import type { NintendoPad } from './screen/nintendo';
  import { intoHelp } from './screen/window';
  import { noTriggers, type NoTriggers } from './trigger-motors';

  let {
    controller,
    triggers,
    nintendo
  }: {
    controller: Controller;
    /** On an Xbox pad, its triggers' labels, whose motors the test plays beside the grips'. */
    triggers?: Record<Side, string>;
    /** On Nintendo's stage, the pad it is for. */
    nintendo?: NintendoPad;
  } = $props();

  const writes = getPadWrites();
  const id = $props.id();
  const helpHref = resolve(localizeHref(MOTORS_HELP) as Pathname);

  const info = $derived(controller.info);
  /** The pad the card is open for, which the stage keys it by, so it never changes: the card stops
   * what it plays by this as it closes, without reading the pad as the stage takes it away (see
   * Controllers.disconnected). */
  const device = untrack(() => controller.info.id);
  /** Whether its source plays the grips' motors as tones, at a frequency, or by their strength
   * alone, and whether it can play them at all; and an Xbox pad's trigger motors'. */
  const tones = $derived(writes.motors(info).tones);
  const grips = $derived(writes.motors(info).support);
  const triggered = $derived(triggers ? writes.support(info, 'triggerRumble') : 'none');
  /** Whether the page runs on Windows, which drives an Xbox pad's trigger motors only by cable,
   * and why the trigger motors cannot run here, where they cannot. */
  const windows = typeof navigator !== 'undefined' && /Windows/.test(navigator.userAgent ?? '');
  const why = $derived(triggers ? noTriggers(info, triggered, windows) : undefined);
  const WHY: Record<NoTriggers, () => string> = {
    bluetooth: m.motors_trigger_bluetooth,
    browser: m.motors_trigger_browser,
    press: m.motors_trigger_press
  };
  /** Where Chrome's Gamepad API plays a Nintendo pad's actuators, which it does by the dual
   * rumble, each at one frequency of its own, and the right at no more than a tenth of its
   * strength: what the card says of that, in place of a frequency. Only Chrome's kind of browser
   * has WebHID, so one with it plays them so. */
  const NINTENDO = 0x057e;
  const browserPlays = $derived(
    !tones && info.source === 'gamepad' && info.vendor === NINTENDO && hasWebHid()
  );
  /** Whether it plays a Switch 2 Pro Controller's actuators, by their strength alone wherever it
   * plays them, which the card says in the frequency's place. */
  const strengthsAlone = $derived(!tones && nintendo === 'switch-2-pro');

  /** A motor the card plays: a side's grip's, or its trigger's, with its row's name. */
  interface Motor {
    key: string;
    side: Side;
    part: MotorPart;
    name: string;
  }
  const motors = $derived.by((): Motor[] => {
    const list: Motor[] = [];
    if (grips !== 'none') {
      list.push(
        {
          key: 'left',
          side: 'left',
          part: 'grip',
          name: triggers ? m.motors_left_grip() : m.motors_left()
        },
        {
          key: 'right',
          side: 'right',
          part: 'grip',
          name: triggers ? m.motors_right_grip() : m.motors_right()
        }
      );
    }
    if (triggers && triggered !== 'none' && !why) {
      list.push(
        { key: 'left-trigger', side: 'left', part: 'trigger', name: triggers.left },
        { key: 'right-trigger', side: 'right', part: 'trigger', name: triggers.right }
      );
    }
    return list;
  });

  /** The frequencies its tones step through. */
  const steps = $derived(toneSteps(info));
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
  /** The motor the card plays and how, by Play or by Sweep; when Play last set it playing, by
   * itself or by a slider moved, which its seconds count from; and the time now, while it plays. */
  let active = $state<{ motor: Motor; sweep: boolean } | undefined>();
  let since = $state(0);
  let now = $state(0);
  /** How far a strength sweep has climbed, from 0 to 1, and where the frequency was as a tone's
   * sweep started, which it goes back to. */
  let climbed = $state(0);
  let sweptFrom = START;
  /** Counts sweeps started, so one cut short stops where it is. */
  let run = 0;

  const hz = $derived(steps[Math.min(step, steps.length - 1)]);
  const amplitude = $derived(strength * 10);
  const percent = new Intl.NumberFormat(getLocale(), { style: 'percent' });
  const whole = new Intl.NumberFormat(getLocale(), { useGrouping: false });
  const seconds = new Intl.NumberFormat(getLocale(), {
    style: 'unit',
    unit: 'second',
    unitDisplay: 'narrow'
  });
  const hertz = (value: number) => m.effect_hertz({ hz: whole.format(value) });
  /** Whether a motor plays its tones, rather than its strength alone. */
  const toned = (motor: Motor) => tones && motor.part === 'grip';

  /** Whether the pad plays this motor, as the test set it playing. */
  const theirs = (motor: Motor) =>
    writes.playing?.device === info.id &&
    writes.playing.side === motor.side &&
    writes.playing.part === motor.part;
  const playing = (motor: Motor) => active?.motor.key === motor.key && !active.sweep;
  const sweeping = (motor: Motor) => active?.motor.key === motor.key && active.sweep;
  /** The seconds Play has left, the last counted as one. */
  const left = $derived(Math.max(1, Math.ceil((since + PLAY_MS - now) / 1000)));
  /** What a sweep has reached: its frequency, or its strength. */
  const reached = $derived(
    active?.sweep ? (toned(active.motor) ? hertz(hz) : percent.format(climbed)) : ''
  );

  /** Plays a motor now, at the sliders' settings. */
  function sound(motor: Motor): void {
    if (toned(motor)) writes.tone(info, motor.side, hz, amplitude);
    else writes.motor(info, motor.side, strength / 100, motor.part);
  }

  /** Carries out a first write, after the Bluetooth Sony warning where it would switch the pad. */
  function ask(motor: Motor, write: () => void): void {
    const what = toned(motor) ? 'tones' : motor.part === 'trigger' ? 'triggerRumble' : 'rumble';
    if (writes.ask(info, what, write)) openDialog('switch', info.id);
  }

  /** Ends a sweep going on, its frequency back where it started, leaving the pad to whatever plays
   * next. */
  function endSweep(): void {
    run++;
    if (active?.sweep && toned(active.motor)) step = sweptFrom;
  }

  /** Stops what the card plays. */
  function stop(): void {
    endSweep();
    active = undefined;
    writes.stop(info.id);
  }

  /** Plays a motor at the sliders' settings, or stops it where it plays. */
  function play(motor: Motor): void {
    if (playing(motor)) {
      stop();
      return;
    }
    ask(motor, () => {
      endSweep();
      active = { motor, sweep: false };
      since = performance.now();
      sound(motor);
    });
  }

  /** A slider moved: the motor playing follows it, its seconds counted from now. */
  function moved(): void {
    if (!active || active.sweep) return;
    since = performance.now();
    sound(active.motor);
  }

  // While a motor plays, it is asked for again before it runs out, until Play's time is up; and its
  // seconds count down.
  $effect(() => {
    if (!active || active.sweep) return;
    const motor = active.motor;
    const until = since + PLAY_MS;
    now = performance.now();
    const again = setInterval(() => sound(motor), AGAIN_MS);
    const tick = setInterval(() => (now = performance.now()), 200);
    const end = setTimeout(stop, until - performance.now());
    return () => {
      clearInterval(again);
      clearInterval(tick);
      clearTimeout(end);
    };
  });

  // Whatever else stops the motor, the page being hidden, putting back, a strength of nothing,
  // stops the card's too.
  $effect(() => {
    if (active && !theirs(active.motor)) {
      endSweep();
      active = undefined;
    }
  });

  /** Sweeps a motor, or stops it where it sweeps. */
  function sweep(motor: Motor): void {
    if (sweeping(motor)) {
      stop();
      return;
    }
    ask(motor, () => void climb(motor));
  }

  async function climb(motor: Motor): Promise<void> {
    endSweep();
    const turn = run;
    sweptFrom = step;
    active = { motor, sweep: true };
    const start = performance.now();
    for (;;) {
      const done = Math.min(1, (performance.now() - start) / SWEEP_MS);
      if (toned(motor)) {
        step = Math.round(done * (steps.length - 1));
        writes.tone(info, motor.side, steps[step], amplitude);
      } else {
        // From its first step, since a strength of nothing stops it.
        climbed = Math.max(done, SWEEP_STEP_MS / SWEEP_MS);
        writes.motor(info, motor.side, climbed, motor.part);
      }
      if (done >= 1) break;
      await new Promise((resolve) => setTimeout(resolve, SWEEP_STEP_MS));
      if (run !== turn) return;
    }
    stop();
  }

  // Hidden, the page stops every motor; a sweep going on stops with it.
  $effect(() => {
    const hidden = () => {
      if (document.visibilityState === 'hidden') stop();
    };
    document.addEventListener('visibilitychange', hidden);
    return () => document.removeEventListener('visibilitychange', hidden);
  });

  // Closed, or another pad chosen, which closes it for this one: what it plays stops, and a sweep
  // with it.
  onDestroy(() => {
    run++;
    writes.stop(device);
  });

  /** What the pad did not take: a tone or a rumble. */
  const failed = $derived(
    tones && writes.failedOn(info.id, 'tones')
      ? m.motors_failed()
      : writes.failedOn(info.id, 'motors')
        ? m.motors_rumble_failed()
        : ''
  );
</script>

<section class="motor-test cut" aria-labelledby="{id}-title" data-motor-test>
  <div class="head">
    <h3 id="{id}-title">{m.vibrate()}</h3>
    <a
      class="help"
      href={helpHref}
      target="_blank"
      rel="noopener"
      onclick={intoHelp}
      aria-label={m.tile_vibrate_help()}
      title={m.tile_vibrate_help()}><Icon name="help" /></a
    >
  </div>
  {#if motors.length === 0 && !why}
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
          disabled={active?.sweep}
          oninput={moved}
          data-frequency-slider
        />
        <output class="num" data-frequency>{hertz(hz)}</output>
      </label>
    {:else if strengthsAlone}
      <p class="note" data-strengths-alone>{m.motors_strengths_alone()}</p>
    {:else if browserPlays}
      <p class="note" data-browser-motor>{m.motors_browser_both()}</p>
    {/if}
    {#if motors.length > 0}
      <label class="field">
        <span>{m.motors_strength()}</span>
        <input
          type="range"
          min="0"
          max="100"
          step="5"
          bind:value={strength}
          aria-valuetext={percent.format(strength / 100)}
          disabled={active?.sweep}
          oninput={moved}
          data-strength
        />
        <output class="num">{percent.format(strength / 100)}</output>
      </label>
      <div class="motors">
        {#each motors as motor (motor.key)}
          <div
            class="motor"
            role="group"
            aria-labelledby="{id}-{motor.key}"
            data-motor-row={motor.key}
          >
            <span class="name" id="{id}-{motor.key}">{motor.name}</span>
            <button
              type="button"
              aria-pressed={playing(motor)}
              onclick={() => play(motor)}
              data-play
            >
              {#if playing(motor)}
                {m.motors_stop()} <span class="num">{seconds.format(left)}</span>
              {:else}
                {m.motors_play()}
              {/if}
            </button>
            <button
              type="button"
              aria-pressed={sweeping(motor)}
              aria-label={sweeping(motor) ? m.motors_sweep_at({ value: reached }) : undefined}
              onclick={() => sweep(motor)}
              data-sweep
            >
              {#if sweeping(motor)}
                <span class="num">{reached}</span>
              {:else}
                {m.motors_sweep()}
              {/if}
            </button>
          </div>
        {/each}
      </div>
    {/if}
    {#if why}
      <p class="note" data-no-triggers={why}>{WHY[why]()}</p>
    {/if}
    <!-- What the pad did not take, there for screen readers from the start, so it is said as it
         changes. -->
    <p class="said" role="status">{failed}</p>
    <FrequencyNote {controller} />
  {/if}
</section>

<style>
  @layer components {
    /* A card as the stage's others are, cut as they are (see components.css). */
    .motor-test {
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
      justify-content: space-between;
      gap: 8px;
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

    .help {
      display: inline-grid;
      place-items: center;
      inline-size: 24px;
      block-size: 24px;
      color: var(--text-muted);
    }

    .help:hover {
      color: var(--accent-text);
    }

    .help :global(.icon) {
      inline-size: 16px;
      block-size: 16px;
    }

    /* A slider under its name, its value at its end. */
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

    /* A row for each motor, its name, then Play and Sweep, each as wide as the longest it says, so
       nothing moves as they count; two side by side where the card is wide. */
    .motors {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 6px 20px;
    }

    @container (width >= 28rem) {
      .motors {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }

    .motor {
      display: grid;
      grid-template-columns: minmax(3rem, 1fr) auto auto;
      align-items: center;
      gap: 6px;
    }

    .name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-weight: 650;
    }

    .motor button {
      min-inline-size: 4.75rem;
      min-block-size: 28px;
      padding-inline: 10px;
      font-size: 12px;
      white-space: nowrap;
    }

    /* Play while its motor plays, and Sweep while it climbs: bordered and filled, not only
       coloured, as an icon button that is on. */
    .motor button[aria-pressed='true'] {
      border-color: var(--accent);
      box-shadow: inset 0 0 0 1px var(--accent);
      background: var(--accent-soft);
      font-weight: 700;
    }

    .motor button .num {
      font-variant-numeric: tabular-nums;
    }

    .said,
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
      .motor button[aria-pressed='true'] {
        forced-color-adjust: none;
        border-color: Highlight;
        background: Highlight;
        color: HighlightText;
      }
    }
  }
</style>
