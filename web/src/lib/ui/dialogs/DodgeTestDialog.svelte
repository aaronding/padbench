<!--
  The shoot 'em up test (docs/plan.md, The shoot 'em up test), which Tests in the pad tools opens
  for one pad: a plane to fly between enemy planes' bullets on a field that never scrolls, with the
  d-pad or either stick, whichever moved last, harder the longer it goes unhit and starting over
  when it touches one. Beside it, what the d-pad and the sticks report: which steers, the d-pad's
  diagonals, and each stick's angles and dead zone. No score, and nothing flashes; where the system
  asks for less motion, the enemies come slower and less often. On the keyboard read as a
  controller in a browser, the test area is here, since keys are read only inside it. It watches
  the pad only while open.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import type { DeviceId, DeviceInfo, SourceKind } from '$lib/input/contract';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { hasDpad, hasLeftStick, hasRightStick } from '$lib/input/dodge-test.svelte';
  import { NumberPace, percentFormat } from '$lib/model/axes';
  import {
    BULLET_R,
    DIAGONALS,
    DodgeGame,
    DodgeReadings,
    PLANE_HIT,
    type Steering
  } from '$lib/model/dodge';
  import { FIELD } from '$lib/model/field';
  import { modelName } from '$lib/model/models';
  import { ANGLE_SECTORS } from '$lib/model/stick-readings';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';
  import Field from '../games/Field.svelte';
  import { eachFrame, reducedMotion } from '../games/frames';
  import Reading from '../games/Reading.svelte';
  import GameLayout from '../games/GameLayout.svelte';
  import KeyboardArea from '../KeyboardArea.svelte';
  import { arrow } from '../motion-names';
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
  const test = controllers.dodgeTest;
  test.use(DodgeReadings, DodgeGame);
  const percent = percentFormat(getLocale());

  const SOURCE_NAMES: Record<SourceKind, () => string> = {
    gamepad: m.source_name_gamepad,
    webhid: m.source_name_webhid,
    keyboard: m.source_name_keyboard,
    engine: m.source_name_engine
  };

  /** Whether the keyboard is read in the dialog's test area: in a browser, and not where it plays
   * from a recording, from which nothing is read. */
  const readsKeys = (info: DeviceInfo) =>
    info.source === 'keyboard' && info.recording === undefined;

  const STEERING_NAMES: Record<Steering, () => string> = {
    dpad: m.dodge_steering_dpad,
    left: m.dodge_steering_left,
    right: m.dodge_steering_right
  };

  /** The player's plane, nose up, and an enemy's, smaller and nose down, about their middles. */
  const PLANE =
    'M0 -7 L1.4 -3 L1.6 -1 L6.5 2 L6.5 3.4 L1.6 2.2 L1.2 4.6 L3.4 6 L3.4 7 L0 6.2 L-3.4 7 L-3.4 6 L-1.2 4.6 L-1.6 2.2 L-6.5 3.4 L-6.5 2 L-1.6 -1 L-1.4 -3 Z';
  const ENEMY =
    'M0 4.5 L1 1.5 L4 -0.5 L4 -1.6 L1 -0.8 L0.7 -3 L2 -4 L-2 -4 L-0.7 -3 L-1 -0.8 L-4 -1.6 L-4 -0.5 L-1 1.5 Z';

  /** The pad the test was opened for, while it is connected. */
  const pad = $derived(controllers.devices.find((c) => c.info.id === device));
  /** Its name, as the stage's heading gives it: its model's once one is recognised. */
  const padName = $derived.by(() => {
    if (!pad) return '';
    const known = screen.recognise(pad.info);
    return known.model ? modelName(known.model) : nameOf(pad, controllers);
  });
  const dpad = $derived(pad !== undefined && hasDpad(pad.info));
  const left = $derived(pad !== undefined && hasLeftStick(pad.info));
  const right = $derived(pad !== undefined && hasRightStick(pad.info));

  // The test watches the pad only while the dialog is open.
  $effect(() => {
    if (!open || device === undefined) return;
    untrack(() => test.start(device));
    return () => untrack(() => test.stop());
  });

  function view() {
    const { plane, enemies, bullets, hit, started } = test.game!;
    return {
      x: plane.x,
      y: plane.y,
      // An enemy drawn nose down turns to face where it flies, as a diver does.
      enemies: enemies.map(({ id, x, y, vx, vy }) => ({
        id,
        x,
        y,
        turn: vx === 0 ? 0 : (Math.atan2(vy, vx) * 180) / Math.PI - 90
      })),
      bullets: bullets.map(({ id, x, y }) => ({ id, x, y })),
      hit: hit && { x: hit.x, y: hit.y },
      started
    };
  }

  function readings() {
    const r = test.readings!;
    return {
      steering: r.steering,
      diagonals: DIAGONALS.filter((d) => r.diagonals.has(d)),
      left: { angles: r.left.angles, smallest: r.left.smallest, deadZone: r.left.deadZone },
      right: { angles: r.right.angles, smallest: r.right.smallest, deadZone: r.right.deadZone }
    };
  }

  let drawn = $state.raw(view());
  let shown = $state.raw(readings());

  $effect(() => {
    if (!open) return;
    const pace = new NumberPace();
    const calm = reducedMotion();
    return eachFrame((dt, ms) => {
      const { x, y } = test.readings!.push();
      test.game!.step(x, y, dt, calm);
      drawn = view();
      if (pace.due(ms)) shown = readings();
    });
  });

  /** A reading of each stick the pad has. */
  function perStick(of: (stick: (typeof shown)['left']) => string): string {
    if (left && right) return m.dodge_both({ left: of(shown.left), right: of(shown.right) });
    return left
      ? m.dodge_left_only({ value: of(shown.left) })
      : m.dodge_right_only({ value: of(shown.right) });
  }

  const angles = (stick: (typeof shown)['left']) =>
    m.dodge_of({ count: String(stick.angles), of: String(ANGLE_SECTORS) });
  const deadZone = (stick: (typeof shown)['left']) =>
    stick.smallest === undefined
      ? '–'
      : stick.deadZone === 0
        ? m.dodge_none()
        : percent.format(stick.deadZone ?? 0);
  const missing = $derived(DIAGONALS.filter((d) => !shown.diagonals.includes(d)));
