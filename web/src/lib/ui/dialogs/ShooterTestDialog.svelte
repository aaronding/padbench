<!--
  The first-person shooter test (docs/plan.md, The first-person shooter test), which Tests in the
  pad tools opens for one pad: a first-person shooter drawn in 3D, an arena of blocks with bots that
  hunt the player in waves, played with the controls console shooters use, named by the pad's own
  labels. Beside its view, or under it on a narrow screen, what the right stick and the triggers
  report as it is played, and the look settings. No score: nothing counts bots downed or says
  which wave it is. The view can fill the screen, with its readings. It watches the pad only while
  open, and the game stops while the page is hidden and from the pad's Options.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import type { DeviceId, SourceKind } from '$lib/input/contract';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { ShooterTest } from '$lib/input/shooter-test.svelte';
  import { NumberPace, percentFormat } from '$lib/model/axes';
  import { modelName } from '$lib/model/models';
  import { noControls, ShooterGame, type Phase } from '$lib/model/shooter/game';
  import { ShooterReadings } from '$lib/model/shooter/readings';
  import type { TriggerPoints } from '$lib/model/trigger-readings';
  import { MAGAZINE, RELOAD_US } from '$lib/model/shooter/weapon';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';
  import ControlLabel from '../ControlLabel.svelte';
  import { PadActions, PadTurn } from '../games/actions';
  import GameView from '../games/GameView.svelte';
  import { runLoop } from '../games/loop';
  import { View } from '../games/3d/view';
  import { eachFrame } from '../games/frames';
  import Reading from '../games/Reading.svelte';
  import Hud from '../games/shooter/Hud.svelte';
  import LookSettings from '../games/shooter/LookSettings.svelte';
  import { fovAt, HIP_FOV, ShooterScene, type Pose } from '../games/shooter/scene';
  import { controlLabel, nameOf } from '../names';
  import { getScreen } from '../screen/screen-state.svelte';
  import Dialog from './Dialog.svelte';

  let {
    open,
    onclose,
    device
  }: { open: boolean; onclose: () => void; device: DeviceId | undefined } = $props();

  const controllers = getControllers();
  const screen = getScreen();
  // The test's state comes with its dialog, and the controllers store keeps it from then on.
  const test = (controllers.shooterTest ??= new ShooterTest());
  test.use(ShooterReadings, ShooterGame);
  const percent = percentFormat(getLocale());
  /** The smallest step, finer than a tenth of a percent on a stick read at 16 bits. */
  const fine = new Intl.NumberFormat(getLocale(), {
    style: 'percent',
    maximumSignificantDigits: 2
  });

  const SOURCE_NAMES: Record<SourceKind, () => string> = {
    gamepad: m.source_name_gamepad,
    webhid: m.source_name_webhid,
    keyboard: m.source_name_keyboard,
    engine: m.source_name_engine
  };

  /** The controls console shooters use, each action's first the pad has: a pad without
   * triggers fires and aims with its shoulders. */
  const BINDINGS = {
    fire: ['right_trigger', 'right_shoulder'],
    aim: ['left_trigger', 'left_shoulder'],
    jump: ['south'],
    reload: ['west'],
    sprint: ['left_stick'],
    pause: ['start']
  } as const;
  type Action = keyof typeof BINDINGS;

  /** What each action is called, for the legend, in the order it lists them. */
  const LEGEND: { name: () => string; action: Action }[] = [
    { name: m.shooter_fire, action: 'fire' },
    { name: m.shooter_aim, action: 'aim' },
    { name: m.shooter_jump, action: 'jump' },
    { name: m.shooter_reload, action: 'reload' },
    { name: m.shooter_sprint, action: 'sprint' },
    { name: m.shooter_pause, action: 'pause' }
  ];

  const RADIANS = Math.PI / 180;

  /** The pad the test was opened for, while it is connected. */
  const pad = $derived(controllers.devices.find((c) => c.info.id === device));
  /** Its name, as the stage's heading gives it: its model's once one is recognised. */
  const padName = $derived.by(() => {
    if (!pad) return '';
    const known = screen.recognise(pad.info);
    return known.model ? modelName(known.model) : nameOf(pad, controllers);
  });
  /** How the pad's controls are labelled, for the legend and the readings. */
  const labelling = $derived.by(() => {
    if (!pad) return undefined;
    return { labels: screen.drawn(pad.info).labels, printed: screen.recognise(pad.info).printed };
  });
  /** Each action's control on the pad, by id, where it has one. */
  const bound = $derived.by(() => {
    const has = (id: string) =>
      pad !== undefined &&
      (pad.info.buttons.some((b) => b.id === id) || pad.info.axes.some((a) => a.id === id));
    return Object.fromEntries(
      Object.entries(BINDINGS).map(([action, ids]) => [action, ids.find(has)])
    ) as Record<Action, string | undefined>;
  });
  /** The triggers the pad has, with their labels. */
  const triggers = $derived(
    pad && labelling
      ? (['left_trigger', 'right_trigger'] as const)
          .filter((id) => pad.info.axes.some((a) => a.id === id))
          .map((id) => ({ id, label: controlLabel(pad.info, id, labelling) }))
      : []
  );
  /** Whether the pad's motion sensors are read, which gyro aim needs. */
  const gyro = $derived(pad?.info.motion !== undefined);

  // The test watches the pad only while the dialog is open.
  $effect(() => {
    if (!open || device === undefined) return;
    untrack(() => test.start(device));
    return () => untrack(() => test.stop());
  });

  /** The game and what is drawn over its view, which the loop sets each frame; each changes only
   * when its value does. */
  let paused = $state(false);
  let spread = $state(0);
  let aimed = $state(0);
  let health = $state(100);
  let rounds = $state(MAGAZINE);
  let reloading: number | undefined = $state();
  let phase: Phase = $state('waiting');
  let marker: 'body' | 'head' | 'down' | undefined = $state();
  let hurt = $state(0);

  // Each opening goes on from where the game was, playing.
  $effect(() => {
    if (open) untrack(() => (paused = false));
  });

  /** The readings as shown, at most ten times a second, while the dialog is open, whether or not
   * the view can draw. */
  let shown = $state.raw(readings());
  $effect(() => {
    if (!open) return;
    const pace = new NumberPace();
    return eachFrame((_, ms) => {
      if (pace.due(ms)) shown = readings();
    });
  });

  function readings() {
    const r = test.readings!;
    const stick = r.right;
    return {
      deadZone:
        stick.smallest === undefined
          ? m.shooter_not_yet()
          : stick.deadZone === 0
            ? m.shooter_none()
            : percent.format(stick.deadZone ?? 0),
      reach:
        stick.reach === undefined
          ? m.shooter_not_yet()
          : percent.format(stick.reachesEdge ? 1 : stick.reach),
      step:
        stick.step === undefined || stick.levels === undefined
          ? m.shooter_not_yet()
          : m.shooter_step_value({
              step: fine.format(stick.step),
              levels: String(stick.levels)
            }),
      press: points(r, 'press'),
      release: points(r, 'release')
    };
  }

  /** Each trigger's press or release point, by its label. */
  function points(r: ShooterReadings, which: 'press' | 'release'): string {
    const of = (id: 'left_trigger' | 'right_trigger') =>
      point(id === 'left_trigger' ? r.leftTrigger : r.rightTrigger, which);
    const each = triggers.map(({ id, label }) =>
      m.shooter_trigger({ trigger: label, value: of(id) })
    );
    return each.length === 2 ? m.shooter_both({ left: each[0], right: each[1] }) : (each[0] ?? '');
  }

  function point(trigger: TriggerPoints, which: 'press' | 'release'): string {
    const value = which === 'press' ? trigger.pressPoint : trigger.releasePoint;
    if (value === undefined) return m.shooter_not_yet();
    const shown = value === 0 ? m.shooter_none() : percent.format(value);
    if (which === 'press' || trigger.restsAt === 0) return shown;
    return m.shooter_rests({ value: shown, rest: percent.format(trigger.restsAt) });
  }

  /** The element Fullscreen puts on the whole screen: the view and its readings. */
  let area: HTMLDivElement | undefined = $state();

  /** Plays the game in the view's canvas, until the view goes: each frame reads the pad, steps the
   * game 120 times a second, and draws it, between its last two steps. Throws where WebGL cannot
   * draw, which the view says. */
  function run(canvas: HTMLCanvasElement): () => void {
    const view = new View(canvas, { fov: HIP_FOV, near: 0.03, far: 250 });
    let scene: ShooterScene;
    try {
      scene = new ShooterScene(view);
    } catch (error) {
      view.dispose();
      throw error;
    }
    const actions = new PadActions(BINDINGS);
    const controls = noControls();
    const move = { x: 0, y: 0 };
    const look = { x: 0, y: 0 };
    /** The view before the latest step, and between it and the view now. */
    const from: Pose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
    const drawn: Pose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
    const hold = (pose: Pose) => {
      const { player } = test.game!;
      pose.x = player.x;
      pose.y = player.y;
      pose.z = player.z;
      pose.yaw = player.yaw;
      pose.pitch = player.pitch;
    };
    hold(from);
    /** The pad's turn since the last frame, for gyro aim. */
    const padTurn = new PadTurn();
    const turned = { yaw: 0, pitch: 0 };
    /** The counts a hit's mark follows, and until when it shows. */
    let hits = test.game!.hits;
    let downed = test.game!.downed;
    let markUntil = -Infinity;
    // Presses made while the game was closed are not played.
    actions.forget();

    const stop = runLoop({
      begin: () => {
        const controller = pad;
        if (!controller) return;
        actions.read(controller);
        if (actions.pressed('pause')) paused = !paused;
        actions.stick(controller, 'left', move);
        actions.stick(controller, 'right', look);
        controls.moveX = move.x;
        controls.moveY = move.y;
        controls.lookX = look.x;
        controls.lookY = look.y;
        controls.fire = actions.held('fire');
        controls.aim = actions.held('aim');
        controls.jump ||= actions.pressed('jump');
        controls.reload ||= actions.pressed('reload');
        controls.sprint ||= actions.pressed('sprint');
        // Gyro aim adds the pad's turn since the last frame: about gravity, and its nose rising.
        const mode = test.look.gyro;
        if (controller.info.motion !== undefined && mode !== 'off') {
          padTurn.read(controller.orientation.angles(), turned);
          if (mode === 'always' || controls.aim) {
            controls.turnYaw += turned.yaw;
            controls.turnPitch += turned.pitch;
          }
        } else {
          padTurn.forget();
        }
        if (paused) {
          controls.jump = controls.reload = controls.sprint = false;
          controls.turnYaw = controls.turnPitch = 0;
        }
      },
      step: (dt) => {
        // Held still while nothing steps, so the drawing does not sway between two steps.
        hold(from);
        if (paused || !pad) return;
        test.game!.step(dt, controls, test.look);
      },
      draw: (between, ms) => {
        const game = test.game!;
        const { player, rifle } = game;
        let turn = player.yaw - from.yaw;
        if (turn > Math.PI) turn -= 2 * Math.PI;
        if (turn < -Math.PI) turn += 2 * Math.PI;
        drawn.x = from.x + (player.x - from.x) * between;
        drawn.y = from.y + (player.y - from.y) * between;
        drawn.z = from.z + (player.z - from.z) * between;
        drawn.yaw = from.yaw + turn * between;
        drawn.pitch = from.pitch + (player.pitch - from.pitch) * between;
        scene.draw(game, drawn, ms);
        view.draw();

        const half = Math.tan((fovAt(rifle.aim) / 2) * RADIANS);
        const cone = Math.tan(rifle.spread(player.pace, !player.onGround) * RADIANS);
        spread = Math.round((cone / half) * 1000) / 1000;
        aimed = Math.round(rifle.aim * 100) / 100;
        health = Math.ceil(game.health);
        rounds = rifle.rounds;
        reloading =
          rifle.reloading > 0 ? Math.round((1 - rifle.reloading / RELOAD_US) * 50) / 50 : undefined;
        phase = game.phase;
        if (game.downed !== downed) {
          marker = 'down';
          markUntil = ms + 220;
        } else if (game.hits !== hits) {
          marker = game.headshot ? 'head' : 'body';
          markUntil = ms + 140;
        } else if (ms > markUntil) {
          marker = undefined;
        }
        hits = game.hits;
        downed = game.downed;
        const struck = game.hurt < 500_000 ? 1 - game.hurt / 500_000 : 0;
        hurt = Math.round(Math.max(struck, game.health < 35 ? 0.35 : 0) * 20) / 20;
      }
    });
    return () => {
      stop();
      view.dispose();
    };
  }
