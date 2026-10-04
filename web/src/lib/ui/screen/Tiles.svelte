<!--
  The three tiles under the drawing (docs/plan.md, Tiles), each opening its tab in the details:
    - Buttons: how many of the drawn controls have been pressed, then the next few not yet, and
      then chatter: none, the controls that chattered, or through the Gamepad API, which reads too
      seldom to see a bounce, that it is not measurable here, with no figure. It opens the
      Controller tab at its buttons;
    - Polling rate, labelled by what it counts: every report, state changes a second, or "Not
      measurable here" through the Gamepad API;
    - Motion: a small 3D pad turned as the controller is, alone, since the Motion tab has the
      figures, its pitch, roll and yaw kept for screen readers; where the source reads the sensors,
      or why not.
  Where WebHID could read the pad, Polling rate and Motion link to it instead of saying why they
  cannot; where it could or does, they are tinted
  with the accent, since they show what most testers cannot. The tile whose tab is open in the
  panel is marked, as a chosen tab is. Before any pad, each waits with a dash, or on the website's
  landing says what it will show.
-->
<script lang="ts">
  import type { Controller } from '$lib/input/controllers.svelte';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { getWebHid } from '$lib/input/webhid';
  import { deviceLabel } from '$lib/model/labels';
  import { hasNoMotion } from '$lib/model/motion';
  import { countsChatter } from '$lib/model/stats';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';
  import { webHidOffered, chooseWebHid } from '../pad-source';
  import { drawnControls } from '../drawn';
  import LabelledMessage from '../LabelledMessage.svelte';
  import { LABEL_MARK } from '../control-glyph';
  import Icon from '../Icon.svelte';
  import { laterParts } from '../later.svelte';
  import { getScreen, type Part, type Tab } from './screen-state.svelte';

  /** The chosen controller; with none, the tiles wait, each with a dash, or where `about` is set,
   * as on the website's landing, saying what it will show. What follows reads the controller only
   * while there is one, since a derived value is worked out only when read. */
  let { controller: given, about = false }: { controller?: Controller; about?: boolean } = $props();
  const controller = $derived(given as Controller);

  const controllers = getControllers();
  const screen = getScreen();
  const webhid = getWebHid();
  /** The 3D pad comes with what only a pad shows, which a controller here has already loaded. */
  const parts = $derived(laterParts());

  const whole = new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 0 });
  const degrees = new Intl.NumberFormat(getLocale(), {
    maximumFractionDigits: 1,
    minimumFractionDigits: 1,
    signDisplay: 'negative'
  });

  const info = $derived(controller.info);
  const drawn = $derived(screen.drawn(info));
  /** Whether the source reads often enough to see a bounce. */
  const counted = $derived(countsChatter(info.capabilities.buttonChanges));

  const buttons = $derived.by(() => {
    void controller.version;
    const { presses, bounces } = controller.stats;
    const all = drawnControls(info, drawn.layout, drawn.labels, drawn.skin);
    const named = ({ control }: (typeof all)[number]) => ({
      id: control.id,
      text: deviceLabel(control, drawn)
    });
    const yet = all.filter(({ control }) => !presses.has(control.id));
    return {
      seen: all.length - yet.length,
      total: all.length,
      next: yet.slice(0, 3).map(named),
      chattered: all.filter(({ control }) => (bounces.get(control.id) ?? 0) > 0).map(named)
    };
  });

  const offered = $derived(webHidOffered(info, controllers, screen));
  /** What WebHID measures, which most testers cannot: the polling rate and motion stand
   * out where it reads this pad or could. */
  const featured = $derived(offered || info.source === 'webhid');

  const motion = $derived.by(() => {
    // Read again as each motion row moves the pad on.
    if (info.motion && controller.motion) {
      return { kind: 'read' as const, ...controller.orientation.angles() };
    }
    return { kind: hasNoMotion(info) ? ('none' as const) : ('unread' as const) };
  });

  const selected = (tab: Tab) => screen.panelShown && screen.tab === tab;

  /** The tiles before any pad: each one's title, and what it will show. */
  const WAITING = [
    [m.tile_buttons, m.tile_buttons_about],
    [m.tile_rate, m.tile_rate_about],
    [m.tile_motion, m.tile_motion_about]
  ] as const;
</script>

