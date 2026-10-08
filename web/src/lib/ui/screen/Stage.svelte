<!--
  The stage (docs/plan.md, The stage): headed by the chosen controller's name, with its pad tools at
  the heading's end; its drawing, sized from the stage alone, or with the cards two to a row or in
  one, from the height they leave, with a trigger meter beside each trigger, just outside the
  drawing, for which the stage keeps room, and the connection and battery between its shoulders; the
  cards (Cards.svelte), the stick circles among them; and notices over the drawing's foot, one at a
  time, all within 100rem in the stage's middle. For a pad with Polling rate or Motion, the cards
  stand at the stage's foot, under the drawing, as large as the height they leave, in one row where
  they fit or else two to a row, wherever the stage is tall enough for the drawing to keep the size
  it would have beside them; where it is not, they stand beside the drawing and under it, together
  in the stage's middle: at its end, in a column of 26rem, Sticks, its circles over its figures,
  Buttons and Polling rate one under another, with the drawing about 55% of the stage's height at
  their top, in a column as wide as it with its meters, and Motion right under it, as wide as that
  column, any panel's row between them. Elsewhere they stand under the drawing: two to a row where
  two fit side by side, in a block at the stage's foot, in its middle, each 19rem wide, Sticks, its
  circles over its figures, beside Buttons, and Polling rate beside Motion, each row's two one
  height, with the drawing as large as the height they leave, never less than about 45% of the
  stage's; or one under another, each as wide as the Sticks card, in the stage's middle, with the
  drawing about a third of its height. A pad that presents as a DualSense or a DualShock 4 gets the
  PlayStation stage: under the drawing, the row its panels open in: the light panel, which Light in
  the pad tools opens, and on a DualSense the trigger test's effects drawn on the meters. Triggers
  opens the trigger test in that row, a card under each side with the light panel between them, or
  under them where the row has no room, or on a phone in one panel under the drawing, and Vibrate
  the motor test there in its turn, each moving the cards under it down, while Polling rate and
  Motion step aside for it (Cards.svelte) and the drawing keeps its size; the stage scrolls when
  what is under the drawing needs more room than the window leaves. A pad that presents as a Switch
  Pro Controller gets Nintendo's stage: no trigger meters, since ZL and ZR only click, and the row
  under the drawing for Nintendo's light panel, which Light opens, and the motor test, a card under
  each side, or on a phone one panel under the drawing, which Vibrate opens there. A pad that
  presents as an Xbox pad with trigger motors gets Xbox's stage, arranged as Nintendo's, with no
  light panel but with a trigger meter beside each trigger, its motor test's cards each holding the
  side's grip motor and its trigger's (xbox.ts). All draws every controller at once instead, each
  under a heading of its own that chooses it, and the stage has none. With no controller, it says
  what to do over an empty pad's outline: to connect one, and on the website what padbench is too
  (Landing.svelte), with the cards saying what they will show, and where WebHID reads, that "+" adds
  a controller the browser does not list. On a phone it is the Overview, which scrolls; with the
  details open there, only the heading and the drawing stay. A pad that comes before what only a pad
  shows has loaded (later.svelte.ts) gets the empty pad's outline too, saying the stage is getting
  ready.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { getControllers, type Controller } from '$lib/input/controllers.svelte';
  import { getGamepad } from '$lib/input/gamepad';
  import { deviceLabel, type Labelling } from '$lib/model/labels';
  import type { TriggerId } from '$lib/model/triggers';
  import { m } from '$lib/paraglide/messages.js';
  import { CONTROLLERS_HEADING } from '../headings';
  import { laterParts, loadLater } from '../later.svelte';
  import { nameOf } from '../names';
  import { stageMeters } from '../stage-meters';
  import { isPad, marginOf, viewBoxOf } from '../pad/layouts';
  import Pad from '../pad/Pad.svelte';
  import PadFrame from '../pad/PadFrame.svelte';
  import { PADS } from '../pad/pads';
  import { DRAWINGS } from '../pad/skins';
  import { getPadWrites, type Side } from '../pad-writes.svelte';
  import Cards from './Cards.svelte';
  import Notices from './Notices.svelte';
  import Landing from './Landing.svelte';
  import { nintendoStage } from './nintendo';
  import { motorsShow, panelsShow, playstationStage } from './playstation';
  import { getScreen } from './screen-state.svelte';
  import type { Motor, TriggerMotor } from '../vibrate';
  import { inApp } from './window';
  import { xboxMotorsShow, xboxStage } from './xbox';

  const controllers = getControllers();
  const screen = getScreen();
  const writes = getPadWrites();
  const gamepad = getGamepad();

  const devices = $derived(screen.shownOf(controllers));
  const chosen = $derived(devices.find((c) => c.info.id === screen.chosen));
  /** The PlayStation stage the chosen pad gets, as what it presents as, or Nintendo's, or
   * Xbox's. */
  const playstation = $derived(playstationStage(chosen, screen));
  const nintendo = $derived(nintendoStage(chosen, screen));
  const xbox = $derived(
    xboxStage(
      chosen,
      screen,
      (info) => info.source === 'gamepad' && gamepad.listsTriggerRumble(info.id)
    )
  );

  /** Whether a pad is shown: the chosen one, or every one in All. */
  const padShown = $derived(chosen !== undefined || (screen.all && devices.length > 0));
  /** What only a pad shows, which loads once the page has painted (see later.svelte.ts). Until it
   * is in, the stage says it is getting ready over the empty pad. */
  const parts = $derived(laterParts());
  // Should that load have failed, a pad shown tries it again.
  $effect(() => {
    if (padShown) void loadLater();
  });

  /** Whether the phone's layout is on, where the PlayStation stage lays its trigger test in one
   * panel under the drawing. */
  let phone = $state(false);
  onMount(() => {
    const query = matchMedia('(max-width: 44.99em)');
    const update = () => (phone = query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  });

  /** Whether the stage keeps to the window, as it does from a tablet's size up. */
  const roomy = new MediaQuery('(min-height: 28em) and (min-width: 45em)');
  /** The stage's width and height; and the cards' column's width when they stand one under another
   * (Cards.svelte): the Sticks card's, or 0 for a pad without sticks, whose column is a card's own
   * width, 36rem, or until it is known. */
  let stageWidth = $state(0);
  let stageHeight = $state(0);
  let column = $state(0);
  /** The cards' column beside the drawing, the least room the drawing and Motion under it keep
   * beside that column, the width of a card two to a row, the least a card is in one row, and
   * Motion's there and beside, where its traces stand beside its pad (Cards.svelte), and the most
   * the stage's content spans, in rem; the stage's least padding at its sides and its padding over
   * and under, the gap between its columns and the gap between its rows, in pixels, as the styles
   * set them. */
  const BESIDE_REM = 26;
  const LEFT_REM = 30;
  const PAIR_REM = 19;
  const LINED_REM = 18;
  const MOTION_REM = 32;
  const MAX_REM = 100;
  const PADDING_PX = 32;
  const PADDING_BLOCK_PX = 26;
  const GAP_PX = 14;
  const ROW_GAP_PX = 10;
  /** About how tall the heading is, and the cards at the stage's foot, in one row and two to a row
   * with Motion, whose traces stand under its pad there, or without it, as a DualSense's are, in
   * rem: what the stage weighs where the cards go, before they are laid out. */
  const HEAD_REM = 2.625;
  const LINED_TALL_REM = 16;
  const PAIRED_TALL_REM = 35.25;
  const PAIRED_SHORT_REM = 27;
  /** Whether the chosen pad has cards past Sticks and Buttons, Polling rate or Motion, which the
   * source shows where it measures them (Cards.svelte). */
  const more = $derived(
    chosen !== undefined &&
      (chosen.info.capabilities.reportRate !== 'none' || chosen.info.motion !== undefined)
  );
  /** The root's font size, which the rem constants are in. */
  const remPx = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  /** The drawing's height beside the cards, about 55% of the stage's, as large as the stage keeps
   * it there, but never under a meter's readable height, or on Nintendo's and Xbox's stages what
   * keeps the connection and battery readable between the shoulders. */
  const besideTall = (height: number, rem: number) =>
    Math.min(Math.max((nintendo || xbox ? 17 : 12) * rem, 0.55 * height), 30 * rem);
  /**
   * How the cards stand. For a pad with Polling rate or Motion too: at the stage's foot, under the
   * drawing in its middle, all in one row where they fit side by side, or else two to a row,
   * wherever the stage is tall enough that the drawing keeps at least the size it would have
   * beside them; otherwise beside the drawing, in a column of their own, where the drawing and
   * Motion under it keep their room beside the column, on a stage that keeps to the window. For
   * any other pad, under the drawing, two to a row where two fit side by side. Elsewhere one
   * under another, as on a phone. Only from the stage's size, as far as the content spans, and
   * which cards the pad has, so nothing a pad sends changes it.
   */
  const arrangement = $derived.by((): 'lined' | 'beside' | 'paired' | 'column' => {
    if (chosen === undefined || phone || stageWidth === 0) return 'column';
    const rem = remPx();
    const width = Math.min(stageWidth - PADDING_PX, MAX_REM * rem);
    const pairs = width >= 2 * PAIR_REM * rem + GAP_PX;
    if (!more) return pairs ? 'paired' : 'column';
    // In one row, Sticks or what stands in its place, Buttons and Polling rate, each 18rem at
    // least, and Motion.
    const { info } = chosen;
    const narrow = 2 + (info.capabilities.reportRate !== 'none' ? 1 : 0);
    const moved = info.motion !== undefined;
    const cards = narrow + (moved ? 1 : 0);
    const row = (narrow * LINED_REM + (moved ? MOTION_REM : 0)) * rem + (cards - 1) * GAP_PX;
    const foot = width >= row ? 'lined' : pairs ? 'paired' : 'column';
    const left = width - GAP_PX - BESIDE_REM * rem;
    if (!roomy.current || left < LEFT_REM * rem) return foot;
    const height = stageHeight - PADDING_BLOCK_PX;
    const tall = foot === 'lined' ? LINED_TALL_REM : moved ? PAIRED_TALL_REM : PAIRED_SHORT_REM;
    const under = height - (HEAD_REM + tall) * rem - 2 * ROW_GAP_PX;
    const atFoot = drawingWidth(chosen, width, under, rem);
    return atFoot >= drawingWidth(chosen, left, besideTall(height, rem), rem) ? foot : 'beside';
  });
  const lined = $derived(arrangement === 'lined');
  const beside = $derived(arrangement === 'beside');
  const paired = $derived(arrangement === 'paired');
  /** Beside the cards, the drawing's column and the drawing's height: the column as wide as the
   * drawing with its meters, or as Motion under it needs for its traces to stay beside its pad,
   * so the drawing and the cards stand together in the stage's middle rather than at its ends;
   * and the drawing as tall as the stage keeps it there, or as its column's width allows, so
   * Motion stands right under it. */
  const besideBox = $derived.by(() => {
    if (!beside || chosen === undefined) return undefined;
    const rem = remPx();
    const width = Math.min(stageWidth - PADDING_PX, MAX_REM * rem);
    const left = width - GAP_PX - BESIDE_REM * rem;
    const drawn = drawingWidth(chosen, left, besideTall(stageHeight - PADDING_BLOCK_PX, rem), rem);
    return {
      left: Math.min(left, Math.max(cellWidth(chosen, drawn, rem), MOTION_REM * rem)),
      tall: drawn / aspect(chosen)
    };
  });
  /** The heading's height, and the cards' two to a row or in one, as laid out: the drawing takes
   * the stage's height they leave, with the gaps between them, so the cards stand at its foot. A
   * panel's row is not counted, so one that opens moves the cards down rather than shrink the
   * drawing; and while it shows, the cards it moves aside (Cards.svelte) are, as last laid out
   * without it, so the drawing keeps its size. */
  let headBox = $state<readonly ResizeObserverSize[]>([]);
  let cardsBox = $state<readonly ResizeObserverSize[]>([]);
  let laidOut = 0;
  const around = $derived.by(() => {
    const head = headBox[0]?.blockSize ?? 0;
    const cards = cardsBox[0]?.blockSize ?? 0;
    if (!paired && !lined) return (laidOut = 0);
    if (!panelled && head > 0 && cards > 0) laidOut = head + cards + 2 * ROW_GAP_PX;
    return laidOut;
  });

  /** Whether the light panel and the trigger test can show for the chosen pad: not while the
   * Gamepad API reads it, where Light and Triggers choose WebHID on it instead. */
  const panels = $derived(chosen !== undefined && panelsShow(chosen.info));
  /** Whether the light panel shows, as Light sets it. */
  const lit = $derived(panels && screen.lightOpen);
  /** Whether the source reading the chosen pad can rumble its trigger motors, on Xbox's
   * stage. */
  const triggerMotors = $derived(
    xbox && chosen !== undefined && writes.support(chosen.info, 'triggerRumble') !== 'none'
  );
  /** Whether the motor test can show for the chosen pad: as the other panels, and through the
   * Gamepad API too, where the browser rumbles the pad; and on Xbox's stage wherever its source
   * plays any of its motors, its grips' or its triggers' (xbox.ts). */
  const motorPanels = $derived(
    chosen !== undefined &&
      (xbox
        ? xboxMotorsShow(
            chosen.info,
            writes.support(chosen.info, 'rumble') !== 'none' || triggerMotors
          )
        : motorsShow(chosen.info, writes.support(chosen.info, 'rumble') !== 'none'))
  );
  /** Whether Vibrate shows the motor test on the PlayStation, Nintendo or Xbox stage; whether it
   * is in the row under the drawing, as on a stage wider than a phone's; whether it is one note
   * there, where the source reading the pad cannot play its motors yet; and whether it plays
   * tones. */
  const motorTest = $derived(
    (playstation !== undefined || nintendo !== undefined || xbox) &&
      motorPanels &&
      screen.motorsOpen
  );
  const motoring = $derived(motorTest && !phone);
  const motors = $derived(chosen && writes.motors(chosen.info));
  const motorNoted = $derived(motoring && motors?.support === 'none' && !triggerMotors);
  /** Whether Triggers shows the trigger test on a DualSense's stage, unless the motor test has the
   * row under the drawing, which the two take in turn. */
  const triggerTest = $derived(
    playstation === 'dualsense' && panels && screen.triggersOpen && !motorTest
  );
  /** Whether the trigger test is in the row under the drawing, as it is on a stage wider than a
   * phone's; and whether it is one note there, where the source reading the pad cannot set the
   * effects yet. */
  const testing = $derived(triggerTest && !phone);
  const noted = $derived(
    testing && chosen !== undefined && writes.support(chosen.info, 'triggers') === 'none'
  );
  /** Whether the row under the drawing shows, which the stage's panels open in. */
  const panelled = $derived(
    playstation !== undefined ? lit || testing || motoring : (lit && !!nintendo) || motoring
  );
  /** The motors the vibration test is playing on a pad, or `still` between its steps, which its
   * drawing shows in its grips while the test plays (see vibrate.ts), or the one the motor test
   * plays, an Xbox pad's trigger motors among them. */
  function motorsOf(c: Controller): Motor | TriggerMotor | 'still' | undefined {
    const playing = screen.vibrating;
    if (playing?.device === c.info.id) return playing.on ? playing.motor : 'still';
    const motor = writes.playing;
    if (motor?.device !== c.info.id) return undefined;
    return motor.part === 'trigger' ? `${motor.side}-trigger` : motor.side;
  }

  /** The lights a pad's drawing shows: what padbench set; the player lights as the pad says they
   * are, where its source reads them, unlit until it has; and the Home ring as padbench last left
   * it, which no pad reports. */
  function lightsOf(c: Controller) {
    const set = writes.of(c.info.id);
    if (!c.info.playerLights) return set;
    const { lit: players, flashing } = c.playerLights ?? {};
    return { ...set, players, flashing, home: writes.home(c.info.id) };
  }

  /** The triggers' labels, as their columns name them: by the pad's labels. */
  function triggerLabels(c: Controller, labelling: Labelling): Record<Side, string> {
    const label = (id: TriggerId) => {
      const axis = c.info.axes.find((a) => a.id === id);
      return axis ? deviceLabel(axis, labelling) : '';
    };
    return { left: label('left_trigger'), right: label('right_trigger') };
  }

  // The sources that read pads, which the keyboard does not until keyboard mode is on.
  const statuses = $derived(
    Object.entries(controllers.sources).filter(([kind]) => kind !== 'keyboard')
  );
  /** Whether no source can read controllers here at all. */
  const unavailable = $derived(
    statuses.length > 0 && statuses.every(([, status]) => status === 'unavailable')
  );
  /** Whether any source is reading, or about to: a source that has not said yet counts. */
  const reading = $derived(
    statuses.length === 0 ||
      statuses.some(([, s]) => s === 'starting' || s === 'live' || s === 'restarting')
  );

  /** Whether the stage is the website's landing: no pad yet, where a source is reading. */
  const landing = $derived(!inApp() && reading && !unavailable && !padShown);
  /** Whether "+" can add a controller the browser does not list, which the prompt says. */
  const addable = $derived(!inApp() && controllers.sources.webhid === 'live');

  const decoded = (c: Controller) => c.info.buttons.length > 0 || c.info.axes.length > 0;

  /** A drawing's width over its height, so it can be as large as the stage allows. */
  function aspect(c: Controller): number {
    const { layout, skin } = screen.drawn(c.info);
    const [, , w, h] = viewBoxOf(layout, skin);
    return w / h;
  }

  /** The empty pad's width over its height. */
  const GHOST_ASPECT = (() => {
    const [, , w, h] = viewBoxOf('pad');
    return w / h;
  })();

  /** The room kept on each side of a drawing with trigger meters, in rem: a meter and its gap. */
  const SIDE_REM = 3;
  /** Whether a pad's drawing has trigger meters beside it (meters.ts). */
  const metered = (c: Controller) => stageMeters(c, screen).length > 0;

  /** A pad's drawing's width in a box of this size, as the drawing sizes itself (.frame, below):
   * as large as its shape fits, leaving its meters their room beside it, and never more than
   * 62.5rem across. */
  function drawingWidth(c: Controller, width: number, height: number, rem: number): number {
    const { layout, skin } = screen.drawn(c.info);
    const room = metered(c)
      ? (width - 2 * SIDE_REM * rem) / (1 - 2 * marginOf(layout, skin))
      : width;
    return Math.max(0, Math.min(width, room, height * aspect(c), 62.5 * rem));
  }

  /** How wide a box a pad's drawing of this width needs, with its meters' room. */
  function cellWidth(c: Controller, drawn: number, rem: number): number {
    if (!metered(c)) return drawn;
    const { layout, skin } = screen.drawn(c.info);
    return Math.max(drawn, drawn * (1 - 2 * marginOf(layout, skin)) + 2 * SIDE_REM * rem);
  }

  /** Columns for every controller at once: about as many as rows. */
  const columns = $derived(Math.max(1, Math.ceil(Math.sqrt(devices.length))));

  /** A drawing's heading in All: its controller is chosen, and the details panel comes back. */
  function pick(c: Controller): void {
    screen.choose(c.info.id);
    screen.panelOpen = true;
  }
</script>

<!-- An actuator's card in the motor test, each pad's its own, so one closing stops what it
     played; on Xbox's stage, with the side's trigger motor under its grip's. -->
{#snippet motorCard(controller: Controller, side: Side)}
  {#key controller.info.id}
    <div class="test {side === 'left' ? 'l2t' : 'r2t'}">
      {#if parts}
        <parts.MotorTest
          {controller}
          {side}
          triggers={xbox ? triggerLabels(controller, screen.drawn(controller.info)) : undefined}
        />
      {/if}
    </div>
  {/key}
{/snippet}

<!-- The motor test as one note across the row, where the source reading the pad cannot play its
     motors yet. -->
{#snippet motorNote()}
  <section class="note cut" role="group" aria-labelledby="motor-note" data-motor-note>
    <h3 id="motor-note">{m.vibrate()}</h3>
    {#if parts}
      <parts.PanelSource sets="motors" />
    {/if}
  </section>
{/snippet}

<!-- What the pad did not take, a tone or a rumble, said once for the pad, under both motor cards:
     there for screen readers from the start, so it is said as it changes. -->
{#snippet motorSaid(controller: Controller)}
  <p class="said" role="status">
    {#if motors?.tones}
      {writes.failedOn(controller.info.id, 'tones') ? m.motors_failed() : ''}
    {:else}
      {writes.failedOn(controller.info.id, 'motors') ? m.motors_rumble_failed() : ''}
    {/if}
  </p>
  <!-- Why a DualSense plays no frequencies, where it plays none, once under both cards too. -->
  {#if parts}
    <parts.FrequencyNote {controller} />
  {/if}
{/snippet}

<!-- A trigger's card in the trigger test, each pad's its own, so one closing puts back what it
     set. -->
{#snippet test(controller: Controller, side: Side, labels: Record<Side, string>)}
  {#key controller.info.id}
    <div class="test {side === 'left' ? 'l2t' : 'r2t'}">
      {#if parts}
        <parts.TriggerTest {controller} {side} {labels} />
      {/if}
    </div>
  {/key}
{/snippet}

<main
  class="stage"
  class:all={screen.all}
  class:placed={parts !== undefined && chosen !== undefined && !screen.all}
  class:lined
  class:beside
  class:paired
  class:landing
  class:ps={playstation !== undefined}
  class:ns={nintendo !== undefined}
  class:xs={xbox}
  class:panelled
  id="stage"
  style:--side="{SIDE_REM}rem"
  style:--column={column > 0 ? `${column}px` : undefined}
  style:--left={besideBox && `${besideBox.left}px`}
  style:--tall={besideBox && `${besideBox.tall}px`}
  style:--around={around > 0 ? `${around}px` : undefined}
  bind:clientWidth={stageWidth}
  bind:clientHeight={stageHeight}
  data-section={screen.section}
  aria-labelledby={CONTROLLERS_HEADING}
>
  <!-- Takes focus from script only, when the control a keyboard user was on goes away. -->
  <h2 id={CONTROLLERS_HEADING} class="visually-hidden" tabindex="-1">{m.controllers_heading()}</h2>

  {#if parts && screen.all && devices.length > 0}
    <div class="everyone" style:--columns={columns}>
      {#each devices as controller (controller.info.id)}
        {@const drawn = screen.drawn(controller.info)}
        <figure>
          <figcaption>
            <button type="button" onclick={() => pick(controller)}>
              {devices.indexOf(controller) + 1}
              {nameOf(controller, controllers)}
            </button>
          </figcaption>
          {#if decoded(controller)}
            <parts.LivePad
              {controller}
              layout={drawn.layout}
              labels={drawn.labels}
              skin={drawn.skin}
              lights={lightsOf(controller)}
            />
          {/if}
        </figure>
      {/each}
    </div>
  {:else if parts && chosen}
    {@const drawn = screen.drawn(chosen.info)}
    <!-- The pad's name, which opens its Controller tab, with its tools at the heading's end. -->
    <div class="head" bind:borderBoxSize={headBox}>
      <parts.PadName controller={chosen} />
      <parts.PadTools />
    </div>
    <div class="drawing">
      {#if decoded(chosen)}
        <div
          class="frame"
          class:metered={metered(chosen)}
          style:--aspect={aspect(chosen)}
          style:--inset={marginOf(drawn.layout, drawn.skin)}
        >
          <parts.LivePad
            controller={chosen}
            layout={drawn.layout}
            labels={drawn.labels}
            skin={drawn.skin}
            lights={lightsOf(chosen)}
            lens={writes.counting === chosen.info.id}
            motors={motorsOf(chosen)}
            asked={screen.located?.id === chosen.info.id ? screen.located.control : undefined}
          />
          <parts.PressTimes controller={chosen} />
          <!-- On Nintendo's stage its triggers only click, and have none. -->
          {#if metered(chosen)}
            <parts.TriggerMeters
              controller={chosen}
              effects={playstation ? writes.of(chosen.info.id) : {}}
            />
          {/if}
          <parts.PadStatus
            controller={chosen}
            board={!isPad(drawn.layout)}
            at={drawn.skin && DRAWINGS[drawn.skin].status}
          />
        </div>
      {:else}
        <p class="message">{m.not_decoded()}</p>
      {/if}
    </div>
    {#if playstation}
      <!-- On a phone, the trigger test in one panel under the drawing, or the motor test in its
           place. -->
      {#if phone && triggerTest}
        <div class="trigger-panel cut" role="group" aria-label={m.toolbar_triggers()}>
          {#key chosen.info.id}
            <parts.TriggerTest
              controller={chosen}
              side="left"
              labels={triggerLabels(chosen, drawn)}
              choose
            />
          {/key}
        </div>
      {:else if phone && motorTest}
        <div class="motor-panel">
          {#key chosen.info.id}
            <parts.MotorTest controller={chosen} side="left" choose />
          {/key}
        </div>
      {/if}
      <!-- The row the stage's panels open in, under the drawing, while one shows: the light
           panel, and while Triggers shows the trigger test on a stage wider than a phone's, a card
           for each trigger with the light panel between them, or one note across the row where
           the source cannot set the effects yet. Each comes in the order it stands in, so Tab and
           screen readers go from L2 through the light panel to R2. Where the panel goes under
           them, Tab follows the rows as they stand instead, by the reading flow set here, which
           svelte-check does not know as CSS yet. -->
      {#if panelled}
        <div
          class="row"
          class:lit
          class:testing={(testing && !noted) || (motoring && !motorNoted)}
          class:noted={noted || motorNoted}
          style:reading-flow="grid-rows"
        >
          {#if motorNoted}
            {@render motorNote()}
          {:else if motoring}
            {@render motorCard(chosen, 'left')}
          {:else if noted}
            <section class="note cut" role="group" aria-labelledby="trigger-note" data-trigger-note>
              <h3 id="trigger-note">{m.toolbar_triggers()}</h3>
              <parts.PanelSource sets="triggers" />
            </section>
          {:else if testing}
            {@render test(chosen, 'left', triggerLabels(chosen, drawn))}
          {/if}
          {#if lit}
            <div class="light">
              {#key chosen.info.id}
                <parts.LightPanel controller={chosen} pad={playstation} />
              {/key}
            </div>
          {/if}
          {#if motoring}
            {#if !motorNoted}
              {@render motorCard(chosen, 'right')}
              {@render motorSaid(chosen)}
            {/if}
          {:else if testing && !noted}
            {@render test(chosen, 'right', triggerLabels(chosen, drawn))}
            <!-- A write the pad did not take, said once for the pad, under both cards: there for
                 screen readers from the start, so it is said as it changes. -->
            <p class="said" role="status">
              {writes.failedOn(chosen.info.id, 'triggers') ? m.effect_failed() : ''}
            </p>
          {/if}
        </div>
      {/if}
    {:else if nintendo || xbox}
      <!-- On a phone, the motor test in one panel under the drawing, a card of its own, on Xbox's
           stage each side's trigger motor under its grip's. -->
      {#if phone && motorTest}
        <div class="motor-panel">
          {#key chosen.info.id}
            <parts.MotorTest
              controller={chosen}
              side="left"
              choose
              triggers={xbox ? triggerLabels(chosen, drawn) : undefined}
            />
          {/key}
        </div>
      {/if}
      <!-- The row the stage's panels open in, under the drawing, while one shows: Nintendo's
           light panel, and while Vibrate shows the motor test on a stage wider than a phone's, a
           card for each side's motors with the light panel between them, or one note across the
           row where the source cannot play them yet, as on the PlayStation stage. Xbox's stage
           has no light panel, since Windows runs the guide light. -->
      {#if panelled}
        <div
          class="row"
          class:lit={lit && !!nintendo}
          class:testing={motoring && !motorNoted}
          class:noted={motorNoted}
          style:reading-flow="grid-rows"
        >
          {#if motorNoted}
            {@render motorNote()}
          {:else if motoring}
            {@render motorCard(chosen, 'left')}
          {/if}
          {#if lit && nintendo}
            <div class="light">
              {#key chosen.info.id}
                <parts.SwitchLightPanel controller={chosen} />
              {/key}
            </div>
          {/if}
          {#if motoring && !motorNoted}
            {@render motorCard(chosen, 'right')}
            {@render motorSaid(chosen)}
          {/if}
        </div>
      {/if}
    {/if}
    <div class="cards placed" bind:borderBoxSize={cardsBox}>
      <Cards controller={chosen} {lined} {beside} {paired} quiet={panelled} bind:column />
    </div>
  {:else}
    <div class="empty" class:landing>
      <!-- What to do, over an empty pad, only its outline, where one will be drawn. -->
      <div class="prompt">
        {#if padShown}
          <p class="message">{m.stage_loading()}</p>
        {:else if unavailable}
          <p class="message">{m.status_unavailable()}</p>
        {:else if landing}
          <Landing />
        {:else if reading}
          <p class="message">{m.connect_prompt()}</p>
        {/if}
        {#if addable && !unavailable && !padShown}
          <p class="add-hint" data-add-hint>{m.stage_add_webhid()}</p>
        {/if}
      </div>
      <div class="ghost-box">
        <div class="ghost" aria-hidden="true" data-empty-pad style:--aspect={GHOST_ASPECT}>
          <!-- The pad with Xbox labels, in its frame alone, so the page paints it without
               loading every other drawing, which come with what only a pad shows. -->
          <PadFrame layout="pad"><Pad pad={PADS.xbox} labels="xbox" /></PadFrame>
        </div>
      </div>
    </div>
    <!-- The cards, waiting, so the screen keeps its shape before and after a pad connects. -->
    <div class="cards">
      <Cards about={landing} />
    </div>
  {/if}

  <div class="notices">
    <Notices />
  </div>
</main>

<style>
  @layer components {
    .stage {
      grid-area: stage;
      position: relative;
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: auto minmax(0, 1fr) auto;
      grid-template-areas:
        'head'
        'draw'
        'cards';
      gap: 10px 14px;
      min-block-size: 0;
      padding-block: 12px 14px;
      /* What it holds spans 100rem at most, in its middle, so on a very wide screen the drawing
         and the cards stay together. */
      padding-inline: max(16px, (100% - 100rem) / 2);
      background-color: var(--bg);
      background-image: radial-gradient(
        color-mix(in oklab, var(--text) 9%, transparent) 1px,
        transparent 1.3px
      );
      background-size: 18px 18px;
      container-type: inline-size;
    }

    .stage.all {
      grid-template-columns: minmax(0, 1fr);
      grid-template-areas: 'draw';
      grid-template-rows: minmax(0, 1fr);
    }

    /* The drawing's cell is a size container, so the drawing takes the largest box of its shape
       that fits, and never more than 62.5rem across. Where the page scrolls instead, it has no
       height of its own, so only its width counts. */
    .drawing {
      grid-area: draw;
      display: grid;
      place-items: center;
      min-block-size: 0;
      container-type: inline-size;
    }

    /* The drawing with what is drawn on it, the trigger meters and the connection and battery,
       is not for selecting (see base.css). */
    .frame {
      position: relative;
      inline-size: min(100cqi, 62.5rem);
      container-type: inline-size;
      user-select: none;
    }

    /* A drawing with trigger meters keeps room on each side for them: --side, a meter and its gap,
       less the --inset of its box the drawing leaves empty there, where they stand. Solved for
       the drawing's width, that is the cell less twice --side, over 1 less twice --inset, or the
       whole cell where the empty margin holds the meters already. */
    .frame.metered {
      inline-size: min(100cqi, (100cqi - 2 * var(--side)) / (1 - 2 * var(--inset, 0)), 62.5rem);
    }

    .cards {
      grid-area: cards;
    }

    /* The name at the heading's start, the pad tools at its end; where the two do not fit on one
       line, the tools go under the name, at its start, rather than cut the name short. */
    .head {
      grid-area: head;
      display: flex;
      flex-wrap: wrap;
      align-items: start;
      justify-content: space-between;
      gap: 6px 16px;
      min-inline-size: 0;
    }

    .head > :global(.pad-name) {
      flex: 0 1 auto;
    }

    .head > :global(.pad-tools) {
      flex: none;
    }

    .everyone {
      grid-area: draw;
      display: grid;
      grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
      align-content: center;
      gap: 12px;
      min-block-size: 0;
      overflow: auto;
    }

    figure {
      display: grid;
      justify-items: center;
      gap: 6px;
      margin: 0;
    }

    figcaption button {
      border: 1px solid var(--border-subtle);
      background: var(--surface-raised);
      padding-block: 4px;
      padding-inline: 10px;
      color: var(--text);
    }

    figcaption button:hover {
      background: var(--accent-soft);
    }

    /* With no controller, an empty pad's outline, where one will be drawn, and what to do under
       it. */
    .empty {
      grid-area: draw;
      display: grid;
      grid-template-rows: auto minmax(0, 1fr);
      justify-items: center;
      gap: 8px;
      /* Where the page scrolls instead, as on a phone, the outline needs a height of its own. */
      min-block-size: 22rem;
    }

    .ghost-box {
      display: grid;
      place-items: start center;
      inline-size: 100%;
      min-block-size: 10rem;
      container-type: size;
    }

    .ghost {
      inline-size: min(100cqi, calc(100cqb * var(--aspect)), 40rem);
      opacity: 0.55;
      pointer-events: none;
      --pad-body: transparent;
      --pad-button: transparent;
      --pad-label: color-mix(in oklab, var(--text-muted), transparent 50%);
      --pad-edge: var(--border);
    }

    /* No shadow or printed icons, and no trigger's fill, which rests behind its shoulder, where
       only a solid shoulder hides it. */
    .ghost :global(:is(.shadow, .print, .rise)) {
      display: none;
    }

    .ghost :global(:is(.body, .cap, .outline, .ball, .hub, .rim, .plate)) {
      stroke-dasharray: 6 5;
    }

    .prompt {
      display: grid;
      align-content: start;
      justify-items: center;
      gap: 12px;
      max-inline-size: 36rem;
      padding: 12px;
      text-align: center;
    }

    .message {
      margin: 0;
      font-size: 16px;
      font-weight: 600;
    }

    /* That "+" adds a controller the browser does not list, under what to do. */
    .add-hint {
      margin: 0.5rem 0 0;
      font-size: 13px;
      color: var(--text-muted);
      text-wrap: balance;
    }

    /* The website's landing is wider, so its heading keeps to one line where the stage allows. */
    .landing .prompt {
      max-inline-size: 50rem;
    }

    /* Where the stage keeps to one screen and the landing is taller still, it scrolls rather than
       run under the cards. */
    @media (min-width: 45em) {
      .empty.landing {
        overflow-y: auto;
      }
    }

    /* Notices sit over the foot of the drawing, so nothing moves when one appears. */
    .notices {
      grid-area: draw;
      align-self: end;
      z-index: 3;
      display: grid;
      justify-items: center;
      pointer-events: none;
    }

    .notices > :global(*) {
      pointer-events: auto;
    }

    /* The PlayStation stage: the drawing, with its trigger meters beside it, and while a panel
       shows, the row it opens in between the drawing and the cards: the light panel, or the
       trigger test or the motor test. The drawing's row keeps at least 12rem, so its meters keep a
       readable height: where the stage has less, it scrolls (see the last resort below). */
    .stage.ps:not(.all) {
      grid-template-rows: auto minmax(12rem, 1fr) auto;
    }

    .stage.ps.panelled:not(.all) {
      grid-template-rows: auto minmax(12rem, 1fr) auto auto;
      grid-template-areas:
        'head'
        'draw'
        'row'
        'cards';
    }

    /* Nintendo's stage, and Xbox's: the drawing, with Xbox's trigger meters beside it, and while
       a panel shows, the row it opens in, as on the PlayStation stage. The drawing stays tall
       enough to keep the connection and battery readable between its shoulders, so on a window
       too short for both panels the stage scrolls, as the PlayStation stage does. */
    .stage:is(.ns, .xs):not(.all) {
      grid-template-rows: auto minmax(17rem, 1fr) auto;
    }

    .stage:is(.ns, .xs).panelled:not(.all) {
      grid-template-rows: auto minmax(17rem, 1fr) auto auto;
      grid-template-areas:
        'head'
        'draw'
        'row'
        'cards';
    }

    /* From a tablet's width up, a pad's cards are the stage's own grid items (Cards.svelte): one
       under another under the drawing and any panel's row, each as wide as the cards' column, the
       Sticks card's width, in the stage's middle. */
    @media (min-width: 45em) {
      .cards.placed {
        display: contents;
      }

      .stage.placed:not(.all) {
        --column: 36rem;
        grid-template-columns: minmax(0, 1fr) min(100%, var(--column)) minmax(0, 1fr);
        grid-template-areas:
          'head head head'
          'draw draw draw'
          '. buttons .'
          '. sticks .'
          '. rate .'
          '. motion .';
      }

      .stage.placed.panelled:not(.all) {
        grid-template-areas:
          'head head head'
          'draw draw draw'
          'row row row'
          '. buttons .'
          '. sticks .'
          '. rate .'
          '. motion .';
      }

      /* Two to a row, where two fit side by side, or all in one row, where the four do (see
         arrangement): the cards in a block of their own under the drawing and any panel's row,
         Sticks beside Buttons and Polling rate beside Motion, or the four side by side, in the
         stage's middle (Cards.svelte). */
      .stage.placed:is(.paired, .lined):not(.all) {
        grid-template-columns: minmax(0, 1fr);
        grid-template-areas:
          'head'
          'draw'
          'cards';
      }

      .stage.placed:is(.paired, .lined).panelled:not(.all) {
        grid-template-areas:
          'head'
          'draw'
          'row'
          'cards';
      }

      .stage.placed:is(.paired, .lined):not(.all) .cards.placed {
        display: block;
        grid-area: cards;
        min-inline-size: 0;
      }
    }

    /* The light panel alone, centred under the drawing. */
    .row {
      grid-area: row;
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
      grid-template-areas: '. light .';
      align-items: center;
      gap: 10px 14px;
      min-inline-size: 0;
    }

    .light {
      grid-area: light;
      display: grid;
      justify-items: center;
      min-inline-size: 0;
    }

    /* While Triggers shows the trigger test, a card for each trigger, each under its own side, L2
       on the left whatever the page's direction, with the light panel between them, all as tall
       as the tallest. */
    .row.testing {
      grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
      grid-template-areas: 'l2t light r2t';
      align-items: stretch;
    }

    .row.testing:not(.lit) {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      grid-template-areas: 'l2t r2t';
    }

    :global([dir='rtl']) .row.testing {
      grid-template-areas: 'r2t light l2t';
    }

    :global([dir='rtl']) .row.testing:not(.lit) {
      grid-template-areas: 'r2t l2t';
    }

    /* Between the cards, the light panel is a little narrower than its own, so they keep two
       columns of settings. */
    .row.testing .light {
      inline-size: 20rem;
    }

    /* Where they would keep only one, it goes under them instead. */
    @container (width < 55rem) {
      .row.testing.lit {
        grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
        grid-template-areas:
          'l2t r2t'
          'light light';
      }

      :global([dir='rtl']) .row.testing.lit {
        grid-template-areas:
          'r2t l2t'
          'light light';
      }

      .row.testing .light {
        inline-size: auto;
      }
    }

    .test {
      display: grid;
      min-inline-size: 0;
    }

    .l2t {
      grid-area: l2t;
    }

    .r2t {
      grid-area: r2t;
    }

    /* A write the pad did not take, and why a DualSense plays no frequencies, each in a line of its
       own across the row, under the cards. */
    .row > :global(.motor-hint) {
      grid-column: 1 / -1;
    }

    .row .said {
      grid-column: 1 / -1;
      margin: 0;
      font-size: 12px;
      color: var(--text-muted);
    }

    /* With nothing to say, it takes no room and adds no gap, but stays for screen readers, so
       what it says next is heard. */
    .row .said:empty {
      position: absolute;
      inset-block-start: 0;
      inline-size: 1px;
      block-size: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }

    /* Where the source reading the pad cannot set the effects yet, one note across the row says
       so, over the light panel. */
    .row.noted {
      display: flex;
      flex-direction: column;
      align-items: stretch;
    }

    .note {
      --c: 9px;
      --cut-fill: var(--surface);
      --cut-line: var(--border-subtle);
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px 12px;
      padding: 10px 12px;
    }

    .note h3 {
      margin: 0;
      font-size: 11px;
      font-weight: 650;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--text-muted);
    }

    /* The phone's trigger panel, under the drawing. */
    .trigger-panel {
      grid-area: trig;
      display: grid;
      gap: 8px;
      padding: 10px 12px;
    }

    .motor-panel {
      grid-area: trig;
      display: grid;
    }

    @media (min-height: 28em) and (min-width: 45em) {
      .stage {
        container-type: size;
      }

      /* The drawing about a third of the stage's height, from the stage's size alone, so the cards
         under it, what the tester is for, have the rest, and nothing they or a panel show resizes
         it: never past 22rem, and never below a meter's readable height, or on Nintendo's and
         Xbox's stages what keeps the connection and battery readable between the shoulders. What
         is under it starts under it, and the stage scrolls when that needs more room than the
         window leaves. The landing's prompt, over the empty pad, takes what the cards leave. */
      .stage:not(.all, .landing),
      .stage.ps:not(.all, .landing),
      .stage:is(.ns, .xs):not(.all, .landing) {
        --draw: clamp(12rem, 33%, 22rem);
        grid-template-rows: auto var(--draw) auto;
        align-content: start;
        overflow-y: auto;
        overscroll-behavior: contain;
      }

      .stage:is(.ns, .xs):not(.all, .landing) {
        --draw: clamp(17rem, 33%, 22rem);
      }

      .stage.ps.panelled:not(.all),
      .stage:is(.ns, .xs).panelled:not(.all) {
        grid-template-rows: auto var(--draw) auto auto;
      }

      /* The empty pad's outline takes the drawing's room, its prompt over it. */
      .stage:not(.landing) .empty {
        min-block-size: 0;
      }

      .drawing {
        container-type: size;
      }

      .frame {
        inline-size: min(100cqi, calc(100cqb * var(--aspect)), 62.5rem);
      }

      .frame.metered {
        inline-size: min(
          100cqi,
          (100cqi - 2 * var(--side)) / (1 - 2 * var(--inset, 0)),
          calc(100cqb * var(--aspect)),
          62.5rem
        );
      }

      /* Where the stage is too short for the cards at its foot (see arrangement), they stand
         beside the drawing and under it, together in the stage's middle: at the drawing's end, in
         a column of 26rem, Sticks, Buttons and Polling rate one under another, and Motion right
         under the drawing, their column as wide as the drawing with its meters (--left, which the
         stage works out), with any panel's row between the drawing and Motion. The drawing keeps
         about 55% of the stage's height, or what its column's width allows (--tall), from the
         stage's size alone, however tall the cards grow beside it. */
      .stage.placed.beside:not(.all) {
        grid-template-columns: var(--left, minmax(0, 1fr)) 26rem;
        grid-template-rows: auto auto auto 1fr;
        grid-template-areas:
          'head head'
          'draw side'
          'motion side'
          '. side';
        justify-content: center;
      }

      .stage.placed.beside.panelled:not(.all) {
        grid-template-rows: auto auto auto auto 1fr;
        grid-template-areas:
          'head head'
          'draw side'
          'row side'
          'motion side'
          '. side';
      }

      .beside .drawing {
        align-self: start;
        block-size: var(--tall, clamp(12rem, 55cqb, 30rem));
      }

      .beside:is(.ns, .xs) .drawing {
        block-size: var(--tall, clamp(17rem, 55cqb, 30rem));
      }

      /* Under the drawing, as wide as its column, the trigger test's or the motor test's cards
         side by side, and the light panel under them, which has no room between them there. */
      .beside .row.testing.lit {
        grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
        grid-template-areas:
          'l2t r2t'
          'light light';
      }

      :global([dir='rtl']) .beside .row.testing.lit {
        grid-template-areas:
          'r2t l2t'
          'light light';
      }

      .beside .row.testing .light {
        inline-size: auto;
      }

      /* Two to a row under it, or in one row (see arrangement), the cards stand at the stage's foot
         and the drawing takes the height they and the heading leave (--around, which the stage
         measures), so it is as large as the stage allows; never less than about 45% of the
         stage's height, up to 30rem, where the cards need more, so the stage scrolls to them. */
      .stage:is(.paired, .lined):not(.all, .landing) {
        --draw: max(12rem, min(45%, 30rem), 100% - var(--around, 100%));
      }

      .stage:is(.paired, .lined):is(.ns, .xs):not(.all, .landing) {
        --draw: max(17rem, min(45%, 30rem), 100% - var(--around, 100%));
      }
    }

    /* On a phone, the Overview: the drawing and the cards, scrolling; with the details open, the
       drawing alone, made smaller above them. */
    @media (max-width: 44.99em) {
      .stage {
        grid-template-columns: minmax(0, 1fr);
        grid-template-rows: auto;
        grid-template-areas:
          'head'
          'draw'
          'cards';
        align-content: start;
        gap: 8px;
        padding-block: 8px;
        padding-inline: 10px;
        background-size: 14px 14px;
        overflow: auto;
        overscroll-behavior: contain;
      }

      /* The name over its tools, each with the stage's width, so a long name is not cut short
         beside them. */
      .head {
        flex-direction: column;
        align-items: start;
        gap: 6px;
      }

      .head > :global(.pad-name) {
        align-self: stretch;
      }

      .drawing {
        block-size: min(40dvh, calc((100vw - 20px) * 0.7));
        container-type: size;
      }

      /* Where the landing is taller than the screen, the outline under it keeps its own height,
         and the page scrolls to the cards. */
      .empty.landing {
        grid-template-rows: auto 11rem;
        min-block-size: auto;
      }

      .frame {
        inline-size: min(100cqi, calc(100cqb * var(--aspect)));
      }

      .frame.metered {
        inline-size: min(
          100cqi,
          (100cqi - 2 * var(--side)) / (1 - 2 * var(--inset, 0)),
          calc(100cqb * var(--aspect))
        );
      }

      .stage[data-section='details'] {
        grid-template-areas:
          'head'
          'draw';
        overflow: hidden;
      }

      .stage[data-section='details'] .cards {
        display: none;
      }

      /* The PlayStation stage on a phone, and Nintendo's and Xbox's: under the drawing the trigger
         panel or the motor panel, then the light panel, then the cards. */
      .stage:is(.ps, .ns, .xs):not(.all),
      .stage:is(.ps, .ns, .xs).panelled:not(.all) {
        grid-template-rows: auto;
        grid-template-areas:
          'head'
          'draw'
          'trig'
          'row'
          'cards';
      }

      .row {
        grid-template-columns: minmax(0, 1fr);
        grid-template-areas: 'light';
      }

      .stage:is(.ps, .ns, .xs)[data-section='details'] {
        grid-template-areas:
          'head'
          'draw';
      }

      .stage[data-section='details'] :is(.row, .trigger-panel, .motor-panel) {
        display: none;
      }
    }
  }
</style>
