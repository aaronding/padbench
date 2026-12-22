<!--
  The cards beside the drawing and under it (docs/plan.md, The cards):
    - Buttons, for every controller: a tile for each control, dashed until it is first pressed,
      ringed where it chattered, and a metered trigger's saying how far it is pulled
      (ButtonsCard.svelte);
    - Sticks, for a pad with sticks, but one drawn as an arcade stick or a leverless board, whose
      drawing shows none: the stick circles beside their figures (SticksCard.svelte);
    - Opposite directions, for a pad drawn as a leverless board, or the keyboard, with a d-pad: what
      it does with opposite directions held together, and the way to the SOCD check
      (SocdCard.svelte), in the Sticks card's place;
    - Polling rate, where the source counts a rate, through WebHID and the app's engine: the rate,
      the intervals between reports and their histogram (RateCard.svelte);
    - Motion, where the source reads the motion sensors: the 3D pad with the sensors' arrows, and
      their traces beside it or under it (MotionCard.svelte).
  Polling rate and Motion are what WebHID and the app add, so they are marked in the violet that
  marks those, since they show what most testers cannot. Each card's "?", beside its title, says
  what it shows, with Read more to Help's article on it, and none opens a tab.

  On a stage wider than a phone's, for a pad with Polling rate or Motion, a pad's cards stand in one
  row under the drawing where the four fit, Sticks, its circles over its figures, Buttons, Polling
  rate and Motion, its traces beside a small pad, each 19rem wide, or 18rem where the row needs it,
  all one height; beside the drawing where the stage is too short for them at its foot, the stage's
  own grid items, each in its area there (Stage.svelte), Sticks, its circles over its figures, over
  Buttons in a stack of their own, and Polling rate under them, and so they come in that order, and
  Motion under the drawing, as wide as it, level with Polling rate and as tall, or for a pad without
  Motion a column of their own; elsewhere under it, two to a row where two fit side by side, each
  19rem wide, Sticks, its circles over its figures, beside Buttons, and Polling rate beside Motion,
  each row's two one height, a card alone in its row across both, or one under another, Buttons
  first, each as wide as the Sticks card, or where the stage is narrower than that card, across it,
  Sticks with its circles over its figures. Under the drawing they are a block of their own, which
  the stage scales as a whole, up where it has room to spare and down where they need room it lacks,
  and beside it each is scaled so. That width, which its circles and figures set, is what the stage
  is told, and at their full size, beside the drawing, how tall the cards stand there, and under it,
  how wide their block is. Each card is as tall as what it shows; the drawing takes the room they
  leave, and the stage scrolls only when they need more room than the window leaves even scaled down
  as far as they go. The stage's panels' cards, the light test's, the trigger test's and the motor
  test's, which the stage hands them, stand among them while they show and come first, right under
  the drawing: where the stage has room for them all, in a row of their own over the others, none
  stepping aside; elsewhere, Polling rate and Motion stepping aside, in one row ahead of Sticks and
  Buttons, the first 32rem wide and a second as Polling rate; two to a row, over Sticks and Buttons,
  the first across both columns or two side by side, and where the first needs both columns and a
  second comes, one under the other, Sticks and Buttons stepping aside; beside the drawing, the
  first under it, in Motion's place, and a second under Buttons, in Polling rate's; and one under
  another and on a phone, over the other cards. On a phone held upright they stand one under
  another, each across the stage, Buttons as few rows as fit; held sideways, Sticks and Buttons
  stand beside the drawing, each a column of its own as tall as the stage, Sticks as wide as its
  figures need on one line each, Buttons three tiles a row, and a panel's card in their place.
  Before any pad, Buttons shows a standard pad's controls as dashed tiles, the Sticks card empty
  circles and the others a dash, two to a row as for a pad with sticks, as most have, where Buttons
  keeps six tiles a row beside Sticks; on the landing, the four stand side by side instead, each
  saying in a line what it will show over a small picture of it that plays along with the empty
  pad's demo (Stage.svelte), and under them what else padbench tests.
-->
<script lang="ts" module>
  import type { Snippet } from 'svelte';
  import type { DeviceInfo } from '$lib/input/contract';

  /** A card of the stage's panels, which the stage hands the cards to stand among them: the light
   * test's, the trigger test's or the motor test's, and whether it needs a wide place, as the
   * trigger test's two parts side by side do. */
  export interface PanelCard {
    key: 'light' | 'triggers' | 'motors';
    wide: boolean;
    source?: 'gamepad' | 'webhid';
    card: Snippet;
  }

  /** Whether a pad has a stick, and so the Sticks card. */
  function sticked(info: DeviceInfo): boolean {
    return (['left', 'right'] as const).some(
      (side) =>
        info.axes.some((axis) => axis.id === `${side}x`) &&
        info.axes.some((axis) => axis.id === `${side}y`)
    );
  }
</script>