{#snippet title(tab: Tab, text: string, part?: Part)}
  <button
    type="button"
    class="title"
    aria-controls="details"
    onclick={() => screen.open(tab, part)}
  >
    <span>{text}</span>
    <Icon name="chevron" />
  </button>
{/snippet}

<!-- Where WebHID would measure what the tile shows, the way to it, in place of saying it
     cannot be measured here. -->
{#snippet useWebHid()}
  <div class="offer">
    <button
      type="button"
      class="link"
      onclick={() => chooseWebHid({ webhid, screen, controllers }, info)}
    >
      <Icon name="hid" />{m.tile_use_webhid()}
    </button>
  </div>
{/snippet}

{#if given}<div class="tiles">
    <section class="tile cut" class:selected={selected('controller')} data-tile="buttons">
      {@render title('controller', m.tile_buttons(), 'buttons')}
      <div class="big num">
        {m.tile_seen_value({
          seen: whole.format(buttons.seen),
          total: whole.format(buttons.total)
        })}
      </div>
      <!-- The next controls not yet seen, gone once every one is, and then chatter, on a line of
           its own: no figure where the source cannot count it, not even 0, since a zero from
           readings too far apart is no result. -->
      <div class="sub">
        <span class="line" data-next>
          {#if buttons.next.length > 0}
            <LabelledMessage
              message={m.tile_seen_next({
                controls: buttons.next.map(() => LABEL_MARK).join(' · ')
              })}
              controls={buttons.next}
              labels={drawn.labels}
              together
            />
          {/if}
        </span>
        <span class="line" class:bad={buttons.chattered.length > 0} data-chatter>
          {#if !counted}
            {m.tile_buttons_chatter_unmeasurable()}
          {:else if buttons.chattered.length > 0}
            <LabelledMessage
              message={m.tile_buttons_chatter({
                controls: buttons.chattered.map(() => LABEL_MARK).join(' · ')
              })}
              controls={buttons.chattered}
              labels={drawn.labels}
              together
            />
          {:else}
            {m.tile_buttons_no_chatter()}
          {/if}
        </span>
      </div>
    </section>

    <section class="tile cut" class:selected={selected('timing')} class:featured data-tile="rate">
      {@render title('timing', m.tile_rate())}
      {#if info.capabilities.reportRate === 'none' && offered}
        {@render useWebHid()}
      {:else if info.capabilities.reportRate === 'none'}
        <div class="sub">{m.tile_unmeasurable()}</div>
      {:else if !controller.rate}
        <div class="big">…</div>
        <div class="sub">{m.tile_rate_counting()}</div>
      {:else}
        {@const { hz, kind } = controller.rate}
        <!-- Now, the highest it kept since it connected, never below now, and what is
             counted. -->
        <div class="big num">{m.tile_rate_hz({ hz: whole.format(hz) })}</div>
        <div class="sub">
          <span class="line num"
            >{m.tile_rate_highest({
              hz: whole.format(Math.max(controller.rateHighest ?? 0, hz))
            })}</span
          >
          <span class="line"
            >{kind === 'state_changes'
              ? m.tile_rate_changes_note()
              : kind === 'capped'
                ? m.tile_rate_capped()
                : m.tile_rate_reports()}</span
          >
        </div>
      {/if}
    </section>

    <section class="tile cut" class:selected={selected('motion')} class:featured data-tile="motion">
      {@render title('motion', m.tile_motion())}
      {#if motion.kind === 'read'}
        <div class="turned">
          {#if parts}
            <parts.Pad3D {controller} labels={drawn.labels} />
          {/if}
          <!-- What the drawing shows, for screen readers alone, which it says nothing to. -->
          <dl class="angles visually-hidden">
            <dt>{m.motion_pitch()}</dt>
            <dd>{m.degrees({ value: degrees.format(motion.pitch) })}</dd>
            <dt>{m.motion_roll()}</dt>
            <dd>{m.degrees({ value: degrees.format(motion.roll) })}</dd>
            <dt>{m.motion_yaw()}</dt>
            <dd>{m.degrees({ value: degrees.format(motion.yaw) })}</dd>
          </dl>
        </div>
      {:else if motion.kind === 'none'}
        <div class="sub">{m.tile_motion_none()}</div>
      {:else if offered}
        {@render useWebHid()}
      {:else}
        <div class="sub">{m.tile_motion_unread()}</div>
      {/if}
    </section>
  </div>
{:else}
  <div class="tiles" data-tiles-waiting>
    {#each WAITING as [text, says], i (i)}
      <section class="tile cut">
        <span class="title">{text()}</span>
        {#if about}
          <p class="about">{says()}</p>
        {:else}
          <div class="big waiting">—</div>
          <div class="sub"></div>
        {/if}
      </section>
    {/each}
  </div>
{/if}

<style>
  @layer components {
    /* Buttons, whose lines name controls, is the widest; Motion holds only its pad. */
    .tiles {
      grid-area: tiles;
      display: grid;
      grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr) minmax(0, 1fr);
      gap: 8px;
    }

    /* Cut corners, drawn behind the tile (see components.css). */
    .tile {
      --c: 10px;
      --cut-fill: var(--surface);
      --cut-line: var(--border-subtle);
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

    .tile:hover {
      --cut-line: var(--border);
    }

    /* What WebHID measures, which most testers cannot: tinted with the accent, its value
       in the accent's text colour. */
    .tile.featured {
      --cut-fill: color-mix(in oklab, var(--surface), var(--accent-soft) 70%);
      --cut-line: color-mix(in oklab, var(--accent), var(--border-subtle) 45%);
    }

    .tile.featured:hover {
      --cut-line: var(--accent);
    }

    .featured .big {
      color: var(--accent-text);
    }

    /* The tile whose tab is open, marked as a chosen tab is: in the accent, and heavier. */
    .tile.selected {
      --cut-line: var(--accent);
      --cut-width: 2px;
    }

    @media (forced-colors: active) {
      .tile.selected {
        border: 2px solid Highlight;
      }
    }

    .title {
      --cut-control: 0px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      min-block-size: 0;
      padding: 0;
      border: 0;
      background: none;
      font-size: 11px;
      font-weight: 650;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--text-muted);
      text-align: start;
    }

    /* The whole tile opens its tab; what it holds that acts itself sits above. */
    .title::after {
      content: '';
      position: absolute;
      inset: 0;
    }

    .title:hover {
      background: none;
    }

    .title :global(.icon) {
      inline-size: 12px;
      block-size: 12px;
    }

    .big {
      font-size: 20px;
      font-weight: 700;
      line-height: 1.2;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    /* Before any pad, on the website, what the tile will show. */
    .about {
      margin: 2px 0 0;
      font-size: 13px;
      line-height: 1.35;
      color: var(--text-muted);
    }

    /* Two lines, kept even when one would do, so the tiles' height never follows what they
       say and the drawing above never resizes with a press. */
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

    /* A line of its own, cut short where the tile is narrow. */
    .line {
      display: block;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .waiting {
      color: var(--text-muted);
    }

    /* Chatter found: in the bad colour, as the Controller tab rings the controls. */
    .bad {
      font-weight: 700;
      color: var(--bad);
    }

    /* Above the tile's own press, which opens its tab. */
    .offer {
      position: relative;
      z-index: 1;
      display: flex;
      align-items: center;
      padding-block-start: 4px;
    }

    .link {
      --cut-control: 0px;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      min-block-size: 24px;
      padding: 0;
      border: 0;
      background: none;
      color: var(--accent-text);
      font-size: 13px;
      font-weight: 700;
      text-align: start;
      text-decoration: underline;
      text-underline-offset: 2px;
    }

    .link:hover {
      background: none;
      text-decoration-thickness: 2px;
    }

    .link :global(.icon) {
      flex: none;
      inline-size: 14px;
      block-size: 14px;
    }

    /* The pad alone, as wide as the tile lets it be, up to its own size. */
    .turned {
      min-inline-size: 0;
    }

    .turned :global(.pad3d) {
      display: block;
      inline-size: 100%;
      max-inline-size: 100px;
      block-size: auto;
      aspect-ratio: 100 / 56;
    }

    @media (max-width: 44.99em) {
      .tiles {
        grid-template-columns: 1fr 1fr;
      }

      .tile {
        min-block-size: 60px;
      }

      /* Buttons first, across the row, over the two that WebHID and the app add. */
      .tile:first-child {
        grid-column: 1 / -1;
      }

      /* A phone shows the tiles only while no tab is, so none is marked as open. */
      .tile.selected {
        --cut-line: var(--border-subtle);
        --cut-width: 1px;
      }

      .big {
        font-size: 16px;
      }
    }
  }
</style>
