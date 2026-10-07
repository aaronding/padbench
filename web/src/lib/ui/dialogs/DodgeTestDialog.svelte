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

  /** The player's plane, nose up, and an enemy's, smaller and nose down, about their middles;
   * each one's right half, which the sun in the north-west leaves in shade; the player's wings and
   * tailplanes, and each one's canopy. */
  const PLANE =
    'M0 -7 L1.4 -3 L1.6 -1 L6.5 2 L6.5 3.4 L1.6 2.2 L1.2 4.6 L3.4 6 L3.4 7 L0 6.2 L-3.4 7 L-3.4 6 L-1.2 4.6 L-1.6 2.2 L-6.5 3.4 L-6.5 2 L-1.6 -1 L-1.4 -3 Z';
  const PLANE_SHADE =
    'M0 -7 L1.4 -3 L1.6 -1 L6.5 2 L6.5 3.4 L1.6 2.2 L1.2 4.6 L3.4 6 L3.4 7 L0 6.2 Z';
  const WINGS =
    'M1.6 -1 L6.5 2 L6.5 3.4 L1.6 2.2 Z M-1.6 -1 L-6.5 2 L-6.5 3.4 L-1.6 2.2 Z M1.2 4.6 L3.4 6 L3.4 7 L0.9 6.4 Z M-1.2 4.6 L-3.4 6 L-3.4 7 L-0.9 6.4 Z';
  const CANOPY = 'M0 -5.6 C0.75 -4.8 0.8 -3.3 0 -2.4 C-0.8 -3.3 -0.75 -4.8 0 -5.6 Z';
  const ENEMY =
    'M0 4.5 L1 1.5 L4 -0.5 L4 -1.6 L1 -0.8 L0.7 -3 L2 -4 L-2 -4 L-0.7 -3 L-1 -0.8 L-4 -1.6 L-4 -0.5 L-1 1.5 Z';
  const ENEMY_SHADE = 'M0 4.5 L1 1.5 L4 -0.5 L4 -1.6 L1 -0.8 L0.7 -3 L2 -4 L0 -4 Z';
  const ENEMY_CANOPY = 'M0 3.1 C0.5 2.5 0.5 1.4 0 0.9 C-0.5 1.4 -0.5 2.5 0 3.1 Z';
  /** How far below each plane its shadow falls on the sea, to the south-east. */
  const PLANE_SHADOW = { x: 2.6, y: 3.4 } as const;
  const ENEMY_SHADOW = { x: 1.8, y: 2.4 } as const;

  const id = $props.id();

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
        ? m.dodge_reading_keyboard()
        : m.dodge_reading({ name: padName, source: SOURCE_NAMES[pad.info.source]() })}
    </p>
    {#if readsKeys(pad.info)}
      <KeyboardArea />
    {/if}
    <GameLayout how={m.dodge_how()}>
      {#snippet field()}
        <Field>
          <defs>
            <!-- A bullet: white hot in its middle, pink about it, with a dark rim. -->
            <radialGradient id="{id}-bullet">
              <stop offset="0" stop-color="#fff" />
              <stop offset="0.36" stop-color="#fff" />
              <stop offset="0.56" stop-color="#ff8cc3" />
              <stop offset="0.82" stop-color="#ff2e88" />
              <stop offset="1" stop-color="#7d0b3e" />
            </radialGradient>
          </defs>
          {#if drawn.hit}
            <circle class="hit" cx={drawn.hit.x} cy={drawn.hit.y} r="6" data-hit />
          {/if}
          <!-- Every shadow on the sea first, under all that flies. -->
          {#each drawn.enemies as enemy (enemy.id)}
            <path
              class="shadow"
              d={ENEMY}
              transform="translate({enemy.x + ENEMY_SHADOW.x} {enemy.y +
                ENEMY_SHADOW.y}) rotate({enemy.turn}) scale(0.9)"
            />
          {/each}
          <path
            class="shadow"
            d={PLANE}
            transform="translate({drawn.x + PLANE_SHADOW.x} {drawn.y + PLANE_SHADOW.y}) scale(0.9)"
          />
          {#each drawn.enemies as enemy (enemy.id)}
            <g class="enemy" transform="translate({enemy.x} {enemy.y}) rotate({enemy.turn})">
              <path class="body" d={ENEMY} />
              <path class="shade" d={ENEMY_SHADE} />
              <path class="canopy" d={ENEMY_CANOPY} />
            </g>
          {/each}
          {#each drawn.bullets as bullet (bullet.id)}
            <circle cx={bullet.x} cy={bullet.y} r={BULLET_R} fill="url(#{id}-bullet)" />
          {/each}
          <g class="plane" transform="translate({drawn.x} {drawn.y})" data-plane>
            <path class="body" d={PLANE} />
            <path class="wings" d={WINGS} />
            <path class="shade" d={PLANE_SHADE} />
            <path class="outline" d={PLANE} />
            <path class="canopy" d={CANOPY} />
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

    /* The planes' and the bullets' own colours, which stand out over the sea in either mode. */
    .shadow {
      fill: #04182b;
      opacity: 0.3;
    }

    .plane .body {
      fill: #f3f6f8;
    }

    .plane .wings {
      fill: #17a898;
    }

    .shade {
      fill: #0a2233;
      opacity: 0.16;
    }

    .plane .outline {
      fill: none;
      stroke: #0f2d43;
      stroke-width: 0.4;
      stroke-linejoin: round;
    }

    .plane .canopy {
      fill: #173f5d;
    }

    /* What a bullet must miss, a dot in the plane's middle. */
    .core {
      fill: #fff;
      stroke: #0f2d43;
      stroke-width: 0.55;
    }

    .enemy .body {
      fill: #e9572f;
      stroke: #4d1709;
      stroke-width: 0.35;
      stroke-linejoin: round;
    }

    .enemy .canopy {
      fill: #2a0d06;
    }

    /* Where the plane was hit, still, until the next enemy comes. */
    .hit {
      fill: none;
      stroke: #ff5aa0;
      stroke-width: 0.6;
      stroke-dasharray: 1.5 1.5;
    }

    .begin {
      font-size: 6px;
      font-weight: 650;
      fill: #fff;
      stroke: #04182b;
      stroke-opacity: 0.55;
      stroke-width: 0.9px;
      paint-order: stroke;
    }
  }
</style>