</script>

<Dialog {open} {onclose} name="shooter-test" title={m.shooter_title()} widest>
  <p class="lead">{m.shooter_lead()}</p>
  {#if pad && labelling}
    <p class="note" data-reading={pad.info.source}>
      {m.shooter_reading({ name: padName, source: SOURCE_NAMES[pad.info.source]() })}
    </p>
    <div class="game" bind:this={area} data-game>
      <div class="play">
        <ul class="legend" data-legend>
          <li><span class="action">{m.shooter_move()}</span> {m.shooter_left_stick()}</li>
          <li><span class="action">{m.shooter_look()}</span> {m.shooter_right_stick()}</li>
          {#each LEGEND as { name, action } (action)}
            {@const id = bound[action]}
            {#if id}
              <li data-action={action}>
                <span class="action">{name()}</span>
                <span class="key"
                  ><ControlLabel
                    {id}
                    text={controlLabel(pad.info, id, labelling)}
                    labels={labelling.labels}
                  /></span
                >
              </li>
            {/if}
          {/each}
        </ul>
        <GameView {run} unable={m.game_no_webgl()} fullscreen={() => area}>
          {#snippet over()}
            <Hud
              {spread}
              {aimed}
              {health}
              {rounds}
              magazine={MAGAZINE}
              {reloading}
              {phase}
              {paused}
              resume={bound.pause ? controlLabel(pad.info, bound.pause, labelling) : ''}
              {marker}
              {hurt}
            />
          {/snippet}
        </GameView>
        <p class="how">{m.shooter_how()}</p>
      </div>
      <div class="side">
        <dl class="readings">
          <Reading
            name="dead-zone"
            label={m.shooter_dead_zone()}
            value={shown.deadZone}
            about={m.shooter_dead_zone_about()}
          />
          <Reading
            name="reach"
            label={m.shooter_reach()}
            value={shown.reach}
            about={m.shooter_reach_about()}
          />
          <Reading
            name="step"
            label={m.shooter_step()}
            value={shown.step}
            about={m.shooter_step_about()}
          />
          {#if triggers.length > 0}
            <Reading
              name="press"
              label={m.shooter_press()}
              value={shown.press}
              about={m.shooter_press_about()}
            />
            <Reading
              name="release"
              label={m.shooter_release()}
              value={shown.release}
              about={m.shooter_release_about()}
            />
          {/if}
        </dl>
        <LookSettings
          look={test.look}
          {gyro}
          defaults={test.defaults}
          onchange={(look) => test.set(look)}
          onreset={() => test.reset()}
        />
      </div>
    </div>
    {#if pad.info.source === 'gamepad'}
      <p class="note">{m.shooter_gamepad_note()}</p>
    {/if}
  {:else}
    <p class="note gone">{m.shooter_gone()}</p>
  {/if}
</Dialog>

<style>
  @layer components {
    p {
      margin: 0;
      max-inline-size: 72ch;
    }

    .note,
    .how {
      font-size: 13px;
      color: var(--text-muted);
    }

    .gone {
      color: var(--warn);
    }

    /* The view, as large as the dialog allows, and its readings beside it, or under it on a
       narrow screen. */
    .game {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(14rem, 17rem);
      gap: 16px;
      align-items: start;
    }

    .play {
      display: grid;
      gap: 8px;
      min-inline-size: 0;
    }

    .side {
      display: grid;
      gap: 12px;
    }

    .readings {
      display: grid;
      gap: 10px;
      margin: 0;
    }

    .legend {
      display: flex;
      flex-wrap: wrap;
      gap: 2px 14px;
      margin: 0;
      padding: 0;
      list-style: none;
      font-size: 13px;
    }

    .legend li {
      display: inline-flex;
      align-items: center;
      gap: 5px;
    }

    .action {
      color: var(--text-muted);
    }

    .key {
      font-weight: 650;
    }

    @media (max-width: 59.99em) {
      .game {
        grid-template-columns: minmax(0, 1fr);
      }
    }

    /* On the whole screen: the view as large as fits beside its readings. */
    .game:fullscreen {
      box-sizing: border-box;
      grid-template-columns: minmax(0, 1fr) 17rem;
      align-items: center;
      padding: 16px;
      overflow: auto;
      background: var(--bg);
      color: var(--text);
    }

    .game:fullscreen .how {
      display: none;
    }

    .game:fullscreen :global([data-view]) {
      justify-self: center;
      inline-size: min(100%, calc((100dvh - 32px - 3rem) * 16 / 9));
    }
  }
</style>
