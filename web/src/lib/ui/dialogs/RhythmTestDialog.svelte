<!--
  The rhythm test (docs/plan.md, The rhythm test), which Tests in the pad tools opens for one pad: a
  dial whose hand goes round once a bar of four beats, the beats marked round it, and a mark where
  the hand was for each tap, beside what the pad does with taps: how finely its presses are timed,
  the shortest tap it passed on, and the taps' spread around the beat, said to be the player's
  timing and the pad's together. Nothing scrolls or flashes; where the system asks for less
  motion, the hand steps from beat to beat. On the keyboard read as a controller in a browser, the
  test area is here, since keys are read only inside it. It watches the pad only while open.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import type { DeviceId, SourceKind } from '$lib/input/contract';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { NumberPace } from '$lib/model/axes';
  import { modelName } from '$lib/model/models';
  import { BEATS_PER_BAR, BPM, barPhase } from '$lib/model/rhythm';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';
  import Field from '../games/Field.svelte';
  import { eachFrame, reducedMotion } from '../games/frames';
  import Reading from '../games/Reading.svelte';
  import TabLayout from '../games/TabLayout.svelte';
  import KeyboardArea from '../KeyboardArea.svelte';
  import { nameOf } from '../names';
  import { getScreen } from '../screen/screen-state.svelte';
  import Dialog from './Dialog.svelte';

  let {
    open,
    onclose,
    device
  }: { open: boolean; onclose: () => void; device: DeviceId | undefined } = $props();

  const controllers = getControllers();
  const screen = getScreen();
  const test = controllers.rhythmTest;
  const ms = new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 1 });

  const SOURCE_NAMES: Record<SourceKind, () => string> = {
    gamepad: m.source_name_gamepad,
    webhid: m.source_name_webhid,
    keyboard: m.source_name_keyboard,
    engine: m.source_name_engine
  };

  /** The dial, in the field's middle. */
  const DIAL = { x: 80, y: 50, r: 34 } as const;

  /** The pad the test was opened for, while it is connected. */
  const pad = $derived(controllers.devices.find((c) => c.info.id === device));
  const padName = $derived.by(() => {
    if (!pad) return '';
    const known = screen.recognise(pad.info);
    return known.model ? modelName(known.model) : nameOf(pad, controllers);
  });

  // The test watches the pad only while the dialog is open, the first bar beginning as it opens.
  $effect(() => {
    if (!open || device === undefined) return;
    untrack(() => test.start(device, performance.now() * 1000));
    return () => untrack(() => test.stop());
  });

  function view(now: number) {
    const r = test.readings;
    const phase = barPhase(now, r.start);
    const stepped = Math.floor(phase * BEATS_PER_BAR) / BEATS_PER_BAR;
    return { phase, stepped, marks: [...r.marks] };
  }

  function readings() {
    const r = test.readings;
    const shortest = [...r.controls]
      .map((control) => pad?.stats.shortest.get(control))
      .filter((us) => us !== undefined);
    return {
      taps: r.taps,
      spread: r.spread,
      shortest: shortest.length > 0 ? Math.min(...shortest) : undefined,
      rate: pad?.rate?.hz
    };
  }

  let drawn = $state.raw(view(0));
  let shown = $state.raw(readings());

  $effect(() => {
    if (!open) return;
    const pace = new NumberPace();
    const stepping = reducedMotion();
    return eachFrame((_dt, now) => {
      const next = view(now * 1000);
      drawn = stepping ? { ...next, phase: next.stepped } : next;
      if (pace.due(now)) shown = readings();
    });
  });

  /** A point on the dial at `phase` of the bar, from the top, going round clockwise. */
  function at(phase: number, r: number): { x: number; y: number } {
    const angle = phase * 2 * Math.PI - Math.PI / 2;
    return { x: DIAL.x + r * Math.cos(angle), y: DIAL.y + r * Math.sin(angle) };
  }

  /** How finely the pad's presses are timed, as the source passes them on. */
  const steps = $derived.by(() => {
    if (!pad) return undefined;
    const changes = pad.info.capabilities.buttonChanges;
    if (changes.kind === 'sampled') {
      return { value: ms.format(changes.intervalUs / 1000), about: m.rhythm_steps_sampled() };
    }
    if (shown.rate === undefined) return undefined;
    return {
      value: ms.format(1000 / shown.rate),
      about: m.rhythm_steps_complete({ rate: String(Math.round(shown.rate)) })
    };
  });
  const hand = $derived(at(drawn.phase, DIAL.r - 4));