<script lang="ts">
  import type { Controller } from '$lib/input/controllers.svelte';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { deviceLabel } from '$lib/model/labels';
  import { takesSocdCheck } from '$lib/model/socd';
  import { m } from '$lib/paraglide/messages.js';
  import ButtonsFrame from '../ButtonsFrame.svelte';
  import ControlLabel from '../ControlLabel.svelte';
  import Icon from '../Icon.svelte';
  import { laterParts } from '../later.svelte';
  import SticksFrame, { type Figure, type StickSide } from '../SticksFrame.svelte';
  import { nameOf } from '../names';
  import { isPad } from '../pad/layouts';
  import { getScreen } from './screen-state.svelte';

  /** A standard pad's controls, by their Xbox labels, as the empty pad is drawn: what the Buttons
   * card shows as dashed tiles before any pad. */
  const STANDARD = [
    ...(
      [
        'south',
        'east',
        'west',
        'north',
        'left_shoulder',
        'right_shoulder',
        'back',
        'guide',
        'start',
        'left_stick',
        'right_stick',
        'dpad_up',
        'dpad_down',
        'dpad_left',
        'dpad_right'
      ] as const
    ).map((id) => ({ id, text: deviceLabel({ id }, { labels: 'xbox' }) })),
    ...(['left_trigger', 'right_trigger'] as const).map((id) => ({
      id,
      text: deviceLabel(
        { id, raw: '', min: 0, max: 1, center: 0, inverted: false },
        { labels: 'xbox' }
      )
    }))
  ];

  /** The chosen controller; with none, the cards wait, each with a dash, or where `about` is set,
   * as on the landing, saying what it will show. What follows reads the controller only
   * while there is one, since a derived value is worked out only when read. */
  let {
    controller: given,
    pageView = false,
    hideUnavailable = false,
    hasMotionHardware = false,
    about = false,
    paused = false,
    lined = false,
    beside = false,
    paired = false,
    squeezed = false,
    sideways = false,
    panels = [],
    together = false,
    column = $bindable(0),
    top = $bindable(0),
    room = 0,
    rest = $bindable(0),
    span = $bindable(0)
  }: {
    controller?: Controller;
    /** Whether the website's natural-height page view is active: shows all available feature cards
     * in a clean responsive grid with no viewport-height cramming. */
    pageView?: boolean;
    /** Hide unavailable WebHID-only cards (Polling rate, Motion) on phones and tablets where no
     * browser supports WebHID. */
    hideUnavailable?: boolean;
    /** Whether the pad has motion hardware (Sony / Nintendo) even when the current source cannot
     * read it, so Motion stays visible in page view with a Use WebHID action. */
    hasMotionHardware?: boolean;
    about?: boolean;
    /** Whether the landing's demo is paused, which its pictures follow. */
    paused?: boolean;
    /** Whether the stage stands the cards in one row under the drawing, Sticks, its circles over
     * its figures, then Buttons, Polling rate and Motion. */
    lined?: boolean;
    /** Whether the stage stands the cards beside the drawing, Sticks over Buttons. */
    beside?: boolean;
    /** Whether it stands them under the drawing two to a row, Sticks beside Buttons, its circles
     * over its figures. */
    paired?: boolean;
    /** Whether they stand one under another on a stage narrower than the Sticks card with its
     * circles beside its figures, which then stands them over its figures, across the stage. */
    squeezed?: boolean;
    /** Whether they stand beside the drawing, each a column of its own, Sticks, its circles over
     * its figures, then Buttons, as on a phone held sideways. */
    sideways?: boolean;
    /** The cards of the stage's panels that show, the light test's, the trigger test's or the
     * motor test's, the first and any second, which stand in Motion's place and Polling rate's,
     * those two stepping aside; or where the stage has room for them all, `together`, in a row of
     * their own right under the drawing, over the other cards, none stepping aside. */
    panels?: PanelCard[];
    together?: boolean;
    /** The cards' column's width in pixels, the Sticks card's, or 0 for a pad without sticks,
     * whose column is a card's own width, or until it is known. */
    column?: number;
    /** Beside the drawing, how tall the cards beside it stand, in pixels, at their full size,
     * whatever they are scaled to: for a pad with Motion, Sticks over Buttons, which the drawing
     * takes, and `rest`, the row under them and the drawing, as tall as the taller of its two; for
     * any other, the whole column, and `rest` 0. Both 0 elsewhere. */
    top?: number;
    rest?: number;
    /** Under the drawing, the width the stage gives the cards' block at their full size, in
     * pixels; and how wide that block is then: their column, two to a row, or their row. 0 beside
     * it. */
    room?: number;
    span?: number;
  } = $props();
  const controller = $derived(given as Controller);

  const controllers = getControllers();
  const screen = getScreen();
  /** The cards come with what only a pad shows, which a controller here has already loaded. */
  const parts = $derived(laterParts());

  const info = $derived(controller.info);
  const drawn = $derived(screen.drawn(info));
  /** Whether the pad has a stick, and so the Sticks card: not where it is drawn as an arcade stick
   * or a leverless board, which has none, its lever or buttons giving a stick only an end or its
   * rest, which the card's figures cannot measure. */
  const hasSticks = $derived(sticked(info) && isPad(drawn.layout));

  /** Whether a panel's card shows, and so Polling rate and Motion step aside for it, unless they
   * stand together; and whether Sticks and Buttons do too: two to a row, where the first needs
   * both columns and a second comes under it. */
  const panelled = $derived(panels.length > 0);
  const aside = $derived(paired && !together && panels.length === 2 && panels[0].wide);
  /** Whether the pad has Motion's place, where the first panel's card stands beside the drawing
   * rather than in Polling rate's. */
  const motionPlace = $derived(info.motion !== undefined);
  /** Whether Polling rate and Motion show: in page view, Polling rate shows for every
   * non-keyboard pad (disabled with Use WebHID on Gamepad API) and Motion shows whenever the pad
   * reports motion or has motion hardware; elsewhere, only when the active source reports them and
   * no panel card is taking their room. */
  const rated = $derived(
    pageView
      ? !info.keyboard && (!hideUnavailable || info.capabilities.reportRate !== 'none')
      : info.capabilities.reportRate !== 'none' && (!panelled || together)
  );
  const moved = $derived(
    pageView
      ? info.motion !== undefined || (!hideUnavailable && hasMotionHardware)
      : motionPlace && (!panelled || together)
  );
  /** Whether the pad gets the Opposite directions card: drawn as a leverless board, or the
   * keyboard, whose directions are buttons pressed apart, with a d-pad's four. */
  const opposite = $derived(
    (drawn.layout === 'leverless' || drawn.layout === 'leverless-keys' || info.keyboard === true) &&
      takesSocdCheck(info)
  );
  /** Buttons and Sticks, in the order they stand in: Buttons first, one under the other, or
   * beside the drawing, Sticks over Buttons, so a control's first press, which may add a row to
   * Buttons, moves only what is under it, and two to a row or in one, Sticks on the left, as the
   * left stick is. */
  const side = $derived(
    (beside || paired || lined || sideways
      ? (['sticks', 'socd', 'buttons'] as const)
      : (['buttons', 'sticks', 'socd'] as const)
    ).filter((card) => card === 'buttons' || (card === 'sticks' ? hasSticks : opposite))
  );

  /** The width the stage gives the waiting cards, and the Sticks card's, which its circles and
   * figures set. */
  let width = $state(0);
  let sticksWidth = $state(0);
  // The stage is told the cards' column's width as it changes.
  $effect(() => {
    const next = given && hasSticks ? sticksWidth : 0;
    if (column !== next) column = next;
  });

  /** The root's font size, which the rem constants are in. */
  const remPx = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  /** As laid out, in the pixels of the cards' own scale, which the stage sets (Stage.svelte):
   * beside the drawing, how tall Sticks over Buttons stand, Polling rate, Motion and each panel's
   * card, or for a pad without Motion the whole column. */
  let stackHeight = $state(0);
  let ownHeight = $state(0);
  let rateHeight = $state(0);
  let motionHeight = $state(0);
  let panelHeights = $state<number[]>([]);
  // The stage is told how tall the cards beside the drawing stand, and how wide those under it are.
  $effect(() => {
    let nextTop = 0;
    let nextRest = 0;
    if (beside && motionPlace) {
      const at = (i: number, card: number) =>
        panelled ? (i < panels.length ? (panelHeights[i] ?? 0) : 0) : card;
      nextTop = stackHeight;
      nextRest = Math.max(at(0, motionHeight), at(1, rateHeight));
    } else if (beside) nextTop = ownHeight;
    if (top !== nextTop) top = nextTop;
    if (rest !== nextRest) rest = nextRest;
  });
  $effect(() => {
    const next =
      parts && given && room > 0 && !beside && !sideways
        ? parts.spanOf(room, remPx(), {
            paired,
            lined,
            column: squeezed ? 0 : column,
            side: side.length,
            panels,
            together,
            rated,
            moved,
            motionPlace
          })
        : 0;
    if (span !== next) span = next;
  });
  /** A tile's least width and the gap between tiles in the Buttons card, and that card's padding,
   * as ButtonsFrame.svelte sets them, in rem and pixels; the gap between cards; and how many tiles
   * a row Buttons keeps beside Sticks. */
  const TILE_REM = 2.75;
  const TILE_GAP_PX = 4;
  const PADDING_PX = 24;
  const GAP_PX = 8;
  const BESIDE_STICKS = 6;
  /**
   * Whether the waiting cards stand two to a row, as for a pad with sticks, as most have: where
   * Buttons keeps six tiles a row beside Sticks; otherwise one under another. Only from the width
   * the stage gives them and the Sticks card's, which its circles, sized from the stage alone, and
   * its figures' cells set.
   */
  const twoToARow = $derived.by(() => {
    if (width === 0) return true;
    const rem = remPx();
    const buttons = BESIDE_STICKS * (TILE_REM * rem + TILE_GAP_PX) - TILE_GAP_PX + PADDING_PX;
    return width >= sticksWidth + GAP_PX + buttons;
  });

  /** The cards waiting for a pad, but Buttons and Sticks, which wait in their own frames: each
   * one's title. */
  const WAITING = [m.tile_rate, m.tile_motion] as const;
  /** The cards on the landing: each one's title, what it will show, and its picture. */
  const LANDING = [
    [m.tile_buttons, m.tile_buttons_about, 'presses'],
    [m.tile_sticks, m.tile_sticks_about, 'turns'],
    [m.tile_rate, m.tile_rate_about, 'bars'],
    [m.tile_motion, m.tile_motion_about, 'traces']
  ] as const;
  /** When, in the demo's loop, each of a standard pad's sixteen buttons is pressed, as the empty
   * pad presses them, in the Buttons card's order: the face buttons, the shoulders and triggers,
   * back and start, the stick clicks and the d-pad; those it never presses wait dashed. */
  const PRESSED = [0.3, 0.65, 1, 1.35, 0, 0, 0, 0, 3.4, 3.6, 0, 0, 1.9, 2.5, 2.8, 2.2];
  /** A trace in Motion's picture: a wave `period` units long and `height` high, about the line
   * `at`, begun `shift` units early, across the 200 units its box scrolls through, half of them at
   * a time, so a period must divide 100. */
  function wave(period: number, height: number, shift = 0, at = 10): string {
    const half = period / 2;
    const x0 = -shift;
    const r = (n: number) => +n.toFixed(2);
    let d = `M${x0} ${at}Q${r(x0 + period / 4)} ${at - 2 * height} ${r(x0 + half)} ${at}`;
    for (let x = x0 + period; x < 200 + half; x += half) d += `T${r(x)} ${at}`;
    return d;
  }
  /** Motion's picture: the gyroscope's and the accelerometer's boxes, each with its three axes in
   * the colours the card draws them in, mixed as a pad turned in the hand mixes them. */
  const TRACES = [
    [
      ['x', wave(50, 3, 10)],
      ['y', wave(25, 2, 4)],
      ['z', wave(100, 6, 30)]
    ],
    [
      ['x', wave(20, 1.5, 3, 9)],
      ['y', wave(50, 2.5, 20, 11)],
      ['z', wave(100 / 3, 1.5, 0, 13)]
    ]
  ] as const;
  /** The polling rate's picture: a histogram's bars, by height, in percent. */
  const BARS = [8, 5, 10, 6, 12, 22, 55, 100, 48, 16, 8, 5, 9, 4, 6, 3];
  /** What else padbench tests, under the four cards. */
  const EXTRAS = [
    ['vibrate', m.landing_extra_vibration],
    ['light', m.landing_extra_lights],
    ['trigger', m.landing_extra_triggers]
  ] as const;
