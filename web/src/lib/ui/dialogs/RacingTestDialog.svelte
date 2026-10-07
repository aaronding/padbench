<!--
  The racing test (docs/plan.md, The racing test), which Tests in the pad tools opens for one pad:
  a car on a circuit of real corners drawn in 3D, steered by turning the pad like a wheel where
  its motion sensors are read, or by its left stick, with R2 the throttle and L2 the brake, named
  by the pad's own labels. Beside its view, or under it on a narrow screen, what the pad reports as
  it is driven, and the settings. Where the stick steers, the top says why, and offers Use WebHID
  where WebHID would read the pad's turn. No lap times and no laps: nothing here is a score. On a
  pad that can take them, the triggers push back and buzz and the motors rumble as the car goes,
  all of it put back as the game stops. The view can fill the screen, with its readings. It watches
  the pad only while open, and the game stops while the page is hidden and from the pad's Options.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import type { DeviceId, DeviceInfo, SourceKind } from '$lib/input/contract';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { RacingTest } from '$lib/input/racing-test.svelte';
  import { NumberPace, percentFormat } from '$lib/model/axes';
  import { hasNoMotion } from '$lib/model/motion';
  import { modelName } from '$lib/model/models';
  import { noControls, RacingGame } from '$lib/model/racing/game';
  import { RacingReadings } from '$lib/model/racing/readings';
  import { browserSpeedUnit, speedIn } from '$lib/model/racing/speed';
  import { steerByStick, steerByTurn } from '$lib/model/racing/steering';
  import type { TriggerEffect } from '$lib/model/trigger-effects';
  import type { TriggerPoints, TriggerReadings } from '$lib/model/trigger-readings';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';
  import ControlLabel from '../ControlLabel.svelte';
  import Icon from '../Icon.svelte';
  import { PadActions } from '../games/actions';
  import GameView from '../games/GameView.svelte';
  import { runLoop } from '../games/loop';
  import { View } from '../games/3d/view';
  import { eachFrame } from '../games/frames';
  import Hud from '../games/racing/Hud.svelte';
  import RacingSettings from '../games/racing/RacingSettings.svelte';
  import { FAR, FOV, pose, poseBetween, poseOf, RacingScene } from '../games/racing/scene';
  import Reading from '../games/Reading.svelte';
  import { controlLabel, nameOf } from '../names';
  import type { WebHidOffer } from '../pad-source';
  import type { PadWrites } from '../pad-writes.svelte';
  import { getScreen } from '../screen/screen-state.svelte';
  import Dialog from './Dialog.svelte';

  let {
    open,
    onclose,
    device,
    writes,
    toWebHid
  }: {
    open: boolean;
    onclose: () => void;
    device: DeviceId | undefined;
    /** What sets the pad's trigger effects and rumbles it: the screen's. */
    writes: PadWrites;
    /** Whether WebHID would read a pad the Gamepad API reads, and choosing it: the screen's. */
    toWebHid: WebHidOffer;
  } = $props();

  const controllers = getControllers();
  const screen = getScreen();
  // The test's state comes with its dialog, and the controllers store keeps it from then on.
  const test = (controllers.racingTest ??= new RacingTest());
  test.use(RacingReadings, RacingGame, browserSpeedUnit());
  const percent = percentFormat(getLocale());
  /** Small numbers, to two significant digits. */
  const fine = new Intl.NumberFormat(getLocale(), { maximumSignificantDigits: 2 });
  const whole = new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 0 });

  const SOURCE_NAMES: Record<SourceKind, () => string> = {
    gamepad: m.source_name_gamepad,
    webhid: m.source_name_webhid,
    keyboard: m.source_name_keyboard,
    engine: m.source_name_engine
  };

  /** The controls racing games use, each action's first the pad has: a pad without triggers
   * drives and brakes with its shoulders. */
  const BINDINGS = {
    throttle: ['right_trigger', 'right_shoulder'],
    brake: ['left_trigger', 'left_shoulder'],
    reset: ['west'],
    camera: ['north'],
    recentre: ['right_stick'],
    pause: ['start']
  } as const;
  type Action = keyof typeof BINDINGS;

  /** What each action is called, for the legend, in the order it lists them. */
  const LEGEND: { name: () => string; action: Action }[] = [
    { name: m.racing_throttle, action: 'throttle' },
    { name: m.racing_brake, action: 'brake' },
    { name: m.racing_reset, action: 'reset' },
    { name: m.racing_camera, action: 'camera' },
    { name: m.racing_recentre, action: 'recentre' },
    { name: m.racing_pause, action: 'pause' }
  ];

  /** The motors' strengths are written in steps of this, and again this often while they play,
   * in milliseconds, since each write holds them only a second. */
  const RUMBLE_STEP = 0.05;
  const RUMBLE_AGAIN_MS = 400;
  /** Recentred, the view says so this long, in milliseconds. */
  const RECENTRED_MS = 1500;

  /** The pad the test was opened for, while it is connected, through the source the screen reads
   * it by: where both sources read it and their readings are linked, the one chosen for it, so
   * Use WebHID moves the test to WebHID's reading as it moves the stage. */
  const pad = $derived.by(() => {
    const opened = controllers.devices.find((c) => c.info.id === device);
    const twin = opened && controllers.linkOf(opened);
    if (!opened || !twin) return opened;
    return screen.sourceOf(opened.info, twin.info.id) === twin.info.source ? twin : opened;
  });
  /** The reading the test watches. */
  const watched = $derived(pad?.info.id);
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
  const label = (action: Action) =>
    pad && labelling && bound[action] ? controlLabel(pad.info, bound[action], labelling) : '';
  /** The triggers the pad has, as pedals, with their labels: the brake, then the throttle. */
  const pedals = $derived(
    pad && labelling
      ? (['left_trigger', 'right_trigger'] as const)
          .filter((id) => pad.info.axes.some((a) => a.id === id))
          .map((id) => ({ id, label: controlLabel(pad.info, id, labelling) }))
      : []
  );
  /** Whether the pad's turn steers: its motion sensors are read. */
  const motion = $derived(pad?.info.motion !== undefined);
  /** Why the stick steers, where it does: standing out, as the tiles' links to WebHID do, where
   * the pad's turn could steer, with Use WebHID where this browser could read it so. */
  const stickNote = $derived.by(() => {
    if (!pad || motion) return undefined;
    const { info } = pad;
    if (info.capabilities.motion === 'after_switch') {
      return { text: m.racing_stick_switch(), offer: true, webhid: false };
    }
    if (hasNoMotion(info)) {
      return { text: m.racing_stick_no_sensors(), offer: false, webhid: false };
    }
    if (info.source !== 'gamepad') {
      return { text: m.racing_stick_unread(), offer: false, webhid: false };
    }
    return toWebHid.offered(info)
      ? { text: m.racing_stick_use_webhid(), offer: true, webhid: true }
      : { text: m.racing_stick_webhid(), offer: true, webhid: false };
  });
  /** What the game may write to the pad: its triggers' effects, and its rumble. Nothing that
   * would switch a Bluetooth Sony pad in its reduced report. */
  const feels = $derived.by(() => ({
    triggers: pad !== undefined && writes.support(pad.info, 'triggers') === 'write',
    rumble: pad !== undefined && writes.support(pad.info, 'rumble') === 'write'
  }));

  // The test watches the pad only while the dialog is open, and puts back what the game set on it
  // as it stops watching: as the dialog closes, another pad is chosen, or it follows the pad to
  // its reading through the other source.
  $effect(() => {
    if (!open || watched === undefined) return;
    const reading = watched;
    untrack(() => test.start(reading));
    return () =>
      untrack(() => {
        test.stop();
        writes.putBackTriggers(reading);
        writes.stopRumble(reading);
      });
  });

  /** The line that names how the pad is read, which focus moves to as Use WebHID goes. */
  let readingLine: HTMLParagraphElement | undefined = $state();
  /** Whether Use WebHID was offered: once WebHID reads the pad's motion, the offer goes, and focus
   * that was on it, which would be lost, moves to the line, which now names WebHID. */
  let offered = false;
  $effect(() => {
    const now = stickNote?.webhid === true;
    if (offered && !now && document.activeElement === document.body) readingLine?.focus();
    offered = now;
  });

  /** The game and what is drawn over its view, which the loop sets each frame; each changes only
   * when its value does. */
  let paused = $state(false);
  let speed = $state(0);
  let wheel = $state(0);
  let steer = $state(0);
  let throttle = $state(0);
  let brake = $state(0);
  let reverse = $state(false);
  let started = $state(false);
  /** Whether the view says straight ahead was just set, and when it was, in page
   * milliseconds. */
  let recentred = $state(false);
  let recentredAt = -Infinity;

  // Each opening goes on from where the game was, playing.
  $effect(() => {
    if (open) untrack(() => (paused = false));
  });

  /** What the view says across its middle, if anything. */
  const message = $derived.by(() => {
    if (paused) return m.racing_paused({ control: label('pause') });
    if (recentred) return m.racing_recentred();
    if (!started) {
      const drive = label('throttle');
      return motion ? m.racing_begin_turn({ control: drive }) : m.racing_begin({ control: drive });
    }
    return undefined;
  });

  /** Takes how the pad is held now as straight ahead, and says so. */
  function recentre(): void {
    const up: [number, number, number] = [0, 0, 0];
    if (!pad || !test.game || !pad.orientation.up(up)) return;
    if (!test.game.wheel.recentre(up)) return;
    recentredAt = performance.now();
    recentred = true;
  }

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
    const notYet = m.racing_not_yet();
    const motionReadings = r.motion;
    const stick = r.stick;
    const degrees = (value: number | undefined) =>
      value === undefined ? notYet : m.racing_degrees({ degrees: fine.format(value) });
    const perSecond = (value: number | undefined) =>
      value === undefined ? notYet : m.racing_per_second({ value: fine.format(value) });
    const rows = pad?.motionSamples;
    return {
      rows: rows === undefined ? notYet : m.racing_rows_value({ rows: whole.format(rows) }),
      drift: perSecond(motionReadings.drift),
      noise: perSecond(motionReadings.noise),
      angleStep: degrees(motionReadings.angleStep),
      steady: degrees(r.steady.wander),
      deadZone:
        stick.smallest === undefined
          ? notYet
          : stick.deadZone === 0
            ? m.racing_none()
            : percent.format(stick.deadZone ?? 0),
      reach:
        stick.reach === undefined ? notYet : percent.format(stick.reachesEdge ? 1 : stick.reach),
      // Until a trigger is pulled, it has no range to read.
      range: each(r, (t) =>
        t.high === undefined || t.high <= (t.points.rest ?? 0)
          ? notYet
          : m.racing_range_value({
              low: percent.format(t.points.rest ?? 0),
              high: percent.format(t.high)
            })
      ),
      levels: each(r, (t) => (t.levels === undefined ? notYet : whole.format(t.levels))),
      press: each(r, (t) => point(t.points, 'press')),
      release: each(r, (t) => point(t.points, 'release')),
      wander: each(r, (t) => {
        const wander = t.held.wander;
        return wander === undefined ? notYet : percent.format(wander);
      })
    };
  }

  /** A reading of each pedal, by its label. */
  function each(r: RacingReadings, read: (pedal: TriggerReadings) => string): string {
    const all = pedals.map(({ id, label }) =>
      m.racing_trigger({
        trigger: label,
        value: read(id === 'left_trigger' ? r.brake : r.throttle)
      })
    );
    return all.length === 2 ? m.racing_both({ left: all[0], right: all[1] }) : (all[0] ?? '');
  }

  function point(trigger: TriggerPoints, which: 'press' | 'release'): string {
    const value = which === 'press' ? trigger.pressPoint : trigger.releasePoint;
    if (value === undefined) return m.racing_not_yet();
    const shown = value === 0 ? m.racing_none() : percent.format(value);
    if (which === 'press' || trigger.restsAt === 0) return shown;
    return m.racing_rests({ value: shown, rest: percent.format(trigger.restsAt) });
  }

  /** The element Fullscreen puts on the whole screen: the view and its readings. */
  let area: HTMLDivElement | undefined = $state();

  /** Plays the game in the view's canvas, until the view goes: each frame reads the pad, steps
   * the game 120 times a second, draws it between its last two steps, and writes what the pad
   * feels. Throws where WebGL cannot draw, which the view says. */
  function run(canvas: HTMLCanvasElement): () => void {
    // The game is read afresh each time, as watching another pad starts a new one.
    const view = new View(canvas, { fov: FOV.chase, near: 0.1, far: FAR });
    let scene: RacingScene;
    try {
      scene = new RacingScene(view, test.game!.track);
    } catch (error) {
      view.dispose();
      throw error;
    }
    const actions = new PadActions(BINDINGS);
    const controls = noControls();
    const stick = { x: 0, y: 0 };
    const up: [number, number, number] = [0, 0, 0];
    /** How far the wheel is turned, in degrees: as the pad is, or the stick pushed across, up to
     * full lock. */
    let turned = 0;
    /** The car before the latest step, after it, and drawn between. */
    const from = pose();
    const to = pose();
    const drawn = pose();
    poseOf(test.game!, from);
    /** What was last written to the pad, so only a change is written again. */
    let effects: { brake: TriggerEffect; throttle: TriggerEffect } | undefined;
    let rumbled = { strong: 0, weak: 0, at: -Infinity };
    /** The pad written to, which is put back as the game stops. */
    let writing: DeviceId | undefined;
    const putBack = () => {
      if (writing === undefined) return;
      writes.putBackTriggers(writing);
      writes.stopRumble(writing);
      writing = undefined;
      effects = undefined;
      rumbled = { strong: 0, weak: 0, at: -Infinity };
    };
    // The page puts back every pad's trigger effects and rumble as it is hidden; the game writes
    // them again as it goes on.
    const hidden = () => {
      if (document.visibilityState === 'hidden') putBack();
    };
    document.addEventListener('visibilitychange', hidden);
    // Presses made while the game was closed are not played.
    actions.forget();

    const stop = runLoop({
      begin: (ms) => {
        if (recentred && ms - recentredAt >= RECENTRED_MS) recentred = false;
        const controller = pad;
        if (!controller) return;
        if (writing !== undefined && writing !== controller.info.id) putBack();
        actions.read(controller);
        if (actions.pressed('pause')) paused = !paused;
        if (paused) {
          putBack();
          return;
        }
        const game = test.game!;
        if (actions.pressed('camera')) game.switchCamera();
        if (actions.pressed('recentre')) recentre();
        controls.reset ||= actions.pressed('reset');
        // The pad's turn steers where its motion is read, once a step's worth; otherwise its left
        // stick. The readings take the turn at its motion row's time, not the frame's.
        const { settings } = test;
        if (controller.info.motion !== undefined && controller.orientation.up(up)) {
          const angle = game.wheel.angle(up);
          controls.steer = steerByTurn(angle, settings);
          turned = Math.max(-settings.lock, Math.min(settings.lock, angle));
          test.readings!.steer(angle, controller.orientation.t!);
        } else {
          actions.stick(controller, 'left', stick);
          controls.steer = steerByStick(stick.x, settings.curve);
          turned = -Math.max(-1, Math.min(1, stick.x)) * settings.lock;
        }
        controls.throttle = actions.pull(controller, 'throttle');
        controls.brake = actions.pull(controller, 'brake');
        feel(controller.info, ms);
      },
      step: (dt) => {
        const game = test.game!;
        // Held still while nothing steps, so the drawing does not sway between two steps.
        poseOf(game, from);
        if (paused || !pad) return;
        game.step(dt, controls);
      },
      draw: (between, ms) => {
        const game = test.game!;
        poseOf(game, to);
        poseBetween(from, to, between, drawn);
        scene.draw(game, drawn, ms);
        view.draw();
        const { car } = game;
        speed = Math.round(speedIn(car.speed, test.settings.speed));
        wheel = Math.round(turned * 2) / 2;
        steer = Math.round(controls.steer * 100) / 100;
        throttle = Math.round(controls.throttle * 50) / 50;
        brake = Math.round(controls.brake * 50) / 50;
        reverse = car.gear === -1;
        started = game.started;
      }
    });

    /** Writes what the pad should feel now, where it can take it: its triggers' effects as they
     * change, and its rumble, by its steps, again as each write runs out. */
    function feel(info: DeviceInfo, ms: number): void {
      const { feedback } = test.game!;
      if (
        feels.triggers &&
        (feedback.brake !== effects?.brake || feedback.throttle !== effects?.throttle)
      ) {
        effects = { brake: feedback.brake, throttle: feedback.throttle };
        writes.setEffects(info, { left: feedback.brake, right: feedback.throttle });
        writing = info.id;
      }
      if (!feels.rumble) return;
      const strong = Math.round(feedback.strong / RUMBLE_STEP) * RUMBLE_STEP;
      const weak = Math.round(feedback.weak / RUMBLE_STEP) * RUMBLE_STEP;
      const changed = strong !== rumbled.strong || weak !== rumbled.weak;
      const again = strong + weak > 0 && ms - rumbled.at > RUMBLE_AGAIN_MS;
      if (!changed && !again) return;
      writes.rumble(info, strong, weak);
      rumbled = { strong, weak, at: ms };
      writing = info.id;
    }

    return () => {
      stop();
      putBack();
      document.removeEventListener('visibilitychange', hidden);
      view.dispose();
    };
  }
