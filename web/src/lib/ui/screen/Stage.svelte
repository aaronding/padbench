<!--
  The stage (docs/plan.md, The stage): headed by the chosen controller's name, with its pad tools at
  the heading's end; its drawing, as large as the stage allows, with a stick circle on each side for
  a pad with sticks, a trigger meter beside each trigger, just outside the drawing, for which the
  stage keeps room, and the connection and battery between its shoulders; the three tiles under it;
  and notices over its foot, one at a time. A pad that presents as a DualSense or a DualShock 4 gets
  the PlayStation stage: the stick circles in a row under the drawing with the light panel between
  them, or under them where the row has no room, which Light in the pad tools opens, and on a
  DualSense the trigger test's effects drawn on the meters. Triggers opens the trigger test in the
  circles' place, a card under each side, or on a phone in one panel under the drawing, and Vibrate
  the motor test there in its turn; where the stage is too short even so, it scrolls. A pad that
  presents as a Switch Pro Controller gets Nintendo's stage: no trigger meters, since ZL and ZR only
  click, and the circles' row under the drawing with Nintendo's light panel between them, which
  Light opens, or the motor test in their place, a card under each side, or on a phone one panel
  under the drawing, which Vibrate opens there. A pad that presents as an Xbox pad with trigger
  motors gets Xbox's stage, arranged as Nintendo's, with no light panel but with a trigger meter
  beside each trigger, its motor test's cards each holding the side's grip motor and its trigger's
  (xbox.ts). All draws every controller at once instead, each under a heading of its own that
  chooses it, and the stage has none. With no controller, it says what to do over an empty pad's
  outline: to connect one, and on the website what padbench is too (Landing.svelte), with the tiles
  saying what they will show, and where WebHID reads, that "+" adds a controller the browser does
  not list. On a phone it is the Overview, which scrolls; with the details open there, only the
  heading and the drawing stay. A pad that comes before what only a pad shows has loaded
  (later.svelte.ts) gets the empty pad's outline too, saying the stage is getting ready.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import type { SourceKind } from '$lib/input/contract';
  import { getControllers, type Controller } from '$lib/input/controllers.svelte';
  import { getGamepad } from '$lib/input/gamepad';
  import { deviceLabel, type Labelling } from '$lib/model/labels';
  import { meteredTriggers, type TriggerId } from '$lib/model/triggers';
  import { m } from '$lib/paraglide/messages.js';
  import { CONTROLLERS_HEADING } from '../headings';
  import { laterParts, loadLater } from '../later.svelte';
  import { nameOf } from '../names';
  import { isPad, marginOf, viewBoxOf } from '../pad/layouts';
  import Pad from '../pad/Pad.svelte';
  import PadFrame from '../pad/PadFrame.svelte';
  import { PADS } from '../pad/pads';
  import { DRAWINGS } from '../pad/skins';
  import { getPadWrites, type Side } from '../pad-writes.svelte';
  import { circlesBelow } from './circles';
  import Notices from './Notices.svelte';
  import Landing from './Landing.svelte';
  import { nintendoStage } from './nintendo';
  import { motorsShow, panelsShow, playstationStage } from './playstation';
  import { getScreen } from './screen-state.svelte';
  import Tiles from './Tiles.svelte';
  import type { Motor, TriggerMotor } from '../vibrate';
  import { inApp } from './window';
  import { xboxMotorsShow, xboxStage } from './xbox';

  const controllers = getControllers();
  const screen = getScreen();
  const writes = getPadWrites();
  const gamepad = getGamepad();

  const devices = $derived(screen.shownOf(controllers));
  const chosen = $derived(devices.find((c) => c.info.id === screen.chosen));
  /** The chosen pad's other reading, drawn beside it while Compare is on. */
  const twin = $derived(
    chosen && screen.compare && controllers.details ? controllers.twinOf(chosen) : undefined
  );
  /** The PlayStation stage the chosen pad gets, as what it presents as, or Nintendo's, or
   * Xbox's. */
  const playstation = $derived(playstationStage(chosen, screen, controllers));
  const nintendo = $derived(nintendoStage(chosen, screen, controllers));
  const xbox = $derived(
    xboxStage(
      chosen,
      screen,
      controllers,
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
   * takes the stick circles' place, as on a stage wider than a phone's; whether it is one note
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
   * circles' place, which the two take in turn. */
  const triggerTest = $derived(
    playstation === 'dualsense' && panels && screen.triggersOpen && !motorTest
  );
  /** Whether the trigger test takes the stick circles' place under the drawing, as it does on a
   * stage wider than a phone's; and whether it is one note there, where the source reading the
   * pad cannot set the effects yet. */
  const testing = $derived(triggerTest && !phone);
  const noted = $derived(
    testing && chosen !== undefined && writes.support(chosen.info, 'triggers') === 'none'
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
  const hasStick = (c: Controller, side: 'left' | 'right') =>
    c.info.axes.some((axis) => axis.id === `${side}x`) &&
    c.info.axes.some((axis) => axis.id === `${side}y`);

  /** A drawing's width over its height, so it can be as large as the stage allows. */
  function aspect(c: Controller): number {
    const { layout, skin } = screen.drawn(c.info);
    const [, , w, h] = viewBoxOf(layout, skin);
    return w / h;
  }

  const SOURCE_NAMES: Record<SourceKind, () => string> = {
    gamepad: m.compare_gamepad,
    webhid: m.compare_webhid,
    keyboard: m.compare_keyboard,
    engine: m.compare_engine
  };

  /** What a reading can measure, in short, for its heading in the comparison. */
  function measuresOf(reading: Controller): string {
    const { capabilities } = reading.info;
    if (capabilities.reportRate === 'none') return m.compare_measures_polled();
    return reading.rate
      ? m.compare_measures_reports({ hz: String(Math.round(reading.rate.hz)) })
      : m.compare_measures_counting();
  }

  /** The empty pad's width over its height. */
  const GHOST_ASPECT = (() => {
    const [, , w, h] = viewBoxOf('pad');
    return w / h;
  })();

  let stage: HTMLElement | undefined = $state();
  /** Whether the stick circles are in a row below the drawing rather than at its sides, which
   * the stage decides from its own size where the details panel fits beside it (see circles.ts).
   * The phone's layout always has them below, and so does the PlayStation stage. */
  let below = $state(false);

  /** The room kept on each side of a drawing with trigger meters, in rem: a meter and its gap. */
  const SIDE_REM = 3;
  /** The share of a pad's drawing box left empty beside its top third, where its meters stand. */
  const marginOfChosen = (c: Controller) => {
    const { layout, skin } = screen.drawn(c.info);
    return marginOf(layout, skin);
  };
  /** Whether a pad's drawing has trigger meters beside it: a pad's, not a board's, off Nintendo's
   * stage, whose triggers only click, with a trigger that does not. */
  const metered = (c: Controller) => {
    const { layout } = screen.drawn(c.info);
    return (
      isPad(layout) &&
      !nintendo &&
      meteredTriggers(c.info, { layout, family: screen.recognise(c.info).family }).length > 0
    );
  };

  $effect(() => {
    const aspectNow = chosen && !twin && !screen.all ? aspect(chosen) : undefined;
    const element = stage;
    /** The share of the drawing's box its trigger meters stand in, on each side, where it has
     * meters. */
    const inset = chosen && metered(chosen) ? marginOfChosen(chosen) : undefined;
    // The PlayStation stage, Nintendo's and Xbox's keep their circles in the row under the
    // drawing.
    if (!element || aspectNow === undefined || playstation || nintendo || xbox) {
      below = false;
      return;
    }
    const measure = () => {
      const tiles = element.querySelector('.tiles');
      if (!tiles || !matchMedia('(min-width: 45em)').matches) {
        below = false;
        return;
      }
      const style = getComputedStyle(element);
      const px = (value: string) => parseFloat(value) || 0;
      const rem = px(getComputedStyle(document.documentElement).fontSize);
      const figure = element.querySelector('.stick-circle');
      if (!figure) {
        below = false;
        return;
      }
      // A circle's parts are the same size wherever it stands, so both arrangements are measured
      // from them: at the sides, the readouts under the circle, at least 9rem wide; below, the
      // readouts beside it.
      const height = (selector: string) =>
        figure.querySelector(selector)?.getBoundingClientRect().height ?? 0;
      const [caption, ring, readouts] = [height('figcaption'), height('canvas'), height('dl')];
      const gap = px(getComputedStyle(figure).rowGap);
      // The room the meters take beside the drawing: a meter and its gap, less the margin of the
      // drawing's box they stand in, as wide as the drawing is now.
      const frame = element.querySelector('.frame')?.clientWidth ?? 0;
      const sides = inset === undefined ? 0 : 2 * Math.max(0, SIDE_REM * rem - inset * frame);
      below = circlesBelow({
        width:
          element.clientWidth - px(style.paddingInlineStart) - px(style.paddingInlineEnd) - sides,
        // The heading takes its row above the drawing either way.
        height:
          element.clientHeight -
          px(style.paddingBlockStart) -
          px(style.paddingBlockEnd) -
          ((element.querySelector('.head')?.getBoundingClientRect().height ?? 0) +
            px(style.rowGap)),
        columnGap: px(style.columnGap),
        rowGap: px(style.rowGap),
        tiles: tiles.getBoundingClientRect().height,
        circle: {
          width: Math.max(9 * rem, ring),
          height: caption + ring + readouts + 2 * gap,
          below: caption + Math.max(ring, readouts) + gap
        },
        aspect: aspectNow,
        widest: 62.5 * rem
      });
    };
    // The stage's size, the tiles' and the circles' cells, which a circle fills once the pad's
    // sticks are known.
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    for (const part of element.querySelectorAll('.head, .tiles, .circle')) {
      observer.observe(part);
    }
    return () => observer.disconnect();
  });

  /** Columns for every controller at once: about as many as rows. */
  const columns = $derived(Math.max(1, Math.ceil(Math.sqrt(devices.length))));

  /** A drawing's heading in All: its controller is chosen, and the details panel comes back. */
  function pick(c: Controller): void {
    screen.choose(c.info.id);
    screen.panelOpen = true;
  }
</script>

{#snippet circle(controller: Controller, side: 'left' | 'right')}
  <div class="circle {side}">
    {#if parts && hasStick(controller, side)}
      <parts.StickCircle
        {controller}
        {side}
        beside={below || playstation !== undefined || nintendo !== undefined || xbox}
      />
    {/if}
  </div>
{/snippet}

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
  class:below
  class:ps={playstation !== undefined}
  class:ns={nintendo !== undefined}
  class:xs={xbox}
  id="stage"
  style:--side="{SIDE_REM}rem"
  bind:this={stage}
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
    <div class="head">
      <parts.PadName controller={chosen} />
      <parts.PadTools />
    </div>
    {#if twin}
      <div class="comparing" data-comparing>
        {#each [chosen, twin] as reading (reading.info.id)}
          <figure class="reading" data-source={reading.info.source}>
            <figcaption>
              <strong>{SOURCE_NAMES[reading.info.source]()}</strong>
              <span>{measuresOf(reading)}</span>
            </figcaption>
            <parts.LivePad
              controller={reading}
              layout={drawn.layout}
              labels={drawn.labels}
              skin={drawn.skin}
              lights={lightsOf(reading)}
              motors={motorsOf(reading)}
            />
          </figure>
        {/each}
      </div>
    {:else}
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
            />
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
    {/if}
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
      <!-- The stick circles, with the light panel between them, or while Triggers shows the
           trigger test on a stage wider than a phone's, a card for each trigger in their place,
           or one note across the row where the source cannot set the effects yet. Each comes in
           the order it stands in, so Tab and screen readers go from L2 through the light panel
           to R2. Where the panel goes under them, or over them on a phone, Tab follows the rows
           as they stand instead, by the reading flow set here, which svelte-check does not know
           as CSS yet. -->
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
        {:else}
          {@render circle(chosen, 'left')}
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
        {:else if !testing}
          {@render circle(chosen, 'right')}
        {/if}
      </div>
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
      <!-- The stick circles, with Nintendo's light panel between them, or while Vibrate shows the
           motor test on a stage wider than a phone's, a card for each side's motors in their place,
           or one note across the row where the source cannot play them yet, as on the PlayStation
           stage. Xbox's stage has no light panel, since Windows runs the guide light. -->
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
        {:else}
          {@render circle(chosen, 'left')}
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
        {:else if !motoring}
          {@render circle(chosen, 'right')}
        {/if}
      </div>
    {:else}
      {@render circle(chosen, 'left')}
      {@render circle(chosen, 'right')}
    {/if}
    <div class="tiles">
      <Tiles controller={chosen} />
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
    <!-- The tiles, waiting, so the screen keeps its shape before and after a pad connects. -->
    <div class="tiles">
      <Tiles about={landing} />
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
      grid-template-columns: auto minmax(0, 1fr) auto;
      grid-template-rows: auto minmax(0, 1fr) auto;
      grid-template-areas:
        'head head head'
        'left draw right'
        'tiles tiles tiles';
      gap: 10px 14px;
      min-block-size: 0;
      padding-block: 12px 14px;
      padding-inline: 16px;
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

    .circle {
      display: grid;
      align-content: center;
    }

    /* Compare: the two readings side by side, or one above the other where two do not fit. */
    .comparing {
      grid-area: draw;
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 18rem), 1fr));
      align-content: center;
      align-items: start;
      gap: 12px;
      min-block-size: 0;
      overflow: auto;
    }

    .reading {
      display: grid;
      gap: 6px;
      margin: 0;
    }

    /* Two lines kept for each heading, so the drawings line up whether one wraps or not. */
    .reading figcaption {
      min-block-size: calc(2lh + 2px);
      align-content: end;
      display: flex;
      flex-wrap: wrap;
      gap: 4px 10px;
      align-items: baseline;
      font-size: 12px;
      color: var(--text-muted);
    }

    .reading strong {
      color: var(--text);
      font-size: 13px;
    }

    .left {
      grid-area: left;
    }

    .right {
      grid-area: right;
    }

    .tiles {
      grid-area: tiles;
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

    /* The circles keep a stick's left on the left in every language: a right-to-left grid runs
       from the right, so its areas swap. */
    :global([dir='rtl']) .stage:not(.all) {
      grid-template-areas:
        'head head head'
        'right draw left'
        'tiles tiles tiles';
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

    .ghost :global(:is(.shadow, .print)) {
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

    /* The website's landing is wider, so its heading keeps to two lines. */
    .landing .prompt {
      max-inline-size: 50rem;
    }

    /* Why a controller may not show, once opened, takes the outline's room. */
    .landing:has(:global([data-missing][open])) .ghost-box {
      display: none;
    }

    /* Where the stage keeps to one screen and the landing is taller still, it scrolls rather than
       run under the tiles. */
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

    /* With room above and below the drawing, the circles in a row under it, each centred under
       its half, as a phone has them. */
    .stage.below:not(.all) {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      grid-template-rows: auto minmax(0, 1fr) auto auto;
      grid-template-areas:
        'head head'
        'draw draw'
        'left right'
        'tiles tiles';
    }

    .stage.below .circle {
      justify-items: center;
      min-inline-size: 0;
    }

    /* The drawing stands on the circles, whatever room is left above it. */
    .stage.below .drawing {
      place-items: end center;
    }

    :global([dir='rtl']) .stage.below:not(.all) {
      grid-template-areas:
        'head head'
        'draw draw'
        'right left'
        'tiles tiles';
    }

    /* The PlayStation stage: the drawing, with its trigger meters beside it, and under it the
       stick circles' row, with the light panel between them while it shows, or the trigger test in
       their place. The drawing's row keeps at least 12rem, so its meters keep a readable height:
       where the stage has less, it scrolls (see the last resort below). */
    .stage.ps:not(.all) {
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: auto minmax(12rem, 1fr) auto auto;
      grid-template-areas:
        'head'
        'draw'
        'row'
        'tiles';
    }

    /* Nintendo's stage, and Xbox's: the drawing, with Xbox's trigger meters beside it, and under
       it the stick circles' row, with Nintendo's light panel between them while it shows, or the
       motor test in their place, as on the PlayStation stage. The drawing stays tall enough to
       keep the connection and battery readable between its shoulders, so on a window too short
       for both panels the stage scrolls, as the PlayStation stage does. */
    .stage:is(.ns, .xs):not(.all) {
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: auto minmax(17rem, 1fr) auto auto;
      grid-template-areas:
        'head'
        'draw'
        'row'
        'tiles';
    }

    /* The stick circles, each centred under its half, with the light panel between them. */
    .row {
      grid-area: row;
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
      grid-template-areas: 'left light right';
      align-items: center;
      gap: 10px 14px;
      min-inline-size: 0;
    }

    :global([dir='rtl']) .row {
      grid-template-areas: 'right light left';
    }

    /* Where the row has no room for the panel between the circles, it goes under them. */
    @container (width < 56rem) {
      .row.lit {
        grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
        grid-template-areas:
          'left right'
          'light light';
      }

      :global([dir='rtl']) .row.lit {
        grid-template-areas:
          'right left'
          'light light';
      }
    }

    .row .circle {
      justify-items: center;
      min-inline-size: 0;
    }

    .light {
      grid-area: light;
      display: grid;
      justify-items: center;
      min-inline-size: 0;
    }

    /* While Triggers shows the trigger test, a card for each trigger in the circles' place, each
       under its own side, L2 on the left whatever the page's direction, with the light panel
       between them, all as tall as the tallest. */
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

      /* The last resort, on a window too short for what the PlayStation stage's panels show,
         even with the trigger columns under the drawing: the stage scrolls inside itself, rather
         than let its parts overlap or the drawing shrink past a meter's height. */
      .stage:is(.ps, .ns, .xs) {
        overflow-y: auto;
        overscroll-behavior: contain;
      }
    }

    /* On a phone, the Overview: the drawing, the circles side by side, and the tiles, scrolling;
       with the details open, the drawing alone, made smaller above them. */
    @media (max-width: 44.99em) {
      .stage {
        grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
        grid-template-rows: auto;
        grid-template-areas:
          'head head'
          'draw draw'
          'left right'
          'tiles tiles';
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
         and the page scrolls to the tiles. */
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

      .circle {
        justify-items: center;
      }

      :global([dir='rtl']) .stage:not(.all) {
        grid-template-areas:
          'head head'
          'draw draw'
          'right left'
          'tiles tiles';
      }

      .stage[data-section='details'] {
        grid-template-areas:
          'head head'
          'draw draw';
        overflow: hidden;
      }

      .stage[data-section='details'] :is(.circle, .tiles) {
        display: none;
      }

      /* The PlayStation stage on a phone: under the drawing the trigger panel, then the light
         panel over the circles, as Nintendo's has its motor panel. */
      .stage.ps:not(.all) {
        grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
        grid-template-rows: auto;
        grid-template-areas:
          'head head'
          'draw draw'
          'trig trig'
          'row row'
          'tiles tiles';
      }

      .row,
      .row.lit {
        grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
        grid-template-areas:
          'light light'
          'left right';
      }

      :global([dir='rtl']) :is(.row, .row.lit) {
        grid-template-areas:
          'light light'
          'right left';
      }

      /* Nintendo's stage, and Xbox's, on a phone: under the drawing the motor panel, then the light
         panel over the circles. */
      .stage:is(.ns, .xs):not(.all) {
        grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
        grid-template-rows: auto;
        grid-template-areas:
          'head head'
          'draw draw'
          'trig trig'
          'row row'
          'tiles tiles';
      }

      .stage:is(.ps, .ns, .xs)[data-section='details'] {
        grid-template-areas:
          'head head'
          'draw draw';
      }

      .stage[data-section='details'] :is(.row, .trigger-panel, .motor-panel) {
        display: none;
      }
    }
  }
</style>