</script>

<Dialog {open} {onclose} name="dodge-test" title={m.dodge_title()} wider>
  <p class="lead">{m.dodge_lead()}</p>
  {#if pad}
    <p class="note" data-reading={pad.info.source}>
      {readsKeys(pad.info)
        ? m.motion_test_reading_keyboard()
        : m.dodge_reading({ name: padName, source: SOURCE_NAMES[pad.info.source]() })}
    </p>
    {#if readsKeys(pad.info)}
      <KeyboardArea />
    {/if}
    <GameLayout how={m.dodge_how()}>
      {#snippet field()}
        <Field>
          {#if drawn.hit}
            <circle class="hit" cx={drawn.hit.x} cy={drawn.hit.y} r="6" data-hit />
          {/if}
          {#each drawn.enemies as enemy (enemy.id)}
            <path
              class="enemy"
              d={ENEMY}
              transform="translate({enemy.x} {enemy.y}) rotate({enemy.turn})"
            />
          {/each}
          {#each drawn.bullets as bullet (bullet.id)}
            <circle class="bullet" cx={bullet.x} cy={bullet.y} r={BULLET_R} />
          {/each}
          <g class="plane" transform="translate({drawn.x} {drawn.y})" data-plane>
            <path d={PLANE} />
            <circle class="core" r={PLANE_HIT} />
          </g>
          {#if !drawn.started}
            <text class="begin" x={FIELD.width / 2} y={FIELD.height / 2} text-anchor="middle"
              >{m.dodge_begin()}</text
            >
          {/if}
        </Field>
      {/snippet}
      {#snippet readings()}
        <Reading
          name="steering"
          label={m.dodge_steering()}
          value={shown.steering ? STEERING_NAMES[shown.steering]() : m.dodge_not_yet()}
          about={m.dodge_steering_about()}
        />
        {#if dpad}
          <Reading
            name="diagonals"
            label={m.dodge_diagonals()}
            value={m.dodge_of({
              count: String(shown.diagonals.length),
              of: String(DIAGONALS.length)
            })}
            about={missing.length > 0
              ? m.dodge_diagonals_missing({
                  directions: missing.map((d) => arrow(d, false)).join(' ')
                })
              : m.dodge_diagonals_all()}
          />
        {/if}
        {#if left || right}
          <Reading
            name="angles"
            label={m.dodge_angles()}
            value={perStick(angles)}
            about={m.dodge_angles_about()}
          />
          <Reading
            name="dead-zone"
            label={m.dodge_dead_zone()}
            value={shown.left.smallest === undefined && shown.right.smallest === undefined
              ? m.dodge_not_yet()
              : perStick(deadZone)}
            about={m.dodge_dead_zone_about()}
          />
        {/if}
      {/snippet}
    </GameLayout>
    {#if pad.info.source === 'gamepad'}
      <p class="note">{m.dodge_gamepad_note()}</p>
    {/if}
  {:else}
    <p class="note gone">{m.dodge_gone()}</p>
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

    .plane path {
      fill: var(--accent);
    }

    /* What a bullet must miss, a dot in the plane's middle. */
    .core {
      fill: var(--surface);
      stroke: var(--text);
      stroke-width: 0.5;
    }

    .enemy {
      fill: color-mix(in oklab, var(--text), transparent 25%);
    }

    .bullet {
      fill: var(--warn);
      stroke: var(--surface);
      stroke-width: 0.3;
    }

    /* Where the plane was hit, still, until the next enemy comes. */
    .hit {
      fill: none;
      stroke: var(--warn);
      stroke-width: 0.5;
      stroke-dasharray: 1.5 1.5;
    }

    .begin {
      font-size: 6px;
      font-weight: 650;
      fill: var(--text-muted);
    }
  }
</style>