</script>

<Dialog {open} {onclose} name="racing-test" title={m.racing_title()} widest>
  <p class="lead">{m.racing_lead()}</p>
  {#if pad && labelling}
    <p class="note" tabindex="-1" bind:this={readingLine} data-reading={pad.info.source}>
      {m.racing_reading({ name: padName, source: SOURCE_NAMES[pad.info.source]() })}
    </p>
    {#if stickNote}
      <div class="stick-note" class:cut={stickNote.offer} data-stick-note>
        {#if stickNote.offer}<Icon name="motion" />{/if}
        <p>{stickNote.text}</p>
        {#if stickNote.webhid}
          <button type="button" class="use-webhid" onclick={() => toWebHid.choose(pad.info)}>
            <Icon name="hid" />{m.racing_use_webhid()}
          </button>
        {/if}
      </div>
    {/if}
    <div class="game" bind:this={area} data-game>
      <div class="play">
        <ul class="legend" data-legend>
          <li data-action="steer">
            <span class="action">{m.racing_steer()}</span>
            {motion ? m.racing_steer_turn() : m.racing_steer_stick()}
          </li>
          {#each LEGEND as { name, action } (action)}
            {@const id = bound[action]}
            {#if id && (action !== 'recentre' || motion)}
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
              {speed}
              unit={test.settings.speed}
              {wheel}
              {steer}
              {throttle}
              {brake}
              brakeLabel={label('brake')}
              throttleLabel={label('throttle')}
              {reverse}
              {message}
            />
          {/snippet}
        </GameView>
        <p class="how">{m.racing_how()}</p>
      </div>
      <div class="side">
        <dl class="readings">
          {#if motion}
            <Reading
              name="rows"
              label={m.racing_rows()}
              value={shown.rows}
              about={m.racing_rows_about()}
            />
            <Reading
              name="drift"
              label={m.racing_drift()}
              value={shown.drift}
              about={m.racing_drift_about()}
            />
            <Reading
              name="noise"
              label={m.racing_noise()}
              value={shown.noise}
              about={m.racing_noise_about()}
            />
            <Reading
              name="angle-step"
              label={m.racing_angle_step()}
              value={shown.angleStep}
              about={m.racing_angle_step_about()}
            />
            <Reading
              name="steady"
              label={m.racing_steady()}
              value={shown.steady}
              about={m.racing_steady_about()}
            />
          {:else}
            <Reading
              name="dead-zone"
              label={m.racing_dead_zone()}
              value={shown.deadZone}
              about={m.racing_dead_zone_about()}
            />
            <Reading
              name="reach"
              label={m.racing_reach()}
              value={shown.reach}
              about={m.racing_reach_about()}
            />
          {/if}
          {#if pedals.length > 0}
            <Reading
              name="range"
              label={m.racing_range()}
              value={shown.range}
              about={m.racing_range_about()}
            />
            <Reading
              name="levels"
              label={m.racing_levels()}
              value={shown.levels}
              about={m.racing_levels_about()}
            />
            <Reading
              name="press"
              label={m.racing_press()}
              value={shown.press}
              about={m.racing_press_about()}
            />
            <Reading
              name="release"
              label={m.racing_release()}
              value={shown.release}
              about={m.racing_release_about()}
            />
            <Reading
              name="wander"
              label={m.racing_wander()}
              value={shown.wander}
              about={m.racing_wander_about()}
            />
          {/if}
        </dl>
        <RacingSettings
          settings={test.settings}
          {motion}
          recentre={bound.recentre && motion ? label('recentre') : undefined}
          defaults={test.defaults}
          onchange={(settings) => test.set(settings)}
          onreset={() => test.reset()}
          onrecentre={recentre}
        />
      </div>
    </div>
    {#if pad.info.source === 'gamepad'}
      <p class="note">{m.racing_gamepad_note()}</p>
    {/if}
  {:else}
    <p class="note gone">{m.racing_gone()}</p>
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

    /* Why the stick steers, at the top: where turning the pad could steer, tinted with the accent
       as the tiles' links to WebHID are, with Use WebHID a standing accent button, as Get the
       Windows app is. */
    .stick-note {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 12px;
      font-size: 13px;
      color: var(--text-muted);
    }

    .stick-note.cut {
      --cut-fill: color-mix(in oklab, var(--surface), var(--accent-soft) 70%);
      --cut-line: var(--accent);
      padding: 10px 14px;
      color: var(--text);
    }

    .stick-note p {
      flex: 1 1 28ch;
    }

    .stick-note > :global(.icon) {
      flex: none;
      inline-size: 20px;
      block-size: 20px;
      color: var(--accent-text);
    }

    .use-webhid {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-block-size: 32px;
      padding-inline: 12px;
      border-color: var(--accent);
      background: var(--accent-fill);
      color: var(--on-accent);
      font-weight: 600;
      white-space: nowrap;
    }

    .use-webhid:hover {
      background: color-mix(in oklab, var(--accent-fill), var(--accent) 25%);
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