</script>

{#if given && pageView}
  {#if parts}
    {@const cardSource = info.source === 'webhid' ? 'webhid' : 'gamepad'}
    {@const motorPanel = panels.find((p) => p.key === 'motors')}
    {@const lightPanel = panels.find((p) => p.key === 'light')}
    {@const triggerPanel = panels.find((p) => p.key === 'triggers')}
    {@const extraPanels = [lightPanel, triggerPanel].filter((p): p is PanelCard => p !== undefined)}
    {@const hasTopLeft = hasSticks || opposite}
    {@const hasTopRow = hasTopLeft || motorPanel !== undefined}
    {@const hasBottomRow = rated || moved}
    {@const singleTop = hasTopLeft !== (motorPanel !== undefined)}
    {@const quad = hasTopLeft && motorPanel !== undefined && rated && moved}
    <div class="pv-buttons" data-card-source={cardSource}>
      <parts.ButtonsCard
        {controller}
        labels={drawn.labels}
        name={nameOf(controller, controllers)}
      />
    </div>
    {#if hasTopRow || hasBottomRow}
      <div
        class="pv-diag"
        class:quad
        class:single-top={singleTop}
        class:single-row={!(hasTopRow && hasBottomRow)}
      >
        {#if hasSticks}
          <div class="pv-cell pv-top-left" data-card-source={cardSource}>
            <parts.SticksCard {controller} stacked />
          </div>
        {:else if opposite}
          <div class="pv-cell pv-top-left" data-card-source={cardSource}>
            <parts.SocdCard {controller} />
          </div>
        {/if}
        {#if motorPanel}
          <div
            class="pv-cell pv-top-right"
            data-panel="motors"
            data-card-source={motorPanel.source}
          >
            {@render motorPanel.card()}
          </div>
        {/if}
        {#if rated}
          <div class="pv-cell pv-rate" class:span-full={!moved} data-card-source="webhid">
            <parts.RateCard {controller} />
          </div>
        {/if}
        {#if moved}
          <div class="pv-cell pv-motion" class:span-full={!rated} data-card-source="webhid">
            <parts.MotionCard {controller} labels={drawn.labels} />
          </div>
        {/if}
      </div>
    {/if}
    {#if extraPanels.length > 0}
      <div class="pv-extras" class:pair={extraPanels.length === 2}>
        {#each extraPanels as panel (panel.key)}
          <div class="pv-cell" data-panel={panel.key} data-card-source={panel.source}>
            {@render panel.card()}
          </div>
        {/each}
      </div>
    {/if}
  {/if}
{:else if given}<div
    class="cards placed"
    data-reading={info.source}
    class:lined
    class:beside
    class:paired
    class:squeezed
    class:sideways
    class:rated
    class:moved
    class:panelled
    class:together={panelled && together}
    class:pair={panels.length === 2}
    class:wide={panels[0]?.wide}
    class:aside
    class:motion-place={motionPlace}
    bind:offsetHeight={ownHeight}
  >
    {#if parts}
      <!-- On phone portrait: Buttons, Sticks/SOCD, then Vibrate below them; on phone landscape
           (sideways), .panels overlays Sticks and Buttons via explicit grid placement. -->
      <div class="top" class:gone={aside} bind:clientHeight={stackHeight}>
        {#each side as card (card)}
          {@const cardSource = info.source === 'webhid' ? 'webhid' : 'gamepad'}
          {#if card === 'buttons'}
            <div class="buttons" class:alone={side.length === 1} data-card-source={cardSource}>
              <parts.ButtonsCard
                {controller}
                labels={drawn.labels}
                name={nameOf(controller, controllers)}
              />
            </div>
          {:else if card === 'socd'}
            <div class="socd" data-card-source={cardSource}>
              <parts.SocdCard {controller} />
            </div>
          {:else}
            <!-- As wide as its circles and figures, never squeezed, so its width is what they
                 need. -->
            <div class="sticks" data-card-source={cardSource} bind:offsetWidth={sticksWidth}>
              <parts.SticksCard
                {controller}
                stacked={paired || beside || lined || squeezed || sideways}
              />
            </div>
          {/if}
        {/each}
      </div>
      {#if panelled}
        <div class="panels">
          {#each panels as panel, i (panel.key)}
            <div
              class="panel"
              class:first={i === 0}
              class:second={i > 0}
              data-panel={panel.key}
              data-card-source={panel.source}
              bind:offsetHeight={panelHeights[i]}
            >
              {@render panel.card()}
            </div>
          {/each}
        </div>
      {/if}
      {#if rated}
        <div class="rate" data-card-source="webhid" bind:offsetHeight={rateHeight}>
          <parts.RateCard {controller} />
        </div>
      {/if}
      {#if moved}
        <div class="motion" data-card-source="webhid" bind:offsetHeight={motionHeight}>
          <parts.MotionCard {controller} labels={drawn.labels} />
        </div>
      {/if}
    {/if}
  </div>
{:else if about}
  <!-- On the website's landing, the four side by side, each saying what it will show over a
       picture of it that plays along with the empty pad's demo. -->
  <div class="cards landing" class:paused data-tiles-waiting>
    {#each LANDING as [text, says, picture], i (i)}
      <section class="tile cut" data-waiting>
        <span class="title">{text()}</span>
        <div class="picture {picture}" aria-hidden="true">
          {#if picture === 'presses'}
            {#each PRESSED as at, i (i)}<i style:--at={at ? `${at}s` : undefined}></i>{/each}
          {:else if picture === 'turns'}
            <i><b></b></i><i class="right"><b></b></i>
          {:else if picture === 'bars'}
            {#each BARS as height, i (i)}<i style:--h="{height}%" style:--at="{i * 0.05}s"
              ></i>{/each}
          {:else}
            {#each TRACES as lines, i (i)}
              <i
                ><svg viewBox="0 0 200 20" preserveAspectRatio="none"
                  >{#each lines as [axis, d] (axis)}<path class={axis} {d} />{/each}</svg
                ></i
              >
            {/each}
          {/if}
        </div>
        <p class="about">{says()}</p>
      </section>
    {/each}
  </div>
  <ul class="extras" aria-label={m.landing_extras()}>
    {#each EXTRAS as [icon, text] (icon)}
      <li data-cut-control><Icon name={icon} />{text()}</li>
    {/each}
  </ul>
{:else}
  <!-- Each waiting with a dash, placed as the cards are for a pad with sticks, as most have. -->
  <div class="cards waiting" class:two={twoToARow} bind:clientWidth={width} data-tiles-waiting>
    <div class="buttons">
      <ButtonsFrame shown={standard} waiting />
    </div>
    <div class="sticks" bind:offsetWidth={sticksWidth}>
      <SticksFrame circle={emptyCircle} figure={dash} waiting />
    </div>
    {#each WAITING as text, i (i)}
      <section class="tile cut" data-waiting>
        <span class="title">{text()}</span>
        <div class="big waiting">—</div>
        <div class="sub"></div>
      </section>
    {/each}
  </div>
{/if}

<!-- The Buttons card before any pad: a standard pad's controls, each a dashed tile. -->
{#snippet standard()}
  <ul class="tiles">
    {#each STANDARD as control (control.id)}
      <li class="tile" data-chip={control.id} title={control.text}>
        <span class="name"><ControlLabel id={control.id} text={control.text} labels="xbox" /></span>
      </li>
    {/each}
  </ul>
{/snippet}

<!-- A stick circle's place, before any pad: its outline, dashed, as the empty pad's is. -->
{#snippet emptyCircle()}
  <div class="empty-circle"></div>
{/snippet}

{#snippet dash(side: StickSide, row: Figure)}
  <td class="{row === 'edge' ? 'edge' : 'num'} {side}">—</td>
{/snippet}

<style>
  @layer components {
    /* Buttons, Sticks, Polling rate and Motion, one under another, each as tall as what it
       shows; on a stage wider than a phone's, a pad's cards are the stage's own (below). The stick
       circles' size, from the stage's own width and height alone (see SticksCard.svelte). */
    .cards {
      --circle: clamp(6rem, min(12cqi, 22cqb), 8.5rem);
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      align-items: start;
      gap: 8px;
      min-inline-size: 0;
    }

    /* Waiting, two to a row: Buttons beside Sticks, which keeps its own width, and the two others
       under them, since a card's own content never widens its column: each card is a container
       of its own width. */
    .cards.two {
      grid-template-columns: minmax(0, 1fr) auto;
    }

    .buttons,
    .socd,
    .rate,
    .motion,
    .panel {
      display: grid;
      gap: 8px;
      min-inline-size: 0;
    }

    /* Buttons and Sticks, one under the other; and the panels' cards, which come first, under the
       drawing, as on a narrow stage (Stage.svelte). */
    .top,
    .panels {
      display: grid;
      gap: 8px;
      min-inline-size: 0;
    }

    /* Two to a row, where the first panel's card needs both columns and a second comes under it,
       Sticks and Buttons step aside. */
    .top.gone {
      display: none;
    }

    /* As wide as its circles and figures, never squeezed or stretched, so its width is what they
       need. */
    .sticks {
      display: grid;
      justify-self: start;
      inline-size: max-content;
    }

    .empty-circle {
      aspect-ratio: 1;
      border: 1.5px dashed var(--border);
      border-radius: 50%;
    }

    .waiting td {
      color: var(--text-muted);
    }

    /* On the landing, the four side by side, each as tall as the tallest, so a line that runs to
       two in one of them leaves the row even, and no wider than a picture needs, the row centred
       under the pad rather than stretched from edge to edge. Their columns keep a card's content
       from widening them, so the cards need not be containers, which Safari sizes too short when
       a line wraps. */
    .cards.landing {
      grid-template-columns: repeat(4, minmax(0, 17rem));
      grid-template-areas: none;
      align-items: stretch;
      justify-content: center;
    }

    .cards.landing .tile {
      container-type: normal;
    }

    /* Cut corners, drawn behind the card (see components.css). */
    .tile {
      --c: 12px;
      --cut-fill: var(--surface);
      --cut-line: var(--border-subtle);
      --cut-notch: var(--accent);
      position: relative;
      display: grid;
      align-content: start;
      gap: 3px;
      min-inline-size: 0;
      min-block-size: 88px;
      padding-block: 8px 10px;
      padding-inline: 12px;
      container: tile / inline-size;
    }

    .title {
      font-size: 11px;
      font-weight: 650;
      font-family: var(--font-mono);
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: var(--text-muted);
    }

    .big {
      font-size: 20px;
      font-weight: 700;
      line-height: 1.2;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .about {
      margin: 2px 0 0;
      font-size: 13px;
      line-height: 1.35;
      color: var(--text-muted);
    }

    /* The landing's pictures, each in the parts its card will show, dashed until the demo lights
       them, as a pad's would be: the Buttons card's tiles, two stick circles, a histogram and two
       motion traces. They play the demo's three rounds with the empty pad (Stage.svelte) and rest
       with it, on what it showed them: the tiles it pressed marked, and the histogram's bars up.
       With reduced motion they stand still. */
    .picture {
      block-size: 56px;
      margin-block: 8px 4px;
    }

    .presses {
      display: grid;
      grid-template-columns: repeat(8, minmax(0, 1fr));
      align-content: center;
      gap: 5px;
    }

    .presses i,
    .turns i,
    .bars i,
    .traces i {
      border: 1px dashed var(--border);
    }

    .presses i {
      block-size: 22px;
    }

    .turns {
      display: flex;
      justify-content: center;
      gap: 15%;
    }

    .turns i {
      position: relative;
      aspect-ratio: 1;
      border-radius: 50%;
    }

    /* The stick's dot, at its centre while it rests, and round the circle's rim as it turns. */
    .turns b {
      position: absolute;
      inset: 50%;
    }

    .turns b::after {
      content: '';
      position: absolute;
      inline-size: 8px;
      block-size: 8px;
      border-radius: 50%;
      background: var(--accent);
      box-shadow: 0 0 8px var(--accent-glow);
      translate: -50% -50%;
    }

    .bars {
      display: flex;
      align-items: flex-end;
      gap: 4px;
      border-block-end: 1px dashed var(--border);
    }

    .bars i {
      flex: 1;
      block-size: var(--h);
      border-block-end: 0;
    }

    /* The traces' boxes in a solid hairline, as tall as the tiles' two rows. */
    .traces {
      display: grid;
      align-content: center;
      gap: 5px;
    }

    .traces i {
      block-size: 22px;
      overflow: hidden;
      border-style: solid;
      border-color: var(--border-subtle);
    }

    .traces svg {
      display: block;
      inline-size: 200%;
      block-size: 100%;
    }

    .traces path {
      fill: none;
      stroke-width: 1.5;
      vector-effect: non-scaling-stroke;
    }

    /* Three greys rather than the Motion card's colours, so the traces read as a sketch of what
       the card will show, as the other pictures' dashes do, not as readings. */
    .traces .x {
      stroke: color-mix(in oklab, var(--text), var(--surface) 25%);
    }

    .traces .y {
      stroke: color-mix(in oklab, var(--text), var(--surface) 50%);
    }

    .traces .z {
      stroke: color-mix(in oklab, var(--text), var(--surface) 70%);
    }

    @media (prefers-reduced-motion: no-preference) {
      /* The colours the tiles' keyframes name, as registered colours that follow the mode as it
         changes (see base.css): a tile's line at rest, lit, and marked as pressed so far, with
         its fill. */
      .cards.landing {
        --demo-line: var(--border);
        --demo-lit: var(--pad-lit);
        --demo-marked-line: color-mix(in oklab, var(--accent), var(--surface) 45%);
        --demo-marked: var(--accent-soft);
      }

      /* The tiles' and the bars' third round stops a tenth short of its end, before the loop
         would clear the marks and lower the bars. */
      .presses i[style] {
        animation: demo-tile 6s ease-out 2.9 both;
        animation-delay: var(--at);
      }

      .turns b {
        inset: 18%;
        animation: demo-orbit 6s linear 3 both;
        animation-delay: 0.3s;
      }

      /* The right turns the other way, at 1.9 seconds in, as the empty pad's right stick does. */
      .turns .right b {
        animation-delay: -2.8s;
        animation-direction: reverse;
      }

      .bars i {
        transform-origin: bottom;
        animation: demo-bar 6s ease-out 2.9 both;
        animation-delay: var(--at);
      }

      /* Both boxes on one clock, as the card's traces are, at an easy pace: twice across, in the
         time the demo's three rounds take. */
      .traces svg {
        animation: demo-wave 9s linear 2;
      }

      /* Important, since each part's animation says it runs. */
      .paused * {
        animation-play-state: paused !important;
      }
    }

    /* A tile pressed: lit, then marked as pressed so far, in a lighter line, until the loop
       starts over. */
    @keyframes demo-tile {
      0%,
      100% {
        border-color: var(--demo-line);
      }

      2% {
        border-style: solid;
        border-color: var(--demo-lit);
        background: var(--demo-lit);
      }

      7%,
      92% {
        border-style: solid;
        border-color: var(--demo-marked-line);
        background: var(--demo-marked);
      }
    }

    /* The dot taken once round in 1.3 seconds, then gone until the loop comes round. */
    @keyframes demo-orbit {
      0% {
        opacity: 0;
      }

      1%,
      20.5% {
        opacity: 1;
      }

      21.7%,
      100% {
        rotate: 1turn;
        opacity: 0;
      }
    }

    @keyframes demo-bar {
      0%,
      100% {
        scale: 1 0.04;
      }

      25%,
      90% {
        scale: 1;
      }
    }

    @keyframes demo-wave {
      to {
        translate: -50%;
      }
    }

    /* What else padbench tests, a chip each, under the four. */
    .extras {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 8px;
      margin: 14px 0 0;
      padding: 0;
      list-style: none;
    }

    .extras li {
      --cut-control: 4px;
      display: inline-flex;
      align-items: center;
      gap: 7px;
      min-block-size: 30px;
      padding-inline: 10px 12px;
      border: 1px solid var(--border-subtle);
      background: var(--surface);
      font-size: 13px;
      font-weight: 500;
    }

    .extras :global(.icon) {
      inline-size: 16px;
      block-size: 16px;
      color: var(--accent-text);
    }

    /* Two lines, as a pad's cards would take, under the dash. */
    .sub {
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      line-clamp: 2;
      overflow: hidden;
      min-block-size: 2lh;
      font-size: 12px;
      color: var(--text-muted);
    }

    .waiting {
      color: var(--text-muted);
    }

    /* On a stage wider than a phone's, a pad's cards stand under the drawing in a block of their
       own, which the stage places under it and scales as a whole where they need to be smaller
       rather than have it scroll (Stage.svelte): one under another, the panels' cards first, then
       Buttons, Sticks or what stands in its place, Polling rate and Motion, each as tall as it is,
       in a column as wide as the Sticks card, or the stage's width where it has less, in its
       middle; two to a row; or in one row. Beside the drawing, they are the stage's own grid items
       for a pad with Motion, each in its area there, and for any other a column of their own. */
    :global(:where(:root:not([data-phone]))) .top {
      display: contents;
    }

    :global(:where(:root:not([data-phone]))) .placed {
      display: grid;
      grid-template-columns: minmax(0, var(--column, 36rem));
      justify-content: center;
      gap: 10px;
    }

    :global(:where(:root:not([data-phone]))) .panels {
      gap: 10px;
    }

    :global(:where(:root:not([data-phone]))) .placed :is(.buttons, .sticks, .socd, .rate, .motion) {
      align-self: start;
    }

    /* Beside the drawing, for a pad with Motion: Sticks over Buttons in a stack of their own,
       whatever the drawing's height, which the stage sets from theirs, and under them and the
       drawing, Polling rate and Motion, or the panels' cards in their places, one height; each
       scaled as the stage scales them. */
    :global(:where(:root:not([data-phone]))) .placed.beside {
      display: contents;
    }

    :global(:where(:root:not([data-phone]))) .placed.beside > .top {
      grid-area: top;
      display: grid;
      align-self: start;
      gap: 10px;
    }

    :global(:where(:root:not([data-phone]))) .placed.beside > .rate {
      grid-area: rate;
    }

    :global(:where(:root:not([data-phone]))) .placed.beside > .motion {
      grid-area: motion;
    }

    :global(:where(:root:not([data-phone]))) .placed.beside :is(.rate, .motion, .panel) {
      align-self: stretch;
    }

    :global(:where(:root:not([data-phone]))) .placed.beside > .panels {
      display: contents;
    }

    :global(:where(:root:not([data-phone]))) .placed.beside .panel.first {
      grid-area: motion;
    }

    :global(:where(:root:not([data-phone]))) .placed.beside .panel.second {
      grid-area: rate;
    }

    :global(:where(:root:not([data-phone])))
      .placed.beside.motion-place
      > :is(.top, .rate, .motion),
    :global(:where(:root:not([data-phone]))) .placed.beside.motion-place .panel {
      zoom: var(--scale, 1);
    }

    /* For a pad without Motion, a column of their own at the drawing's end, from its top, scaled as
       a whole: the stack, and under it Polling rate or the panels' cards, one under another. */
    :global(:where(:root:not([data-phone]))) .placed.beside:not(.motion-place) {
      display: grid;
      grid-area: cards;
      grid-template-columns: minmax(0, 1fr);
      grid-template-areas:
        'top'
        'rest';
      align-self: start;
      gap: 10px;
      zoom: var(--scale, 1);
    }

    :global(:where(:root:not([data-phone])))
      .placed.beside:not(.motion-place)
      > :is(.rate, .panels) {
      display: grid;
      grid-area: rest;
    }

    /* Two to a row, in a block of their own at the stage's foot (Stage.svelte), in its middle:
       each card as wide as the stage's least for a card two to a row, 19rem, or half the room
       where there is less, so they never stretch to the stage's ends; a row for Polling rate
       and Motion only where the pad has them, so the block ends with its cards. */
    :global(:where(:root:not([data-phone]))) .placed.paired {
      display: grid;
      grid-template-columns: repeat(2, min(19rem, (100% - 14px) / 2));
      grid-template-areas: 'sticks buttons';
      justify-content: center;
      gap: 10px 14px;
    }

    :global(:where(:root:not([data-phone]))) .placed.paired .top > .buttons {
      grid-area: buttons;
    }

    :global(:where(:root:not([data-phone]))) .placed.paired .top > :is(.sticks, .socd) {
      grid-area: sticks;
    }

    :global(:where(:root:not([data-phone]))) .placed.paired > .rate {
      grid-area: rate;
    }

    :global(:where(:root:not([data-phone]))) .placed.paired > .motion {
      grid-area: motion;
    }

    :global(:where(:root:not([data-phone]))) .placed:is(.paired, .lined) > .panels {
      display: contents;
    }

    :global(:where(:root:not([data-phone]))) .placed.paired:is(.rated, .moved) {
      grid-template-areas:
        'sticks buttons'
        'rate motion';
    }

    /* A panel's card right under the drawing, over Sticks and Buttons, across both columns, or
       two side by side, each in a column; where the first needs both columns and a second
       comes, the two one under the other, Sticks and Buttons stepping aside. */
    :global(:where(:root:not([data-phone]))) .placed.paired.panelled {
      grid-template-areas:
        'first first'
        'sticks buttons';
    }

    :global(:where(:root:not([data-phone]))) .placed.paired.pair:not(.wide) {
      grid-template-areas:
        'first second'
        'sticks buttons';
    }

    :global(:where(:root:not([data-phone]))) .placed.paired.aside {
      grid-template-areas:
        'first first'
        'second second';
    }

    /* Together with Polling rate and Motion, where the stage has room for them all (Stage.svelte):
       the panels' cards over the four, nothing stepping aside. */
    :global(:where(:root:not([data-phone]))) .placed.paired.together {
      grid-template-areas:
        'first first'
        'sticks buttons'
        'rate motion';
    }

    :global(:where(:root:not([data-phone]))) .placed.paired.together.pair:not(.wide) {
      grid-template-areas:
        'first second'
        'sticks buttons'
        'rate motion';
    }

    :global(:where(:root:not([data-phone]))) .placed.paired.together.pair.wide {
      grid-template-areas:
        'first first'
        'second second'
        'sticks buttons'
        'rate motion';
    }

    :global(:where(:root:not([data-phone]))) .placed.paired .panel.first {
      grid-area: first;
    }

    :global(:where(:root:not([data-phone]))) .placed.paired .panel.second {
      grid-area: second;
    }

    /* All in one row, where the stage is wide enough for them (Stage.svelte), in its middle:
       each card 19rem wide, as two to a row, or as little as 18rem where the row has less room,
       Motion too, its traces beside a small pad; all one height. */
    :global(:where(:root:not([data-phone]))) .placed.lined {
      display: flex;
      justify-content: center;
      gap: 10px 14px;
    }

    :global(:where(:root:not([data-phone])))
      .placed.lined
      :is(.buttons, .sticks, .socd, .rate, .motion) {
      flex: 0 1 19rem;
      min-inline-size: 18rem;
    }

    /* Together with Polling rate and Motion, where the stage has room for them all (Stage.svelte):
       the panels' cards in a row of their own over the four, in its middle. */
    :global(:where(:root:not([data-phone]))) .placed.lined.together {
      flex-wrap: wrap;
    }

    :global(:where(:root:not([data-phone]))) .placed.lined.together > .panels {
      display: flex;
      flex: 0 0 100%;
      justify-content: center;
      gap: 10px 14px;
    }

    /* The panels' cards first in the row, ahead of Sticks and Buttons: the first 32rem wide, or
       where the pad has no Motion and the card needs no more, as Polling rate; a second as
       Polling rate. */
    :global(:where(:root:not([data-phone]))) .placed.lined .panel.first {
      flex: none;
      inline-size: 32rem;
    }

    :global(:where(:root:not([data-phone]))) .placed.lined:not(.motion-place, .wide) .panel.first,
    :global(:where(:root:not([data-phone]))) .placed.lined .panel.second {
      flex: 0 1 19rem;
      inline-size: auto;
      min-inline-size: 18rem;
    }

    :global(:where(:root:not([data-phone])))
      .placed:is(.paired, .lined)
      :is(.buttons, .sticks, .socd, .rate, .motion, .panel) {
      align-self: stretch;
    }

    /* Beside the drawing and two to a row, and one under another on a stage narrower than its
       circles beside its figures, the Sticks card is as wide as its column, its circles over its
       figures; two to a row, a card alone in its row, Buttons with nothing in the Sticks
       card's place or Polling rate without Motion, is across both columns. */
    :global(:where(:root:not([data-phone]))) .placed:is(.paired, .beside, .squeezed) .sticks {
      justify-self: stretch;
      inline-size: auto;
    }

    /* Under the drawing, Motion is as wide as its column, which the stage makes as wide as the
       drawing with its meters, or as its traces need to stay beside its pad. */
    :global(:where(:root:not([data-phone]))) .placed.beside > .motion {
      justify-self: stretch;
    }

    :global(:where(:root:not([data-phone]))) .placed.paired .buttons.alone,
    :global(:where(:root:not([data-phone]))) .placed.paired:not(.moved) .rate {
      grid-column: 1 / -1;
    }

    @media (orientation: portrait) {
      /* One under another, each across the stage, the circles small enough that Sticks stands
         on the first screen under the drawing and Buttons. */
      :global(:where(:root[data-phone])) .cards,
      :global(:where(:root[data-phone])) .cards.two {
        --circle: min(32cqi, 7.5rem);
        grid-template-columns: minmax(0, 1fr);
      }

      :global(:where(:root[data-phone])) .sticks {
        justify-self: stretch;
        inline-size: auto;
      }

      :global(:where(:root[data-phone])) .tile {
        min-block-size: 60px;
      }

      :global(:where(:root[data-phone])) .big {
        font-size: 16px;
      }
    }

    /* On the landing in a window narrower than 45em, a phone's or a computer's, two to a row. */
    @media (max-width: 44.99em) {
      .cards.landing {
        grid-template-columns: repeat(2, minmax(0, 17rem));
      }
    }

    /* On a phone held sideways, the stage's own grid items, beside the drawing (Stage.svelte):
       Sticks, its circles over its figures, then Buttons, each a column as tall as the stage; or
       a panel's card across both their places, Sticks and Buttons stepping aside. */
    .placed.sideways,
    .placed.sideways > .top {
      display: contents;
    }

    /* Sticks as wide as its figures need, each on one line, its two circles side by side over
       them, as large as they are anywhere; the Opposite directions card, in its place for a pad
       without sticks, as wide as two circles, smaller on a narrower screen, so the drawing keeps
       its room; Buttons three tiles a row, or four, five or six for a pad with more controls,
       whose card's width, a container's, the tiles cannot give it. */
    .placed.sideways {
      --circle: clamp(4.75rem, 12vw - 0.5rem, 6rem);
    }

    .placed.sideways > .top > :is(.sticks, .socd) {
      grid-area: sticks;
    }

    .placed.sideways > .top > .sticks {
      --circle: 6rem;
      inline-size: max-content;
    }

    .placed.sideways > .top > .socd {
      inline-size: calc(2 * var(--circle) + 8px + 24px);
    }

    .placed.sideways > .top > .buttons {
      --tiles: 3;
      grid-area: buttons;
      inline-size: calc(var(--tiles) * 2rem + (var(--tiles) - 1) * 4px + 24px);
    }

    .placed.sideways > .top > .buttons:has(:global(.tiles > :nth-child(19))) {
      --tiles: 4;
    }

    .placed.sideways > .top > .buttons:has(:global(.tiles > :nth-child(25))) {
      --tiles: 5;
    }

    .placed.sideways > .top > .buttons:has(:global(.tiles > :nth-child(31))) {
      --tiles: 6;
    }

    /* A panel's card across Sticks' and Buttons' columns, which keep their widths under it, unseen,
       so the drawing keeps its size as the card opens; scrolling inside where it is the taller. */
    .placed.sideways > .panels {
      grid-column: 2 / -1;
      grid-row: 1 / -1;
      align-content: start;
      min-block-size: 0;
      overflow-y: auto;
    }

    .placed.sideways.panelled > .top > * {
      visibility: hidden;
    }

    .placed.sideways > .top > * {
      align-self: stretch;
      min-block-size: 0;
    }

    /* Website page view areas (direct grid children of .pv-shell via display: contents). */
    .pv-buttons {
      grid-area: buttons;
      display: grid;
      min-inline-size: 0;
      align-self: stretch;
    }

    /* Keep standard pads' buttons (17–19 controls) on a single row whenever width allows,
       stretching tiles evenly across the card while wrapping cleanly on narrow screens or pads
       with extra controls. */
    .pv-buttons :global(.buttons-card .tiles) {
      grid-template-columns: repeat(auto-fill, minmax(2.25rem, 1fr));
      gap: 3px;
    }

    .pv-buttons :global(.buttons-card .tiles:has(> :nth-child(10))) {
      grid-template-columns: repeat(auto-fit, minmax(1.6875rem, 1fr));
    }

    .pv-buttons :global(.buttons-card .tile) {
      block-size: 2.125rem;
      font-size: 11.5px;
    }

    .pv-buttons :global(.buttons-card .tile svg) {
      inline-size: 14px;
      block-size: 14px;
    }

    .pv-buttons :global(.buttons-card .tile .pull) {
      font-size: 8.5px;
    }

    .pv-diag {
      --circle: 5.5rem;
      grid-area: diag;
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      grid-auto-rows: minmax(0, auto);
      gap: 12px;
      align-items: stretch;
      min-inline-size: 0;
    }

    .pv-diag.quad {
      grid-auto-rows: 1fr;
    }

    .pv-diag.single-row {
      align-content: start;
    }

    .pv-diag.single-top > .pv-top-left,
    .pv-diag.single-top > .pv-top-right,
    .pv-diag > .span-full {
      grid-column: 1 / -1;
    }

    .pv-extras {
      grid-area: extras;
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 14px;
      align-items: stretch;
      min-inline-size: 0;
    }

    .pv-extras.pair {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .pv-cell {
      display: grid;
      min-inline-size: 0;
      align-self: stretch;
    }

    .pv-buttons > :global(*),
    .pv-cell > :global(*) {
      inline-size: 100%;
      block-size: 100%;
    }

    /* Per-card source cue: clean card surface everywhere to avoid white-in-tinted box clutter;
       Gamepad API uses neutral border + accent notch, WebHID uses violet border + notch + title. */
    :is(.pv-buttons, .pv-cell)[data-card-source='gamepad'] :global(.cut) {
      --cut-fill: var(--surface);
      --cut-line: var(--border-subtle);
      --cut-notch: var(--accent);
    }

    :is(.pv-buttons, .pv-cell)[data-card-source='webhid'] :global(.cut) {
      --cut-fill: var(--surface);
      --cut-line: var(--extra-line);
      --cut-notch: var(--extra);
    }

    :is(.pv-buttons, .pv-cell)[data-card-source='webhid'] :global(.cut > .head h3) {
      color: var(--extra-text);
    }

    @container stage (max-width: 37.99rem) {
      .pv-diag,
      .pv-diag.quad {
        grid-template-columns: minmax(0, 1fr);
        grid-auto-rows: auto;
      }
    }

    @container stage (max-width: 43.99rem) {
      .pv-extras.pair {
        grid-template-columns: minmax(0, 1fr);
      }
    }
  }
</style>
