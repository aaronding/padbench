<!--
  The fighting-game test (docs/plan.md, The fighting-game test), which Tests in the pad tools opens
  for one pad: a small fighting game drawn in 2D, the player's fighter against a training dummy,
  where every command performed comes out as one of the fighter's moves, laid out as Street Fighter
  6's training mode is. Above the view, the dummy's settings, and which buttons punch and kick, by
  the pad's own labels; down the view's left side, the input history; beside it, or under it on a
  narrow screen, the commands, the test's readings, each marked Performed with its latest command
  and frames, in a list as tall as the view that scrolls by itself, so the dialog need not; screen
  readers hear each one performed from the dialog's own live region. No score: nothing counts hits,
  combos or knockdowns. The view can fill the screen, with the history and the commands. It watches
  the pad only while open, and the game stops while the page is hidden and from the pad's Options.
  On the keyboard read as a controller in a browser, the test area is here, since keys are read
  only inside it.
  At its top, beside what it is, a card names the pad and the source reading it, and through the
  Gamepad API, what that source can miss, with Use WebHID where WebHID would read the pad; the
  test follows the pad there, starting over, as the stage does.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import type { DeviceId, DeviceInfo } from '$lib/input/contract';
  import { getControllers } from '$lib/input/controllers.svelte';
  import type { Facing } from '$lib/model/fight/boxes';
  import { MAX_HEALTH } from '$lib/model/fight/dummy';
  import { CALLOUT_FRAMES, FightGame, noControls } from '$lib/model/fight/game';
  import { THROW_ROLES } from '$lib/model/fight/move-list';
  import { ROLES } from '$lib/model/fighting';
  import { FRAME_US, MotionInput, commandOf, type Press } from '$lib/model/motions';
  import { m } from '$lib/paraglide/messages.js';
  import ControlLabel from '../ControlLabel.svelte';
  import KeyboardArea from '../KeyboardArea.svelte';
  import { PadActions } from '../games/actions';
  import CommandList from '../games/fight/CommandList.svelte';
  import { moveFor, MOVE_NAMES } from '../games/fight/commands';
  import DummySettings from '../games/fight/DummySettings.svelte';
  import Hud from '../games/fight/Hud.svelte';
  import InputHistory from '../games/fight/InputHistory.svelte';
  import { FightScene } from '../games/fight/scene';
  import { FightView } from '../games/fight/view';
  import { reducedMotion } from '../games/frames';
  import GameTop from '../games/GameTop.svelte';
  import GameView from '../games/GameView.svelte';
  import { runLoop } from '../games/loop';
  import { chosenReading, sourceNote } from '../games/source-note';
  import { controlLabel } from '../names';
  import type { WebHidOffer } from '../pad-source';
  import { getScreen } from '../screen/screen-state.svelte';
  import Dialog from './Dialog.svelte';

  let {
    open,
    onclose,
    device,
    toWebHid
  }: {
    open: boolean;
    onclose: () => void;
    device: DeviceId | undefined;
    /** Where WebHID would read a pad the Gamepad API reads, and Use WebHID: the screen's. */
    toWebHid: WebHidOffer;
  } = $props();

  const controllers = getControllers();
  const screen = getScreen();
  const test = controllers.fightingTest;
  test.use(MotionInput, FightGame);

  /** The controls besides the attacks: Options pauses, and the pad's Back puts both in the
   * middle. */
  const BINDINGS = { pause: ['start'], middle: ['back'] } as const;
  type Action = keyof typeof BINDINGS;

  /** The controls the legend names besides the attacks and the moves. */
  const OTHERS: { action: Action; name: () => string }[] = [
    { action: 'middle', name: m.fight_middle },
    { action: 'pause', name: m.fight_pause }
  ];

  /** The buttons that punch and kick, light to heavy. */
  const LEGEND = [
    { kind: 'P', name: m.fight_punch, controls: ['west', 'north', 'right_shoulder'] },
    { kind: 'K', name: m.fight_kick, controls: ['south', 'east', 'right_trigger'] }
  ] as const;

  /** The two buttons pressed together to throw, by the move list: each the one control that is
   * its attack alone. */
  const THROW = THROW_ROLES.flatMap((role) =>
    Object.keys(ROLES).filter((id) => ROLES[id].length === 1 && ROLES[id][0] === role)
  );

  /** Whether the keyboard is read in the dialog's test area: in a browser, and not where it plays
   * from a recording, from which nothing is read. */
  const readsKeys = (info: DeviceInfo) =>
    info.source === 'keyboard' && info.recording === undefined;

  /** The pad the test was opened for, while it is connected, through the source the screen reads
   * it by. */
  const pad = $derived(chosenReading(controllers, screen, device));
  /** The reading the test watches. */
  const watched = $derived(pad?.info.id);
  /** What the card at the top says of the pad and the source reading it. */
  const note = $derived(pad && sourceNote(pad, { controllers, screen }, toWebHid));
  /** How the pad's controls are labelled, for the legend. */
  const labelling = $derived.by(() => {
    if (!pad) return undefined;
    return { labels: screen.drawn(pad.info).labels, printed: screen.recognise(pad.info).printed };
  });
  const has = (id: string) =>
    pad !== undefined &&
    (pad.info.buttons.some((b) => b.id === id) || pad.info.axes.some((a) => a.id === id));
  /** Each action's control on the pad, by id, where it has one. */
  const bound = $derived(
    Object.fromEntries(
      Object.entries(BINDINGS).map(([action, ids]) => [action, ids.find(has)])
    ) as Record<Action, string | undefined>
  );
  const label = (id: string | undefined) =>
    pad && labelling && id ? controlLabel(pad.info, id, labelling) : '';

  // The test watches the pad only while the dialog is open.
  $effect(() => {
    if (!open || watched === undefined) return;
    const reading = watched;
    untrack(() => test.start(reading));
    return () => untrack(() => test.stop());
  });

  /** What is drawn over the view, which way the fighter faces, and the side it is on, which the
   * loop sets each frame; each changes only when its value does. */
  let paused = $state(false);
  let health = $state(1);
  let callout: { name: string; command: string; id: number } | undefined = $state.raw();
  let action = $state('stand');
  let move: string | undefined = $state();
  let dummy = $state('stand');
  let facingLeft = $state(false);
  let side: Facing = $state(1);

  // Each opening goes on from where the game was, playing.
  $effect(() => {
    if (open) untrack(() => (paused = false));
  });

  /** The element Fullscreen puts on the whole screen: the view, the history and the commands. */
  let area: HTMLDivElement | undefined = $state();

  /** What the pad did while the game was paused, which is not played. */
  const dropped: Press[] = [];

  /** Plays the game in the view's canvas, until the view goes: each frame reads the pad, steps
   * the game a frame at a time, 60 times a second, and draws it between its last two steps.
   * Throws where the browser gives no 2D canvas, which the view says. */
  function run(canvas: HTMLCanvasElement): () => void {
    const view = new FightView(canvas);
    const scene = new FightScene(view);
    const actions = new PadActions(BINDINGS);
    const controls = noControls();
    const reduced = reducedMotion();
    /** The special last named over the view, and in which game. */
    let named: { game: FightGame; at: number } | undefined;
    // Presses made while the game was closed are not played.
    actions.forget();

    const stop = runLoop(
      {
        begin: () => {
          const controller = pad;
          if (!controller) return;
          actions.read(controller);
          if (actions.pressed('pause')) paused = !paused;
          if (paused) {
            test.drain(dropped);
            dropped.length = 0;
            return;
          }
          controls.reset ||= actions.pressed('middle');
          controls.direction = controller.motions?.direction ?? 5;
          test.drain(controls.presses);
        },
        step: () => {
          const game = test.game!;
          if (paused || !pad) return;
          game.step(controls, test.dummy);
          controls.presses.length = 0;
          controls.reset = false;
          // The pad's matcher reads each direction for the side the fighter is on as it comes.
          test.facingLeft = game.side === -1;
        },
        draw: (between) => {
          const game = test.game!;
          scene.draw(game, between, reduced);
          health = Math.round((game.dummy.health / MAX_HEALTH) * 100) / 100;
          const latest = game.callout;
          if (
            latest &&
            game.frame - latest.at < CALLOUT_FRAMES &&
            (named?.game !== game || named.at !== latest.at)
          ) {
            named = { game, at: latest.at };
            callout = { name: MOVE_NAMES[latest.move](), command: latest.command, id: latest.at };
          }
          action = game.fighter.action;
          move = game.fighter.move?.id;
          dummy = game.dummy.action;
          facingLeft = game.fighter.facing === -1;
          side = game.side;
        }
      },
      FRAME_US
    );
    return () => {
      stop();
      view.dispose();
    };
  }

  /** Notation read aloud, character by character, as it is read. */
  const spoken = (notation: string) => notation.split('').join(' ');
