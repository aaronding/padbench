<!--
  The stage (docs/plan.md, The stage): headed by the chosen controller's name, with its pad tools at
  the heading's end; its drawing, sized from the stage and the room the cards leave it, with a
  trigger meter beside each trigger, just outside the drawing, for which the stage keeps room, and
  the connection and battery between its shoulders; the cards (Cards.svelte), the stick circles
  among them; and notices over the drawing's foot, one at a time, all within 100rem in the stage's
  middle. For a pad with Polling rate or Motion, the cards stand at the stage's foot, under the
  drawing, in one row where they fit or else two to a row, wherever the stage is tall enough for the
  drawing to keep the size it would have beside them; where it is not, they stand beside the drawing
  and under it, together in the stage's middle, as much room at either side of them as at the other,
  and over them as under them: at its end, in a column of 26rem, Sticks, its circles over its
  figures, over Buttons, and Polling rate under them, the drawing in a column as wide as it with its
  meters, and Motion right under it, as wide as that column, level with Polling rate and as tall,
  the drawing as tall as Sticks over Buttons so the two rows line up; for a pad without Motion, the
  drawing about 55% of the stage's height. Elsewhere they stand under the drawing: two to a row
  where two fit side by side, in a block of their own, each 19rem wide, Sticks, its circles over its
  figures, beside Buttons, and Polling rate beside Motion, each row's two one height; or one under
  another, each as wide as the Sticks card, and where the stage is narrower than that card, Sticks
  with its circles over its figures, across the stage. Under the drawing, the cards take the room
  they need, since they are what the tester is for, and the drawing the height they leave, up to
  22rem one under another, and never wider than they are; where that leaves room to spare, the cards
  grow, up to 1.4 times, as long as the drawing, as wide as they are, still fits, and what is left
  after that is shared over the drawing, which stands right over them, and under them. Where the
  stage is short, the drawing grows smaller first, down to its least, and then the cards, as a
  whole, down to 85%, beside the drawing too, rather than have the stage scroll; past that, it
  scrolls. A pad that presents as a DualSense or a DualShock 4 gets the PlayStation stage, whose
  panels' cards stand among the cards, in Motion's place and Polling rate's, the two stepping aside,
  or where the stage has room for them all, in a row of their own right under the drawing
  (Cards.svelte): the light card, which Light in the pad tools opens, and on a DualSense the trigger
  test's, which Triggers opens, its effects drawn on the meters, or the motor test's, which Vibrate
  opens, the two in turn. The drawing keeps its size and place as one opens, and the cards their
  scale, unless the cards then need more room, when the drawing grows smaller, and then the cards,
  rather than have the stage scroll. A pad that presents as a Switch Pro Controller gets Nintendo's
  stage: no trigger meters, since ZL and ZR only click, and Nintendo's light card, which Light
  opens, and the motor test's, which Vibrate opens. A pad that presents as an Xbox pad with trigger
  motors gets Xbox's stage, arranged as Nintendo's, with no light card but with a trigger meter
  beside each trigger, its motor test's card holding each grip's motor and each trigger's (xbox.ts).
  All draws every controller at once instead, each under a heading of its own that chooses it, and
  the stage has none. With no controller, it says what to do over an empty pad, its outline only,
  where one will be drawn: what padbench is and to connect one (Landing.svelte), on the website and
  in the app alike, the pad playing a short demo in padbench's own parts, its face buttons, its
  d-pad and its sticks, three rounds of it and then a rest, which the cards play along with, each
  saying what it will show. On a phone held upright it scrolls with the page, the heading on one
  line where the pad's tools fit beside its name, the drawing as tall as it is drawn, then Buttons
  and Sticks, the panels' cards first under the drawing, the details in the phone's menu, which
  opens over it (PhoneMenu.svelte). On a phone held sideways it fills the screen and nothing
  scrolls: the heading over the drawing, and Sticks and Buttons beside them, each a column of its
  own, or a panel's card in their place. A pad that comes
  before what only a pad shows has loaded (later.svelte.ts) gets the empty pad's outline too,
  saying the stage is getting ready. A pad with no control padbench reads says so in place of its
  drawing, and one that sends nothing until it is set up through WebUSB, a Switch 2 Pro Controller,
  says what its setup waits for while it has sent nothing (PadSetup.svelte).
