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
  import type { DeviceInfo } from '$lib/input/contract';
  import { getControllers, type Controller } from '$lib/input/controllers.svelte';
  import { getGamepad } from '$lib/input/gamepad';
  import { awaitsReports } from '$lib/input/setups.svelte';
  import { deviceLabel, type Labelling } from '$lib/model/labels';
  import type { TriggerId } from '$lib/model/triggers';
  import { m } from '$lib/paraglide/messages.js';
  import { CONTROLLERS_HEADING } from '../headings';
  import Icon from '../Icon.svelte';
  import { nameOf, tabNames } from '../names';
  import { stageMeters } from '../stage-meters';
  import { isPad, marginOf, viewBoxOf } from '../pad/layouts';
  import PadFrame from '../pad/PadFrame.svelte';
  import XboxSeriesPreview from '../pad/XboxSeriesPreview.svelte';
  import { DRAWINGS } from '../pad/skins';
  import { getPadWrites, type Side } from '../pad-writes.svelte';
  import { onPhoneOrTablet } from '../pad-source';
  import Cards, { type PanelCard } from './Cards.svelte';
  import ControllerTabs from './ControllerTabs.svelte';
  import Notices from './Notices.svelte';
  import Landing from './Landing.svelte';
  import { nintendoStage } from './nintendo';
  import { motorsShow, playstationStage } from './playstation';
  import { getScreen } from './screen-state.svelte';
  import { inApp } from './window';
  import { webHidRumbles, type Motor, type TriggerMotor } from '../vibrate';
  import { xboxMotorsShow, xboxStage } from './xbox';
  import { laterParts, loadLater } from '../later.svelte';

  let { homeHeading = true }: { homeHeading?: boolean } = $props();

  let app = $state(inApp());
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

  /** Whether a phone is held sideways, where Sticks and Buttons stand beside the drawing, each a
   * column of its own. */
  const sideways = $derived(screen.sideways);
  /** Outside phones, use the unified scrollable card layout across the website, Focus mode, and
   * the desktop app so every feature card stays directly visible. */
  const pageView = $derived(!screen.phone);
  /** Whether the website's persistent H1 banner and standalone full-width .sub-bar govern the
   * connected workbench (normal website / view, outside Focus mode, desktop app, and phones). */
  const webBench = $derived(pageView && !app && !screen.focusMode);
  const multiTabs = $derived(devices.length > 1 || controllers.details);
  /** Whether the page runs on a phone or tablet, where no browser has WebHID, so unavailable
   * WebHID-only cards stay hidden instead of showing dead "Not measurable here" placeholders. */
  const mobile = $derived(screen.phone || onPhoneOrTablet());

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
   * applicable card shows together; on phones, only Vibrate when supported. */
  const panelCards = $derived.by((): PanelCard[] => {
    const shown: PanelCard[] = [];
    if (motorTest) {
      const motorSource =
        rumbleTarget && playsMotors(rumbleTarget.info)
          ? rumbleTarget.info.source === 'webhid'
            ? 'webhid'
            : 'gamepad'
          : 'webhid';
      shown.push({ key: 'motors', source: motorSource, card: motorCard });
    }
    if (triggerTest) {
      shown.push({ key: 'triggers', source: 'webhid', card: triggerCard });
    }
    if (lightTest) {
      shown.push({ key: 'light', source: 'webhid', card: lightCard });
    }
    return shown;
  });
  /** The motor the motor test is playing on a pad (including via a linked Gamepad API twin),
   * shown in the drawing's grips or on an Xbox pad's triggers. */
  function motorsOf(c: Controller): Motor | TriggerMotor | undefined {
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
    const [, , w, h] = viewBoxOf('pad', 'xbox-series');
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
  class:web-bench={webBench && padShown && parts !== undefined}
  class:landing
  class:sideways
  id="stage"
  style:--side="{SIDE_REM}rem"
  aria-labelledby={CONTROLLERS_HEADING}
>
  <!-- Takes focus from script only, when the control a keyboard user was on goes away. -->
  <h2 id={CONTROLLERS_HEADING} class="visually-hidden" tabindex="-1">{m.controllers_heading()}</h2>

  {#if webBench && padShown && parts}
    <div class="wb-banner">
      {#if homeHeading}
        <h1 class="page-h1">{m.site_home_h1()}</h1>
      {:else}
        <p class="page-h1">{m.site_home_h1()}</p>
      {/if}
      <span class="platforms">{m.site_home_platforms()}</span>
    </div>
    <div class="sub-bar">
      <div class="sub-left">
        {#if multiTabs}
          <ControllerTabs />
        {:else if chosen}
          {@const singleTab = tabNames(controllers.namedBy(chosen), screen.recognise(chosen.info))}
          <div class="single-tab" title={nameOf(chosen, controllers)}>
            <span class="single-place" aria-hidden="true">1</span>
            <span class="single-name">{singleTab.short}</span>
            {#if chosen.info.source === 'webhid'}
              <span class="single-mark" aria-hidden="true"><Icon name="hid" /></span>
            {/if}
            {#if chosen.info.recording !== undefined}
              <span class="single-mark" aria-hidden="true"><Icon name="recording" /></span>
            {/if}
            <span
              class="single-lamp"
              class:on={chosen.pressed.some(Boolean) || chosen.triggers.some(Boolean)}
              aria-hidden="true"
            ></span>
          </div>
        {/if}
      </div>
      <div class="sub-right">
        {#if !screen.all && chosen}
          <parts.PadTools show="source" />
        {/if}
        {#if screen.detailed && !screen.all}
          <button
            type="button"
            class="wb-raw"
            aria-expanded={screen.panelShown}
            aria-controls="details"
            onclick={() => screen.showPanel(!screen.panelShown)}
          >
            <Icon name="debug" />
            <span>{m.tab_raw()}</span>
          </button>
        {/if}
        <button
          type="button"
          class="icon-button wb-btn"
          aria-pressed={screen.focusMode}
          aria-label={m.focus_enter()}
          title={m.focus_enter()}
          data-focus-toggle
          onclick={() => screen.setFocusMode(true)}
        >
          <Icon name="fullscreen" />
        </button>
      </div>
    </div>
  {/if}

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
      {#if !webBench}
        <!-- Focus mode, desktop app, and phones: pad name + pad tools head the stage directly. -->
        <div class="head">
          <parts.PadName controller={chosen} />
          <parts.PadTools />
        </div>
      {/if}
      <div class="pv-left-card" class:cut={pageView} class:cut-double={pageView}>
        {#if webBench}
          <!-- Pad drawing card title bar: always heads the left card on the website workbench
               (1 pad or 2+ pads), with Layout aligned at its right end for pads without a fixed
               photo skin so .sub-bar never shifts. -->
          <div class="pad-card-head">
            <parts.PadName controller={chosen} />
            <parts.PadTools show="layout" />
          </div>
        {/if}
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
          <div class="notices">
            <Notices />
          </div>
        </div>
        {#if pageView}
          <div
            class="pv-buttons"
            data-card-source={chosen.info.source === 'webhid' ? 'webhid' : 'gamepad'}
          >
            <parts.ButtonsCard
              controller={chosen}
              labels={drawn.labels}
              name={nameOf(chosen, controllers)}
            />
          </div>
        {/if}
      </div>
      <div class="cards placed">
        <Cards
          controller={chosen}
          {pageView}
          hideUnavailable={mobile}
          hasMotionHardware={playstation !== undefined ||
            nintendo !== undefined ||
            drawn.skin === 'steam-controller' ||
            controllers.linkOf(chosen)?.info.motion !== undefined}
          {sideways}
          panels={panelCards}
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
              <PadFrame layout="pad" skin="xbox-series"><XboxSeriesPreview /></PadFrame>
            </div>
          {/key}
          {@render extra?.()}
        </div>
      </div>
    {/snippet}
    <div class="empty" class:landing>
      {#if landing}
        <Landing pad={ghost} bind:paused {ended} {homeHeading} onreplay={replay} />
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
    {#if !landing || app}
      <!-- The cards, waiting, so the screen keeps its shape before and after a pad connects; in the
           desktop app's landing they play the demo with the pad, and start it over with it. -->
      <div class="cards" bind:this={demoCards} onanimationend={played}>
        {#key replays}
          <Cards about={landing} {paused} />
        {/key}
      </div>
    {/if}
  {/if}

  {#if !(parts && chosen && !screen.all)}
    <div class="notices">
      <Notices />
    </div>
  {/if}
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
       of .stage in phone layouts. */
    .pv-shell,
    .pv-left-card {
      display: contents;
    }

    .stage.all {
      grid-template-columns: minmax(0, 1fr);
      grid-template-areas: 'draw';
      grid-template-rows: minmax(0, 1fr);
    }

    /* Connected website workbench: exact same 84rem / 20px column, H1 banner and standalone
       .sub-bar as TopBar, Landing, HomeContent and WebFooter. Stays viewport-centered on ultrawide
       screens when Raw fits in the right margin, and shifts inline-start only as Raw intrudes. */
    .stage.web-bench {
      --wb-start: max(
        0px,
        min(calc((100% + var(--panel-live, 0px) - 84rem) / 2), calc(100% - 84rem))
      );
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: auto auto auto;
      grid-template-areas:
        'banner'
        'subbar'
        'draw';
      align-content: start;
      gap: 14px;
      inline-size: 100%;
      padding-block: 22px 24px;
      padding-inline-start: calc(20px + var(--wb-start));
      padding-inline-end: calc(20px + max(0px, calc(100% - 84rem - var(--wb-start))));
      overflow: visible;
    }

    .stage.web-bench.all {
      grid-template-rows: auto auto minmax(20rem, 1fr);
      grid-template-areas:
        'banner'
        'subbar'
        'draw';
    }

    .wb-banner {
      grid-area: banner;
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: 6px 16px;
    }

    .wb-banner .page-h1 {
      margin: 0;
      font-size: clamp(22px, 2.4vw, 30px);
      font-weight: 700;
      line-height: 1.15;
      letter-spacing: -0.02em;
      color: var(--text);
    }

    .wb-banner .platforms {
      font-family: var(--font-mono);
      font-size: 12px;
      color: var(--text-muted);
    }

    .sub-bar {
      grid-area: subbar;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px 12px;
      min-block-size: 46px;
      padding-block: 6px;
      padding-inline: 14px;
      border: 1px solid var(--border-subtle);
      background: var(--surface);
      min-inline-size: 0;
    }

    .sub-left {
      display: flex;
      flex: 1 1 auto;
      align-items: center;
      min-inline-size: 0;
    }

    .single-tab {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-block-size: 32px;
      min-inline-size: 0;
      padding-inline: 10px;
      border-block: 2px solid transparent;
      border-block-start-color: var(--accent);
      background: linear-gradient(var(--accent-soft), transparent);
      color: var(--text);
      font-weight: 700;
    }

    .single-place {
      display: grid;
      place-items: center;
      flex: none;
      inline-size: 18px;
      block-size: 18px;
      border: 1px solid var(--border);
      font-size: 11px;
      font-weight: 700;
    }

    .single-name {
      min-inline-size: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .single-mark {
      display: inline-flex;
      flex: none;
      color: var(--extra-text);
    }

    .single-mark :global(.icon) {
      inline-size: 14px;
      block-size: 14px;
    }

    .single-lamp {
      flex: none;
      inline-size: 7px;
      block-size: 7px;
      background: var(--border-subtle);
      transform: rotate(45deg);
    }

    .single-lamp.on {
      background: var(--accent);
      box-shadow: 0 0 6px var(--accent);
    }

    .sub-right {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
    }

    .sub-right :global(.pad-tools) {
      --c: 0px;
      --cut-fill: transparent;
      --cut-line: transparent;
      padding: 0;
    }

    .wb-btn {
      block-size: 32px;
      inline-size: 32px;
      min-block-size: 32px;
    }

    .wb-raw {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      block-size: 32px;
      min-block-size: 32px;
      padding-inline: 10px;
      border-color: var(--border-subtle);
      background: var(--surface-raised);
      color: var(--text);
      font-size: 12.5px;
      font-weight: 600;
      white-space: nowrap;
    }

    .wb-raw :global(.icon) {
      inline-size: 14px;
      block-size: 14px;
      color: var(--text-muted);
    }

    .wb-raw:hover,
    .wb-raw[aria-expanded='true'] {
      border-color: var(--accent);
      background: var(--accent-soft);
    }

    .wb-raw[aria-expanded='true'] :global(.icon) {
      color: var(--accent-text);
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
      position: relative;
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

    /* Notices sit over the foot of the drawing, so nothing moves when one appears and diagnostic
       cards below or beside the drawing stay completely uncovered. */
    .notices {
      grid-area: draw;
      align-self: end;
      z-index: 3;
      display: grid;
      justify-items: center;
      pointer-events: none;
    }

    .drawing > .notices {
      grid-area: auto;
      position: absolute;
      inset-inline: 0;
      inset-block-end: 6px;
      align-self: auto;
    }

    .notices > :global(*) {
      pointer-events: auto;
    }

    /* Unified page view outside phones: Left Stage Card (Pad drawing + 2-row Buttons) on the left,
       locked 2×2 diagnostic cards (Sticks/SOCD, Triggers, Polling rate, Vibrate/Games) on the
       right when wide, and optional WebHID hardware extras (Motion, Light, Adaptive Triggers)
       across the bottom. Collapses cleanly to stacked when Raw opens or the stage narrows. */
    :global(:where(:root:not([data-phone])))
      .stage.placed.page-view:not(.all, .landing, .web-bench) {
      overflow: visible;
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: auto;
      grid-template-areas: 'draw';
      align-content: start;
      padding-block: 16px 24px;
    }

    :global(:root[data-app]) .stage.placed.page-view:not(.all, .landing),
    :global(.screen.locked) .stage.placed.page-view:not(.all, .landing) {
      align-content: safe center;
      padding-inline: max(24px, (100% - 100rem) / 2);
      overflow-y: auto;
      overscroll-behavior: contain;
    }

    :global(:where(:root:not([data-phone])))
      .stage.placed.page-view:not(.all, .landing)
      > .pv-shell {
      grid-area: draw;
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      grid-template-rows: auto auto auto;
      grid-template-areas:
        'head head'
        'left diag'
        'extras extras';
      align-content: start;
      align-items: stretch;
      gap: 14px;
      min-inline-size: 0;
    }

    :global(:where(:root:not([data-phone])))
      .stage.placed.page-view.web-bench:not(.all, .landing)
      > .pv-shell:not(:has(> .head)) {
      grid-template-rows: auto auto;
      grid-template-areas:
        'left diag'
        'extras extras';
    }

    :global(:where(:root:not([data-phone])))
      .stage.placed.page-view:not(.all, .landing)
      .pv-left-card {
      --c: 12px;
      --cut-fill: var(--surface);
      --cut-line: var(--border-subtle);
      --cut-notch: var(--accent);
      grid-area: left;
      position: relative;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      min-inline-size: 0;
      min-block-size: 0;
    }

    :global(:where(:root:not([data-phone])))
      .stage.placed.page-view:not(.all, .landing)
      .pv-left-card:has(> .pv-buttons[data-card-source='webhid']) {
      --cut-line: var(--extra-line);
      --cut-notch: var(--extra);
    }

    .pad-card-head {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      align-items: center;
      gap: 6px 12px;
      min-block-size: 40px;
      padding-block: 6px;
      padding-inline: 14px;
      border-block-end: 1px solid var(--border-faint);
    }

    .pad-card-head :global(.pad-name) {
      min-inline-size: 0;
    }

    .pad-card-head :global(.pad-name .name) {
      font-size: 15.5px;
    }

    .pad-card-head :global(.pad-tools.bare) {
      --c: 0px;
      --cut-fill: transparent;
      --cut-line: transparent;
      padding: 0;
    }

    .pad-card-head :global(.pad-tools.bare .tool) {
      min-block-size: 28px;
      padding-inline: 9px;
      border-color: var(--border-subtle);
      background: var(--surface-raised);
      font-size: 12px;
    }

    .pad-card-head :global(.pad-tools.bare .tool:hover) {
      border-color: var(--accent);
      background: var(--accent-soft);
    }

    .pv-buttons {
      display: grid;
      min-inline-size: 0;
      border-block-start: 1px solid var(--border-subtle);
    }

    .pv-buttons :global(.buttons-card) {
      --cut-fill: transparent;
      --cut-line: transparent;
      --cut-notch: transparent;
      inline-size: 100%;
    }

    .pv-buttons[data-card-source='webhid'] :global(.buttons-card > .head h3) {
      color: var(--extra-text);
    }

    /* Always lay out controls in 2 balanced rows across standard (16–18), DualSense WebHID (19),
       Xbox Elite (21) and DualSense Edge (23) controllers. */
    .pv-buttons :global(.buttons-card .tiles) {
      grid-template-columns: repeat(8, minmax(0, 1fr));
      gap: 4px;
    }

    .pv-buttons :global(.buttons-card .tiles:has(> :nth-child(17))) {
      grid-template-columns: repeat(9, minmax(0, 1fr));
    }

    .pv-buttons :global(.buttons-card .tiles:has(> :nth-child(19))) {
      grid-template-columns: repeat(10, minmax(0, 1fr));
    }

    .pv-buttons :global(.buttons-card .tiles:has(> :nth-child(21))) {
      grid-template-columns: repeat(11, minmax(0, 1fr));
    }

    .pv-buttons :global(.buttons-card .tiles:has(> :nth-child(23))) {
      grid-template-columns: repeat(12, minmax(0, 1fr));
    }

    @container stage (max-width: 39.99rem) {
      .pv-buttons :global(.buttons-card .tiles) {
        grid-template-columns: repeat(auto-fill, minmax(2.35rem, 1fr));
      }
    }

    .pv-buttons :global(.buttons-card .tile) {
      block-size: 2.125rem;
      font-size: 12px;
    }

    .pv-buttons :global(.buttons-card .tile svg) {
      inline-size: 14px;
      block-size: 14px;
    }

    .pv-buttons :global(.buttons-card .tile .pull) {
      font-size: 8.5px;
    }

    :global(:where(:root:not([data-phone]))) .stage.placed.page-view:not(.all, .landing) .drawing {
      flex: 1;
      container-type: size;
      inline-size: 100%;
      min-block-size: 17.5rem;
      justify-self: stretch;
      align-self: stretch;
      padding-block: 12px 8px;
      padding-inline: 16px;
    }

    :global(:where(:root:not([data-phone]))) .stage.placed.page-view:not(.all, .landing) .frame {
      inline-size: min(100cqi, calc(100cqb * var(--aspect)), 30rem);
    }

    :global(:where(:root:not([data-phone])))
      .stage.placed.page-view:not(.all, .landing)
      .frame.metered {
      inline-size: min(
        100cqi,
        (100cqi - 2 * var(--side)) / (1 - 2 * var(--inset, 0)),
        calc(100cqb * var(--aspect)),
        30rem
      );
    }

    :global(:where(:root:not([data-phone])))
      .stage.placed.page-view:not(.all, .landing)
      .cards.placed {
      display: contents;
    }

    /* Compact desktop / laptop with Raw open (60rem–67.99rem stage): keep all 4 diagnostic cards
       in their 2×2 grid on the right by giving the right column a slight 0.9 : 1.1 share so stick
       figures and motor buttons never crowd. */
    @container stage (min-width: 60rem) and (max-width: 67.99rem) {
      :global(:where(:root:not([data-phone])))
        .stage.placed.page-view:not(.all, .landing)
        > .pv-shell {
        grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr);
      }
    }

    /* Medium width (42rem–59.99rem stage): 2 primary live input cards (Sticks over Triggers) stay
       beside the controller drawing (7 : 5 split), while Polling rate and Vibrate form a balanced
       50 : 50 row directly underneath. */
    @container stage (min-width: 42rem) and (max-width: 59.99rem) {
      :global(:where(:root:not([data-phone])))
        .stage.placed.page-view:not(.all, .landing)
        > .pv-shell {
        grid-template-columns: repeat(12, minmax(0, 1fr));
        grid-template-rows: auto minmax(14rem, auto) minmax(14rem, 1fr) auto auto;
        grid-template-areas:
          'head head head head head head head head head head head head'
          'left left left left left left left tr1  tr1  tr1  tr1  tr1'
          'left left left left left left left tr2  tr2  tr2  tr2  tr2'
          'br1  br1  br1  br1  br1  br1  br2  br2  br2  br2  br2  br2'
          'extras extras extras extras extras extras extras extras extras extras extras extras';
      }

      :global(:where(:root:not([data-phone])))
        .stage.placed.page-view.web-bench:not(.all, .landing)
        > .pv-shell:not(:has(> .head)) {
        grid-template-rows: minmax(14rem, auto) minmax(14rem, 1fr) auto auto;
        grid-template-areas:
          'left left left left left left left tr1  tr1  tr1  tr1  tr1'
          'left left left left left left left tr2  tr2  tr2  tr2  tr2'
          'br1  br1  br1  br1  br1  br1  br2  br2  br2  br2  br2  br2'
          'extras extras extras extras extras extras extras extras extras extras extras extras';
      }
    }

    @container stage (max-width: 41.99rem) {
      :global(:where(:root:not([data-phone])))
        .stage.placed.page-view:not(.all, .landing)
        > .pv-shell {
        grid-template-columns: minmax(0, 1fr);
        grid-template-rows: auto auto auto auto;
        grid-template-areas:
          'head'
          'left'
          'diag'
          'extras';
      }

      :global(:where(:root:not([data-phone])))
        .stage.placed.page-view.web-bench:not(.all, .landing)
        > .pv-shell:not(:has(> .head)) {
        grid-template-rows: auto auto auto;
        grid-template-areas:
          'left'
          'diag'
          'extras';
      }

      :global(:where(:root:not([data-phone])))
        .stage.placed.page-view:not(.all, .landing)
        .drawing {
        container-type: inline-size;
        max-inline-size: 38rem;
        min-block-size: 0;
        block-size: auto;
        justify-self: center;
        align-self: center;
        padding-block: 12px 8px;
      }

      :global(:where(:root:not([data-phone]))) .stage.placed.page-view:not(.all, .landing) .frame {
        inline-size: min(100cqi, calc(20rem * var(--aspect)), 34rem);
      }

      :global(:where(:root:not([data-phone])))
        .stage.placed.page-view:not(.all, .landing)
        .frame.metered {
        inline-size: min(
          100cqi,
          (100cqi - 2 * var(--side)) / (1 - 2 * var(--inset, 0)),
          calc(20rem * var(--aspect)),
          34rem
        );
      }
    }

    @media (min-height: 28em) {
      /* In the desktop app, the landing keeps its least height inside the locked 100dvh window
         with the demo cards under it, scrolling inside the stage on short windows. */
      :global(:root[data-app]) .stage.landing {
        container-type: size;
        grid-template-rows: auto 1fr auto;
        overflow-y: auto;
        overscroll-behavior: contain;
      }

      /* The empty pad's outline takes the drawing's room, its prompt over it. */
      :global(:where(:root:not([data-phone]))) .stage:not(.landing) .empty {
        min-block-size: 0;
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