</script>

<Dialog {open} {onclose} name="rhythm-test" title={m.rhythm_title()} wider>
  <p class="lead">{m.rhythm_lead()}</p>
  {#if pad}
    <p class="note" data-reading={pad.info.source}>
      {pad.info.source === 'keyboard'
        ? m.motion_test_reading_keyboard()
        : m.rhythm_reading({ name: padName, source: SOURCE_NAMES[pad.info.source]() })}
    </p>
    {#if pad.info.source === 'keyboard'}
      <KeyboardArea />
    {/if}
    <TabLayout how={m.rhythm_how({ bpm: String(BPM) })}>
      {#snippet field()}
        <Field>
          <circle class="dial" cx={DIAL.x} cy={DIAL.y} r={DIAL.r} />
          {#each { length: BEATS_PER_BAR }, beat (beat)}
            {@const inner = at(beat / BEATS_PER_BAR, DIAL.r - 3)}
            {@const outer = at(beat / BEATS_PER_BAR, DIAL.r + 3)}
            <line class="beat" x1={inner.x} y1={inner.y} x2={outer.x} y2={outer.y} />
          {/each}
          {#each drawn.marks as mark, i (mark.id)}
            {@const point = at(mark.phase, DIAL.r + 6)}
            <circle
              class="mark"
              class:latest={i === drawn.marks.length - 1}
              cx={point.x}
              cy={point.y}
              r="1.4"
            />
          {/each}
          <line class="hand" x1={DIAL.x} y1={DIAL.y} x2={hand.x} y2={hand.y} data-hand />
          <circle class="hub" cx={DIAL.x} cy={DIAL.y} r="1.6" />
        </Field>
      {/snippet}
      {#snippet readings()}
        <Reading
          name="timing-steps"
          label={m.rhythm_steps()}
          value={steps ? m.rhythm_ms({ value: steps.value }) : m.shooter_not_yet()}
          about={steps?.about}
        />
        <Reading
          name="shortest-tap"
          label={m.rhythm_shortest()}
          value={shown.shortest === undefined
            ? m.shooter_not_yet()
            : m.rhythm_ms({ value: ms.format(shown.shortest / 1000) })}
          about={m.rhythm_shortest_about()}
        />
        <Reading
          name="spread"
          label={m.rhythm_spread()}
          value={shown.spread === undefined
            ? m.shooter_not_yet()
            : m.rhythm_spread_value({ value: ms.format(shown.spread / 1000) })}
          about={m.rhythm_spread_about()}
        />
        <Reading name="taps" label={m.rhythm_taps()} value={String(shown.taps)} />
      {/snippet}
    </TabLayout>
  {:else}
    <p class="note gone">{m.racing_gone()}</p>
  {/if}
</Dialog>

<style>
  @layer components {
    p {
      margin: 0;
      max-inline-size: 62ch;
    }

    .note {
      font-size: 13px;
      color: var(--text-muted);
    }

    .gone {
      color: var(--warn);
    }

    .dial {
      fill: none;
      stroke: var(--border);
      stroke-width: 0.6;
    }

    .beat {
      stroke: var(--text);
      stroke-width: 1;
    }

    .mark {
      fill: var(--text-muted);
    }

    .mark.latest {
      fill: var(--accent);
    }

    .hand {
      stroke: var(--accent);
      stroke-width: 1;
    }

    .hub {
      fill: var(--accent);
    }
  }
</style>