-->
<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import type { DeviceInfo } from '$lib/input/contract';
  import { getControllers, type Controller } from '$lib/input/controllers.svelte';
  import { getGamepad } from '$lib/input/gamepad';
  import { awaitsReports } from '$lib/input/setups.svelte';
  import { deviceLabel, type Labelling } from '$lib/model/labels';
  import type { TriggerId } from '$lib/model/triggers';
  import { m } from '$lib/paraglide/messages.js';
  import { CONTROLLERS_HEADING } from '../headings';
  import { nameOf } from '../names';
  import { stageMeters } from '../stage-meters';
  import { isPad, marginOf, viewBoxOf } from '../pad/layouts';
  import Pad from '../pad/Pad.svelte';
  import PadFrame from '../pad/PadFrame.svelte';
  import { PADS } from '../pad/pads';
  import { DRAWINGS } from '../pad/skins';
  import { getPadWrites, type Side } from '../pad-writes.svelte';
  import { onPhoneOrTablet } from '../pad-source';
  import Cards, { type PanelCard } from './Cards.svelte';
  import type { Arrangement, FitMemory, Room } from './fit';
  import Notices from './Notices.svelte';
  import Landing from './Landing.svelte';
  import { nintendoStage } from './nintendo';
  import { motorsShow, playstationStage } from './playstation';
  import { getScreen } from './screen-state.svelte';
  import { inApp } from './window';
  import { webHidRumbles, type Motor, type TriggerMotor } from '../vibrate';
  import { xboxMotorsShow, xboxStage } from './xbox';
  import { laterParts, loadLater } from '../later.svelte';

  let app = $state(false);
  onMount(() => {
    app = inApp();
  });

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

  /** Whether a phone is held upright, where the cards stand one under another, or sideways,
   * where they stand beside the drawing, each a column of its own. */
  const phone = $derived(screen.phone && !screen.sideways);
  const sideways = $derived(screen.sideways);
  /** Outside phones, use the unified scrollable card layout across the website, Focus mode, and
   * the desktop app so every feature card stays directly visible. */
  const pageView = $derived(!screen.phone);
  /** Whether the page runs on a phone or tablet, where no browser has WebHID, so unavailable
   * WebHID-only cards stay hidden instead of showing dead "Not measurable here" placeholders. */
  const mobile = $derived(screen.phone || onPhoneOrTablet());

  /** Whether the stage keeps to the window, as it does off a phone wherever the window is tall
   * enough. */
  const roomy = new MediaQuery('(min-height: 28em)');
  /** The stage's width and height; the cards' column's width when they stand one under another
   * (Cards.svelte): the Sticks card's, or 0 for a pad without sticks, whose column is a card's own
   * width, 36rem, or until it is known; and, as laid out at the cards' full size, whatever they are
   * scaled to (Cards.svelte), how tall the cards beside the drawing stand, for a pad with Motion
   * Sticks over Buttons and the row under them, or else the whole column, and how wide the cards'
   * block under it is. */
  let stageWidth = $state(0);
  let stageHeight = $state(0);
  let column = $state(0);
  let top = $state(0);
  let rest = $state(0);
  let span = $state(0);
  /** The most the stage's content spans, in rem, and the stage's least padding at its sides, in
   * pixels, as the styles set them. */
  const MAX_REM = 100;
  const PADDING_PX = 32;
  /** The root's font size, which the rem constants are in. */
  const remPx = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  /** What the stage's fit knows of the chosen pad (fit.ts), whose drawing keeps at least a meter's
   * readable height, or on Nintendo's and Xbox's stages what keeps the connection and battery
   * readable between the shoulders. */
  const fitted = $derived.by(
    () => parts && chosen && parts.fittedOf(chosen, screen, nintendo || xbox ? 17 : 12, SIDE_REM)
  );
  /** The stage as the fit works from it: as wide as its content spans, within its padding and
   * never past MAX_REM, and as tall as it is. */
  function roomOf(): Room {
    return { width: fitRoom, height: stageHeight, rem: remPx(), roomy: roomy.current };
  }
  /** How the cards stand (fit.ts), once what only a pad shows has loaded: one under another until
   * then, as on a phone, held either way. */
  const arrangement = $derived.by((): Arrangement => {
    if (!parts || !fitted || phone || sideways || stageWidth === 0) {
      return 'column';
    }
    return parts.arrange(fitted, roomOf());
  });
  /** The Sticks card's width with its circles beside its figures, as last laid out so one under
   * another; and whether the stage is narrower than that, where the card stands its circles over
   * its figures, as two to a row, across the stage, so it never runs past the stage's edge. Only
   * the width laid out that way counts, so the card standing the other way never changes it. */
  let wideColumn = $state(0);
  const squeezed = $derived(
    arrangement === 'column' &&
      !phone &&
      !sideways &&
      wideColumn > 0 &&
      stageWidth - PADDING_PX < wideColumn
  );
  $effect(() => {
    if (arrangement === 'column' && !phone && !sideways && !squeezed && column > 0)
      wideColumn = column;
  });
  /** The width the stage gives the cards' block under the drawing at their full size, so the
   * block is laid out the same whatever it is scaled to. */
  const fitRoom = $derived(
    stageWidth > 0 ? Math.min(stageWidth - PADDING_PX, MAX_REM * remPx()) : 0
  );
  const lined = $derived(arrangement === 'lined');
  const beside = $derived(arrangement === 'beside');
  const paired = $derived(arrangement === 'paired');
  /** How the drawing and the cards share the stage (fit.ts), as the custom properties its styles
   * read, from what the stage measures as laid out: the heading's height, and the cards' block
   * under the drawing, laid out at their full size whatever they are scaled to (Cards.svelte), so
   * neither moves with the scale; and what the fit remembers from one layout to the next. */
  let headBox = $state<readonly ResizeObserverSize[]>([]);
  let cardsBox = $state<readonly ResizeObserverSize[]>([]);
  const memory: FitMemory = {};
  const measures = $derived.by(() => ({
    arrangement,
    panels: panelCards.map((card) => card.key),
    head: headBox[0]?.blockSize ?? 0,
    cards: cardsBox[0]?.blockSize ?? 0,
    span,
    top,
    rest
  }));
  /** Whether the stage fits its drawing and cards to it: off a phone, where it keeps to the window. */
  const fits = $derived(!phone && !sideways && roomy.current && stageWidth > 0);
  /** Whether the panels' cards stand together with Polling rate and Motion, in a row of their own
   * under the drawing, where the stage has room for them all (fit.ts). */
  const together = $derived(
    parts && fitted && fits
      ? parts.together(fitted, roomOf(), { ...measures, together: false }, memory)
      : false
  );
  const fitStyle = $derived(
    parts && fitted && fits
      ? parts.fitStyle(fitted, roomOf(), { ...measures, together }, memory)
      : undefined
  );

  /** Whether the source reading the chosen pad can rumble its trigger motors, on Xbox's
   * stage. */
  const triggerMotors = $derived(
    xbox && chosen !== undefined && writes.support(chosen.info, 'triggerRumble') !== 'none'
  );
  const playsMotors = (info: DeviceInfo) =>
    writes.support(info, 'rumble') !== 'none' || writes.support(info, 'triggerRumble') !== 'none';

  /** Controller target for MotorTest: uses the chosen reading when it can rumble, or falls back
   * to its linked Gamepad API twin (e.g. Xbox / XInput in WebHID mode) so both Polling rate and
   * Vibrate stay enabled at the same time. */
  const rumbleTarget = $derived.by(() => {
    if (!chosen) return undefined;
    if (playsMotors(chosen.info)) return chosen;
    const twin = controllers.linkOf(chosen);
    if (twin && playsMotors(twin.info)) return twin;
    return chosen;
  });

  /** Whether the motor test can show for the chosen pad: on PlayStation and Nintendo stages as
   * their panels do (and through the Gamepad API where the browser rumbles it), and on Xbox and
   * every other pad wherever its source (or its linked Gamepad API twin) plays any of its
   * motors. */
  const motorPanels = $derived(
    chosen !== undefined &&
      !chosen.info.keyboard &&
      (playstation !== undefined || nintendo !== undefined
        ? motorsShow(chosen.info, writes.support(chosen.info, 'rumble') !== 'none')
        : xboxMotorsShow(
            chosen.info,
            (rumbleTarget !== undefined && playsMotors(rumbleTarget.info)) || triggerMotors
          ))
  );
  /** Whether Vibrate shows as a card:
   * - Locked landscape phone (`sideways`): toggled by the compact Vibrate icon in PadTools so
   *   the drawing keeps the 100dvh screen.
   * - Portrait phone or tablet (`mobile`): shown directly when the browser actually supports
   *   rumble (hidden on iOS where Safari has no rumble).
   * - Desktop / Focus mode / desktop app: always shown for any rumble-capable pad (directly,
   *   via its linked twin, or via WebHID). */
  const motorTest = $derived(
    sideways
      ? motorPanels && screen.motorsOpen
      : mobile
        ? motorPanels
        : chosen !== undefined &&
          !chosen.info.keyboard &&
          !chosen.info.recording &&
          (motorPanels ||
            webHidRumbles(chosen.info, controllers, screen) ||
            playstation !== undefined ||
            nintendo !== undefined ||
            xbox)
  );
  /** Whether Triggers shows on a DualSense's stage: directly visible on desktop / Focus mode /
   * desktop app; hidden on phones and tablets where WebHID is unavailable. */
  const triggerTest = $derived(
    pageView &&
      !mobile &&
      playstation === 'dualsense' &&
      chosen !== undefined &&
      chosen.info.recording === undefined
  );
  /** Whether Light shows on PlayStation / Nintendo stages: directly visible on desktop / Focus
   * mode / desktop app; hidden on phones and tablets where WebHID is unavailable. */
  const lightTest = $derived(
    pageView &&
      !mobile &&
      (playstation !== undefined || nintendo !== undefined) &&
      chosen !== undefined &&
      chosen.info.recording === undefined
  );
  /** The panels' cards that show, which stand among the cards (Cards.svelte): in page view, every
   * applicable card shows together; elsewhere, the trigger test's or the motor test's first, then
   * the light test's. */
  const panelCards = $derived.by((): PanelCard[] => {
    const shown: PanelCard[] = [];
    if (motorTest) {
      const motorSource =
        rumbleTarget && playsMotors(rumbleTarget.info)
          ? rumbleTarget.info.source === 'webhid'
            ? 'webhid'
            : 'gamepad'
          : 'webhid';
      shown.push({ key: 'motors', wide: false, source: motorSource, card: motorCard });
    }
    if (triggerTest && (pageView || !motorTest)) {
      shown.push({ key: 'triggers', wide: true, source: 'webhid', card: triggerCard });
    }
    if (lightTest) {
      shown.push({ key: 'light', wide: false, source: 'webhid', card: lightCard });
    }
    return shown;
  });
  const panelled = $derived(panelCards.length > 0);
  /** The motors the vibration test is playing on a pad, or `still` between its steps, which its
   * drawing shows in its grips while the test plays (see vibrate.ts), or the one the motor test
   * plays (including via a linked Gamepad API twin), an Xbox pad's trigger motors among them. */
  function motorsOf(c: Controller): Motor | TriggerMotor | 'still' | undefined {
    const playing = screen.vibrating;
    if (playing?.device === c.info.id) return playing.on ? playing.motor : 'still';
    const motor = writes.playing;
    if (!motor) return undefined;
    if (motor.device !== c.info.id && motor.device !== controllers.linkOf(c)?.info.id) {
      return undefined;
    }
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

  /** Whether the stage is the landing: no pad yet, where a source is reading. */
  const landing = $derived(reading && !unavailable && !padShown);
  /** Whether the landing's demo is paused, by its button, which stops the cards' too; whether it
   * has played its rounds and rests; and how often its button has played them over, which starts
   * the pad's parts and the cards' again. */
  let paused = $state(false);
  let ended = $state(false);
  let replays = $state(0);
  /** The empty pad, and the cards under it, whose parts the demo plays. */
  let demoPad = $state<HTMLElement>();
  let demoCards = $state<HTMLElement>();
  /** As a part ends its rounds: once every part has, the pad's and the cards', the demo rests. */
  function played(): void {
    const parts = [demoPad, demoCards].flatMap(
      (box) => box?.getAnimations({ subtree: true }) ?? []
    );
    if (parts.every((part) => part.playState === 'finished')) ended = true;
  }
  /** Its button, once it rests: the rounds over again, from the start. */
  function replay(): void {
    ended = false;
    paused = false;
    replays++;
  }
  // The landing that comes back once every pad has gone plays the demo afresh.
  $effect(() => {
    if (!landing) ended = false;
  });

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

  /** Columns for every controller at once: about as many as rows. */
  const columns = $derived(Math.max(1, Math.ceil(Math.sqrt(devices.length))));

  /** A drawing's heading in All: its controller is chosen. */
  function pick(c: Controller): void {
    screen.choose(c.info.id);
  }
</script>

<!-- The panels' cards, which stand among the cards (Cards.svelte), each pad's its own, so one
     closing puts back what it set or stops what it played: the motor test's, on Xbox's stage with
     each trigger's motor beside the grips'; the trigger test's; and the light test's, Nintendo's
     on its stage. Each is keyed by the pad rather than its reading, so a reading of the pad that
     went silent a moment and came back as another keeps it open (see Controllers.disconnected). -->
{#snippet motorCard()}
  {#if parts && chosen && rumbleTarget}
    {#key chosen.pad}
      <parts.MotorTest
        controller={rumbleTarget}
        triggers={xbox ? triggerLabels(chosen, screen.drawn(chosen.info)) : undefined}
        {nintendo}
      />
    {/key}
  {/if}
{/snippet}

{#snippet triggerCard()}
  {#if parts && chosen}
    {#key chosen.pad}
      <parts.TriggerTest
        controller={chosen}
        labels={triggerLabels(chosen, screen.drawn(chosen.info))}
      />
    {/key}
  {/if}
{/snippet}

{#snippet lightCard()}
  {#if parts && chosen}
    {#key chosen.pad}
      {#if playstation}
        <parts.LightPanel controller={chosen} pad={playstation} />
      {:else}
        <parts.SwitchLightPanel controller={chosen} pad={nintendo} />
      {/if}
    {/key}
  {/if}
{/snippet}

<main
  class="stage"
  class:all={screen.all}
  class:placed={parts !== undefined && chosen !== undefined && !screen.all}
  class:page-view={pageView}
  class:lined={!pageView && lined}
  class:beside={!pageView && beside}
  class:paired={!pageView && paired}
  class:landing
  class:ps={playstation !== undefined}
  class:ns={nintendo !== undefined}
  class:xs={xbox}
  class:panelled
  class:motion-place={chosen?.info.motion !== undefined}
  class:sideways
  id="stage"
  style:--side="{SIDE_REM}rem"
  style:--column={!pageView && span > 0 && arrangement === 'column' ? `${span}px` : undefined}
  style={pageView ? undefined : fitStyle}
  bind:clientWidth={stageWidth}
  bind:clientHeight={stageHeight}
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
              printed={drawn.printed}
              skin={drawn.skin}
              lights={lightsOf(controller)}
            />
          {/if}
        </figure>
      {/each}
    </div>
  {:else if parts && chosen}
    {@const drawn = screen.drawn(chosen.info)}
    <div class="pv-shell">
      <!-- The pad's name, with its tools at the heading's end. -->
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
              printed={drawn.printed}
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
            <!-- On a leverless board, whether its directions are round buttons or keys. -->
            <parts.LeverlessDirections info={chosen.info} layout={drawn.layout} />
          </div>
        {:else}
          <!-- A pad that sends nothing until it is set up says so while it waits; once it reports,
               what it reports declares its controls, or where padbench decodes none of it, it says
               what any pad padbench cannot decode says. -->
          {@const setup = writes.setup(chosen.info.id)}
          {#if setup && awaitsReports(setup)}
            <parts.PadSetup device={chosen.info.id} {setup} />
          {:else}
            <p class="message">{m.not_decoded()}</p>
          {/if}
        {/if}
      </div>
      <div class="cards placed" bind:borderBoxSize={cardsBox}>
        <Cards
          controller={chosen}
          {pageView}
          hideUnavailable={mobile}
          hasMotionHardware={playstation !== undefined ||
            nintendo !== undefined ||
            drawn.skin === 'steam-controller' ||
            controllers.linkOf(chosen)?.info.motion !== undefined}
          lined={!pageView && lined}
          beside={!pageView && beside}
          paired={!pageView && paired}
          squeezed={!pageView && squeezed}
          {sideways}
          panels={panelCards}
          together={pageView || together}
          room={fitRoom}
          bind:column
          bind:top
          bind:rest
          bind:span
        />
      </div>
    </div>
  {:else}
    <!-- The empty pad, its outline only, where one will be drawn: the pad with Xbox labels, in its
         frame alone, so the page paints it without loading every other drawing, which come with
         what only a pad shows. On the landing it plays the demo, and `extra` stands at its
         corner. -->
    {#snippet ghost(extra?: Snippet)}
      <div class="ghost-box" style:--aspect={GHOST_ASPECT}>
        <div class="ghost-frame">
          {#key replays}
            <div
              class="ghost"
              class:demo={landing}
              class:paused
              aria-hidden="true"
              data-empty-pad={landing && !app ? undefined : ''}
              bind:this={demoPad}
              onanimationend={played}
            >
              <PadFrame layout="pad"><Pad pad={PADS.xbox} labels="xbox" /></PadFrame>
            </div>
          {/key}
          {@render extra?.()}
        </div>
      </div>
    {/snippet}
    <div class="empty" class:landing>
      {#if landing}
        <Landing pad={ghost} bind:paused {ended} onreplay={replay} />
      {:else}
        <!-- Why there is no landing, over the empty pad. -->
        <div class="prompt">
          {#if padShown}
            <p class="message">{m.stage_loading()}</p>
          {:else if unavailable}
            <p class="message">{m.status_unavailable()}</p>
          {/if}
        </div>
        {@render ghost()}
      {/if}
    </div>
    <!-- The cards, waiting, so the screen keeps its shape before and after a pad connects; on the
         landing they play the demo with the pad, and start it over with it. -->
    <div class="cards" bind:this={demoCards} onanimationend={played}>
      {#key replays}
        <Cards about={landing} {paused} />
      {/key}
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
      container-name: stage;
    }

    /* Transparent outside website page view so head, drawing and cards stay direct grid children
       of .stage in the desktop app, Focus mode and phone layouts. */
    .pv-shell {
      display: contents;
    }

    .stage.all {
      grid-template-columns: minmax(0, 1fr);
      grid-template-areas: 'draw';
      grid-template-rows: minmax(0, 1fr);
    }

    /* On the website's disconnected landing, Landing.svelte holds the full 12-column workbench
       bento (including the 4 standby diagnostic cards), so the separate demo-cards row is hidden
       on web and kept only in the desktop app. */
    :global(:root:not([data-app])) .stage.landing {
      grid-template-rows: auto;
      grid-template-areas: 'draw';
      padding-block: 14px 20px;
      padding-inline: 0;
      container-type: inline-size;
      overflow: visible;
    }

    :global(:root:not([data-app])) .stage.landing > .cards {
      display: none;
    }

    :global(:root:not([data-app])) .stage.landing .empty.landing {
      grid-template-rows: auto;
      min-block-size: auto;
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

    /* The landing holds its words, the pad and what to do itself (Landing.svelte). */
    .empty.landing {
      grid-template-rows: minmax(0, 1fr);
    }

    .ghost-box {
      display: grid;
      place-items: start center;
      inline-size: 100%;
      min-block-size: 10rem;
      container-type: size;
    }

    .ghost-frame {
      position: relative;
      inline-size: min(100cqi, calc(100cqb * var(--aspect)), 40rem);
    }

    /* The empty pad is drawn as the cards are: its outline solid, its controls dashed, on the
       cards' own surface, so the shapes in front hide the lines behind, and with no labels or
       printed icons, but the home button's mark and the d-pad's arrows. */
    .ghost {
      pointer-events: none;
      --pad-body: var(--surface);
      --pad-button: var(--surface);
      --pad-label: var(--text-muted);
      --pad-edge: var(--border);
    }

    /* No shadow or printed icons, and no trigger's fill, which rests behind its shoulder, where
       only a solid shoulder hides it. */
    .ghost :global(:is(.shadow, .print, .rise, .label)) {
      display: none;
    }

    .ghost :global(.glyph) {
      display: none;
    }

    .ghost :global(:is([data-control='guide'], .arm) .glyph) {
      display: inline;
      opacity: 0.6;
    }

    .ghost :global(:is(.cap, .outline, .ball, .hub, .rim, .plate)) {
      stroke-dasharray: 6 5;
    }

    .ghost :global(:is(.bar, .trigger) :is(.cap, .outline)) {
      stroke-dasharray: none;
    }

    /* The landing: a smaller pad, playing its demo. Both thumbs work at once, each on one thing at
       a time: the left turns its stick, then works the d-pad, while the right presses the four
       face buttons, then turns its stick; the middle buttons follow, then a rest, on one
       six-second loop the cards play along with (Cards.svelte), three times, after which the pad
       stands at the loop's rest and the cards on what it showed them, so a page left open draws
       nothing. With reduced motion it stands still, and its button pauses it, or once it rests
       plays it again. */
    .empty.landing .ghost-frame {
      inline-size: min(100cqi, calc(100cqb * var(--aspect)), 30rem);
    }

    @media (prefers-reduced-motion: no-preference) {
      /* The colours the demo's keyframes name, from the drawing's own, as registered colours that
         follow the mode as it changes (see base.css): a button at rest and lit, and a stick's
         gate at rest. */
      .demo :global(.pad-drawing) {
        --demo-button: var(--button);
        --demo-lit: var(--lit);
        --demo-edge: var(--edge);
      }

      .demo :global(:is(.round, .arm, .slim) > .cap),
      .demo :global(:is(.round, .slim) > .face > .cap) {
        animation: demo-press 6s ease-out 3 both;
        animation-delay: var(--at, 0s);
      }

      .demo :global([data-control='south']) {
        --at: 0.3s;
      }

      .demo :global([data-control='east']) {
        --at: 0.65s;
      }

      .demo :global([data-control='west']) {
        --at: 1s;
      }

      .demo :global([data-control='north']) {
        --at: 1.35s;
      }

      .demo :global([data-control='dpad_up']) {
        --at: 1.9s;
      }

      .demo :global([data-control='dpad_right']) {
        --at: 2.2s;
      }

      .demo :global([data-control='dpad_down']) {
        --at: 2.5s;
      }

      .demo :global([data-control='dpad_left']) {
        --at: 2.8s;
      }

      .demo :global([data-control='back']) {
        --at: 3.4s;
      }

      .demo :global([data-control='start']) {
        --at: 3.6s;
      }

      .demo :global([data-control='guide']) {
        --at: 4s;
      }

      .demo :global(.stick .knob) {
        animation: demo-turn 6s linear 3 both;
      }

      .demo :global(.stick > .gate) {
        animation: demo-gate 6s linear 3 both;
      }

      .demo :global(.stick[data-stick='left'] :is(.knob, .gate)) {
        animation-delay: 0.3s;
      }

      /* The right turns the other way, played in reverse: its turn, the loop's last 1.3 seconds
         that way round, is brought to 1.9 seconds in. */
      .demo :global(.stick[data-stick='right'] :is(.knob, .gate)) {
        animation-delay: -2.8s;
        animation-direction: reverse;
      }

      /* Important, since each part's animation says it runs. */
      .demo.paused,
      .demo.paused :global(*) {
        animation-play-state: paused !important;
      }
    }

    /* A press: lit for a third of a second, then out. */
    @keyframes demo-press {
      0%,
      9% {
        fill: var(--demo-button);
      }

      2%,
      6% {
        fill: var(--demo-lit);
      }
    }

    /* A stick pushed up and taken once round its gate in 1.3 seconds, then let go: its knob's
       --x and --y, as a moving stick sets them. */
    @keyframes demo-turn {
      0%,
      21.7%,
      100% {
        --x: 0;
        --y: 0;
      }

      2% {
        --x: 0;
        --y: -1;
      }

      3.5% {
        --x: 0.5;
        --y: -0.87;
      }

      5% {
        --x: 0.87;
        --y: -0.5;
      }

      6.5% {
        --x: 1;
        --y: 0;
      }

      8% {
        --x: 0.87;
        --y: 0.5;
      }

      9.5% {
        --x: 0.5;
        --y: 0.87;
      }

      11% {
        --x: 0;
        --y: 1;
      }

      12.5% {
        --x: -0.5;
        --y: 0.87;
      }

      14% {
        --x: -0.87;
        --y: 0.5;
      }

      15.5% {
        --x: -1;
        --y: 0;
      }

      17% {
        --x: -0.87;
        --y: -0.5;
      }

      18.5% {
        --x: -0.5;
        --y: -0.87;
      }

      20% {
        --x: 0;
        --y: -1;
      }
    }

    /* While it turns, its gate lights, as a moving stick's does. */
    @keyframes demo-gate {
      0%,
      21.7%,
      100% {
        stroke: var(--demo-edge);
        opacity: 0.6;
      }

      1%,
      20.5% {
        stroke: var(--demo-lit);
        opacity: 1;
      }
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

    /* The PlayStation stage: the drawing, with its trigger meters beside it, its row at least
       12rem, so its meters keep a readable height: where the stage has less, it scrolls (see the
       last resort below). Its panels' cards stand among the cards (Cards.svelte). */
    .stage.ps:not(.all, .page-view) {
      grid-template-rows: auto minmax(12rem, 1fr) auto;
    }

    /* Nintendo's stage, and Xbox's: the drawing, with Xbox's trigger meters beside it, tall enough
       to keep the connection and battery readable between its shoulders, so on a short window the
       stage scrolls, as the PlayStation stage does. */
    .stage:is(.ns, .xs):not(.all, .page-view) {
      grid-template-rows: auto minmax(17rem, 1fr) auto;
    }

    /* Off a phone, a pad's cards stand under the drawing in a block of their own (Cards.svelte):
       one under another, any panel's cards first, in a column as wide as the Sticks card in the
       stage's middle, or across the stage where it has less; two to a row; or in one row. The
       block is scaled as a whole (--scale) where the cards need to be smaller, rather than have the
       stage scroll; and the drawing is never wider than the cards under it (--under, which the
       stage works out), so it never stands over them as a head too large for its body. Beside the
       drawing, the cards are the stage's own grid items (below). */
    :global(:where(:root:not([data-phone]))) .stage.placed:not(.all, .page-view) {
      --column: 36rem;
      grid-template-columns: minmax(0, 1fr);
      grid-template-areas:
        'head'
        'draw'
        'cards';
    }

    :global(:where(:root:not([data-phone])))
      .stage.placed:not(.all, .beside, .page-view)
      .cards.placed {
      display: block;
      grid-area: cards;
      min-inline-size: 0;
      zoom: var(--scale, 1);
    }

    :global(:where(:root:not([data-phone]))) .stage.placed:not(.all, .beside, .page-view) .drawing {
      justify-self: center;
      inline-size: min(100%, var(--under, 100%));
    }

    /* Website page view: Pad drawing + Buttons on the left, diagnostic cards (Sticks, Vibrate,
       Polling rate, Motion) on the right when wide, and hardware extras (Light, Triggers) across
       the bottom. Collapses cleanly to stacked when Raw opens or the stage narrows. */
    :global(:where(:root:not([data-phone]))) .stage.page-view:not(.all, .landing) {
      overflow: visible;
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: auto;
      grid-template-areas: 'draw';
      align-content: start;
      padding-block: 16px 24px;
    }

    :global(:root[data-app]) .stage.page-view:not(.all, .landing),
    :global(.screen.locked) .stage.page-view:not(.all, .landing) {
      align-content: safe center;
      padding-inline: max(24px, (100% - 100rem) / 2);
      overflow-y: auto;
      overscroll-behavior: contain;
    }

    :global(:where(:root:not([data-phone]))) .stage.page-view:not(.all, .landing) > .pv-shell {
      grid-area: draw;
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      grid-template-rows: auto minmax(19rem, 1fr) auto auto;
      grid-template-areas:
        'head head'
        'draw diag'
        'buttons diag'
        'extras extras';
      align-content: start;
      gap: 14px;
      min-inline-size: 0;
    }

    :global(:where(:root:not([data-phone]))) .stage.page-view:not(.all, .landing) .drawing {
      container-type: size;
      inline-size: 100%;
      block-size: 100%;
      justify-self: stretch;
      align-self: stretch;
      padding-block: 4px;
    }

    :global(:where(:root:not([data-phone]))) .stage.page-view:not(.all, .landing) .frame {
      inline-size: min(100cqi, calc(100cqb * var(--aspect)), 38rem);
    }

    :global(:where(:root:not([data-phone]))) .stage.page-view:not(.all, .landing) .frame.metered {
      inline-size: min(
        100cqi,
        (100cqi - 2 * var(--side)) / (1 - 2 * var(--inset, 0)),
        calc(100cqb * var(--aspect)),
        38rem
      );
    }

    :global(:where(:root:not([data-phone]))) .stage.page-view:not(.all, .landing) .cards.placed {
      display: contents;
      zoom: 1;
    }

    @container stage (max-width: 71.99rem) {
      :global(:where(:root:not([data-phone]))) .stage.page-view:not(.all, .landing) > .pv-shell {
        grid-template-columns: minmax(0, 1fr);
        grid-template-rows: auto auto auto auto auto;
        grid-template-areas:
          'head'
          'draw'
          'buttons'
          'diag'
          'extras';
      }

      :global(:where(:root:not([data-phone]))) .stage.page-view:not(.all, .landing) .drawing {
        container-type: inline-size;
        max-inline-size: 38rem;
        block-size: auto;
        justify-self: center;
        align-self: center;
        padding-block: 0;
      }

      :global(:where(:root:not([data-phone]))) .stage.page-view:not(.all, .landing) .frame {
        inline-size: min(100cqi, calc(20rem * var(--aspect)), 36rem);
      }

      :global(:where(:root:not([data-phone]))) .stage.page-view:not(.all, .landing) .frame.metered {
        inline-size: min(
          100cqi,
          (100cqi - 2 * var(--side)) / (1 - 2 * var(--inset, 0)),
          calc(20rem * var(--aspect)),
          36rem
        );
      }
    }

    @media (min-height: 28em) {
      /* Size containment is for the locked 100dvh viewport (live tester or desktop app). On the
         scrollable website landing, `.stage.landing` sits in an `auto`-height grid row and must
         keep `container-type: inline-size` so its height grows to fit the workbench bento. */
      :global(:where(:root:not([data-phone]))) .stage:not(.landing, .page-view),
      :global(:root[data-app]) .stage.landing {
        container-type: size;
      }

      /* Under the drawing, the cards take the height they need, and the drawing the height they
         and the heading leave (--drawn, which the stage works out from what it measures), never
         below a meter's readable height, or on Nintendo's and Xbox's stages what keeps the
         connection and battery readable between the shoulders, and one under another never past
         22rem; what that leaves to spare (--before) stands over the drawing, and as much under
         the cards. Until the cards are measured, and with no pad, the drawing takes about a third
         of the stage's height, or 45% where the cards stand two to a row or in one. The stage
         scrolls when the cards need more room than the window leaves, even with the drawing at
         its least and the cards scaled down as far as they go. The landing's prompt, over the
         empty pad, takes what the cards leave. */
      :global(:where(:root:not([data-phone]))) .stage:not(.all, .landing, .page-view),
      :global(:where(:root:not([data-phone]))) .stage.ps:not(.all, .landing, .page-view),
      :global(:where(:root:not([data-phone]))) .stage:is(.ns, .xs):not(.all, .landing, .page-view) {
        --least: 12rem;
        --draw: max(var(--least), min(22rem, 33%));
        grid-template-rows: auto calc(var(--drawn, var(--draw)) + var(--before, 0px)) auto;
        align-content: start;
        overflow-y: auto;
        overscroll-behavior: contain;
      }

      :global(:where(:root:not([data-phone]))) .stage:is(.ns, .xs):not(.all, .landing, .page-view) {
        --least: 17rem;
      }

      /* The empty pad's outline takes the drawing's room, its prompt over it. */
      :global(:where(:root:not([data-phone]))) .stage:not(.landing) .empty {
        min-block-size: 0;
      }

      /* In the desktop app, the landing keeps its least height inside the locked 100dvh window
         with the demo cards under it, scrolling inside the stage on short windows. */
      :global(:root[data-app]) .stage.landing {
        grid-template-rows: auto 1fr auto;
        overflow-y: auto;
        overscroll-behavior: contain;
      }

      :global(:where(:root:not([data-phone]))) .stage:not(.page-view) .drawing {
        container-type: size;
      }

      :global(:where(:root:not([data-phone]))) .stage:not(.page-view) .frame {
        inline-size: min(100cqi, calc(100cqb * var(--aspect)), 62.5rem);
      }

      :global(:where(:root:not([data-phone]))) .stage:not(.page-view) .frame.metered {
        inline-size: min(
          100cqi,
          (100cqi - 2 * var(--side)) / (1 - 2 * var(--inset, 0)),
          calc(100cqb * var(--aspect)),
          62.5rem
        );
      }

      /* Where the stage is too short for the cards at its foot (see arrangement), they stand
         beside the drawing and under it, together in the stage's middle, as much room at either
         side of them, and as much over them, under the heading, as under them: at the drawing's
         end, in a column of 26rem, or less as the cards are scaled (--right), Sticks over Buttons,
         and under them Polling rate; the drawing's column as wide as the drawing with its meters
         (--left, which the stage works out). For a pad with Motion, Motion stands right under the
         drawing, level with Polling rate and as tall, and the drawing is as tall as Sticks over
         Buttons, or what its column's width allows, so the two rows line up; for any other, the
         cards are a column of their own, and the drawing keeps about 55% of the stage's height
         (--tall), from the stage's size alone, however tall the cards grow beside it. A panel's
         cards stand in Motion's place and Polling rate's. The stage's padding under them is the
         gap over them, so the room left over them and under them is the same. */
      :global(:where(:root:not([data-phone]))) .stage.placed.beside:not(.all) {
        grid-template-columns: var(--left, minmax(0, 1fr)) var(--right, 26rem);
        grid-template-rows: auto var(--before, 0px) auto minmax(0, 1fr);
        grid-template-areas:
          'head head'
          '. .'
          'draw cards'
          '. .';
        justify-content: center;
        padding-block-end: 10px;
      }

      :global(:where(:root:not([data-phone]))) .stage.placed.beside.motion-place:not(.all) {
        grid-template-rows: auto var(--before, 0px) auto auto minmax(0, 1fr);
        grid-template-areas:
          'head head'
          '. .'
          'draw top'
          'motion rate'
          '. .';
      }

      :global(:where(:root:not([data-phone]))) .stage.placed.beside:not(.all) .cards.placed {
        display: contents;
      }

      :global(:where(:root:not([data-phone]))) .beside .drawing {
        align-self: start;
        block-size: var(--tall, clamp(12rem, 55cqb, 30rem));
      }

      :global(:where(:root:not([data-phone]))) .beside:is(.ns, .xs) .drawing {
        block-size: var(--tall, clamp(17rem, 55cqb, 30rem));
      }

      :global(:where(:root:not([data-phone]))) .beside.motion-place .drawing {
        align-self: stretch;
        block-size: auto;
        min-block-size: 12rem;
      }

      :global(:where(:root:not([data-phone]))) .beside.motion-place:is(.ns, .xs) .drawing {
        min-block-size: 17rem;
      }

      :global(:where(:root:not([data-phone]))) .stage:is(.paired, .lined):not(.all, .landing) {
        --draw: max(var(--least), 45%);
      }

      /* The drawing right over the cards, what is left to spare over it. */
      :global(:where(:root:not([data-phone])))
        .stage.placed:not(.all, .beside, .page-view)
        .drawing {
        align-self: end;
        block-size: var(--drawn, 100%);
      }
    }

    /* A phone held upright: the heading, the drawing and the cards, scrolling with the page, so
       the browser can tuck its bars away. */
    @media (orientation: portrait) {
      :global(:where(:root[data-phone])) .stage {
        grid-template-columns: minmax(0, 1fr);
        grid-template-rows: auto;
        grid-template-areas:
          'head'
          'draw'
          'cards';
        align-content: start;
        gap: 8px;
        padding-block: 8px 12px;
        padding-inline: 10px;
        background-size: 14px 14px;
      }

      /* The name and the tools on one line where they fit, the tools at its end as icons; where
         they do not, the tools under the name, which keeps the stage's width. */
      :global(:where(:root[data-phone])) .head {
        align-items: center;
        gap: 4px 10px;
      }

      /* As tall as the pad is drawn across the stage, and never more than about a third of the
         screen, so Buttons and Sticks stand under it on the first screen. */
      :global(:where(:root[data-phone])) .drawing {
        container-type: inline-size;
      }

      :global(:where(:root[data-phone])) .frame {
        inline-size: min(100cqi, calc(34svh * var(--aspect)));
      }

      :global(:where(:root[data-phone])) .frame.metered {
        inline-size: min(
          100cqi,
          (100cqi - 2 * var(--side)) / (1 - 2 * var(--inset, 0)),
          calc(34svh * var(--aspect))
        );
      }

      /* The landing is taller than the screen, so its pad takes a height of its own, as a pad's
         drawing does, and the page scrolls to the cards. */
      :global(:where(:root[data-phone])) .empty.landing {
        grid-template-rows: auto;
        min-block-size: auto;
      }

      /* As tall as the pad drawn in it, which stops growing at its widest, so no room is left
         under it. */
      :global(:where(:root[data-phone])) .empty.landing .ghost-box {
        block-size: calc(min(100vw - 20px, 30rem) / var(--aspect));
      }

      /* In All, one drawing under another, each across the stage. */
      :global(:where(:root[data-phone])) .everyone {
        grid-template-columns: minmax(0, 1fr);
        align-content: start;
        overflow: visible;
      }

      /* The PlayStation stage on a phone, and Nintendo's and Xbox's: the drawing, then the cards,
         any panel's cards first (Cards.svelte). */
      :global(:where(:root[data-phone])) .stage:is(.ps, .ns, .xs):not(.all) {
        grid-template-rows: auto;
      }
    }

    /* A phone held sideways: one screen, which nothing scrolls. The heading over the drawing, and
       beside them Sticks and Buttons, each a column of its own as tall as the stage, or a panel's
       card in their place; the drawing as large as its column and the height the heading leaves
       allow. */
    @media (orientation: landscape) {
      :global(:where(:root[data-phone])) .stage {
        container-type: size;
        gap: 6px 10px;
        padding-block: 8px;
        padding-inline: 8px;
        background-size: 14px 14px;
        overflow: hidden;
      }

      :global(:where(:root[data-phone])) .stage.placed.sideways:not(.all) {
        grid-template-columns: minmax(0, 1fr) auto auto;
        grid-template-rows: auto minmax(0, 1fr);
        grid-template-areas:
          'head sticks buttons'
          'draw sticks buttons';
        align-content: stretch;
      }

      :global(:where(:root[data-phone])) .stage.sideways .cards.placed {
        display: contents;
      }

      :global(:where(:root[data-phone])) .head {
        align-items: center;
        gap: 4px 10px;
      }

      :global(:where(:root[data-phone])) .drawing {
        container-type: size;
      }

      :global(:where(:root[data-phone])) .frame {
        inline-size: min(100cqi, calc(100cqb * var(--aspect)));
      }

      :global(:where(:root[data-phone])) .frame.metered {
        inline-size: min(
          100cqi,
          (100cqi - 2 * var(--side)) / (1 - 2 * var(--inset, 0)),
          calc(100cqb * var(--aspect))
        );
      }

      /* The landing scrolls with the page: its first screen, the heading and the demo pad, and
         under it what the cards will show (Landing.svelte). */
      :global(:where(:root[data-phone])) .stage.landing {
        container-type: inline-size;
        overflow: visible;
        align-content: start;
      }

      :global(:where(:root[data-phone])) .empty.landing {
        grid-template-rows: auto;
        min-block-size: auto;
      }

      :global(:where(:root[data-phone])) .empty.landing .ghost-box {
        block-size: min(calc((50vw - 36px) / var(--aspect)), calc(100dvh - 40px - 40px));
      }
    }
  }
</style>