</script>

<Dialog {open} {onclose} name="fighting-test" title={m.fight_title()} widest>
  <GameTop lead={m.fight_lead()} {note} onchoose={() => pad && toWebHid.choose(pad.info)} />
  {#if pad && labelling}
    {#if readsKeys(pad.info)}
      <KeyboardArea />
    {/if}
    <DummySettings settings={test.dummy} onchange={(settings) => test.set(settings)} />
    <div class="game" bind:this={area} data-game>
      <ul class="legend" data-legend>
        {#each LEGEND as row (row.kind)}
          {@const controls = row.controls.filter(has)}
          <li data-action={row.kind === 'P' ? 'punch' : 'kick'}>
            <span class="action">{row.name()}</span>
            {#each controls as id (id)}
              <span class="key"
                ><ControlLabel
                  {id}
                  text={controlLabel(pad.info, id, labelling)}
                  labels={labelling.labels}
                /></span
              >
            {/each}
          </li>
        {/each}
        {#if THROW.every(has)}
          <li data-action="throw">
            <span class="action">{m.fight_throw()}</span>
            {#each THROW as id, i (id)}
              {#if i > 0}{m.fight_plus()}{/if}
              <span class="key"
                ><ControlLabel
                  {id}
                  text={controlLabel(pad.info, id, labelling)}
                  labels={labelling.labels}
                /></span
              >
            {/each}
          </li>
        {/if}
        <li data-action="move">
          <span class="action">{m.fight_move()}</span>
          {m.fight_dpad_stick()}
        </li>
        {#each OTHERS as other (other.action)}
          {@const id = bound[other.action]}
          {#if id}
            <li data-action={other.action}>
              <span class="action">{other.name()}</span>
              <span class="key"
                ><ControlLabel {id} text={label(id)} labels={labelling.labels} /></span
              >
            </li>
          {/if}
        {/each}
      </ul>
      <div class="stage">
        <GameView {run} unable={m.fight_no_canvas()} fullscreen={() => area}>
          {#snippet over()}
            <Hud
              {health}
              {callout}
              {paused}
              resume={label(bound.pause)}
              {action}
              {move}
              {dummy}
              {facingLeft}
              {side}
            />
          {/snippet}
        </GameView>
        <InputHistory history={test.history} />
      </div>
      <div class="side">
        <CommandList found={test.found} count={test.count} facingLeft={side === -1} />
      </div>
    </div>
  {:else}
    <p class="note gone">{m.fight_gone()}</p>
  {/if}

  <div class="visually-hidden" role="status">
    {#if test.latest}
      {@const find = test.latest}
      {#key find.id}
        <p>
          {m.fight_announce({
            command: spoken(commandOf(find)),
            move: MOVE_NAMES[moveFor(find.motion)](),
            frames: String(find.frames)
          })}
        </p>
      {/key}
    {/if}
  </div>
</Dialog>

<style>
  @layer components {
    p {
      margin: 0;
      max-inline-size: 72ch;
    }

    .note {
      font-size: 13px;
      color: var(--text-muted);
    }

    .gone {
      color: var(--warn);
    }

    /* The legend over the view, and beside it the commands, as tall as the view and scrolling by
       themselves, the view only as large as lets the dialog show it all unscrolled; under it on a
       narrow screen. */
    .game {
      display: grid;
      grid-template-columns: minmax(0, calc((100dvh - 19rem) * 16 / 9)) minmax(21rem, 1fr);
      grid-template-areas:
        'legend legend'
        'stage side';
      gap: 10px 16px;
    }

    .legend {
      grid-area: legend;
    }

    /* The view, and the history over its left side, sized with it. */
    .stage {
      grid-area: stage;
      position: relative;
      container-type: inline-size;
      min-inline-size: 0;
    }

    /* Where the game cannot be drawn, what the view says keeps clear of the history. */
    .stage :global([data-unable]) {
      padding-inline-start: max(16px, 24%);
    }

    /* As tall as the view, whatever the commands hold. */
    .side {
      grid-area: side;
      contain: size;
      min-inline-size: 0;
    }

    .legend {
      display: flex;
      flex-wrap: wrap;
      gap: 2px 16px;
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
      display: inline-flex;
      align-items: center;
      min-inline-size: 22px;
      justify-content: center;
      padding-inline: 4px;
      border: 1px solid var(--border);
      font-weight: 650;
    }

    @media (max-width: 59.99em) {
      .game {
        grid-template-columns: minmax(0, 1fr);
        grid-template-areas:
          'legend'
          'stage'
          'side';
      }

      .side {
        contain: none;
      }
    }

    /* On the whole screen: the view as large as fits beside the commands. */
    .game:fullscreen {
      box-sizing: border-box;
      grid-template-columns: minmax(0, calc((100dvh - 32px - 3rem) * 16 / 9)) 21rem;
      grid-template-areas:
        'legend legend'
        'stage side';
      align-content: center;
      justify-content: center;
      padding: 16px;
      overflow: hidden;
      background: var(--bg);
      color: var(--text);
    }

    .game:fullscreen .side {
      contain: size;
    }
  }
</style>
