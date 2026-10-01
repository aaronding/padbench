<!--
  The five tiles under the drawing (docs/plan.md, Tiles), each opening its tab in the details:
    - Device: the controller's model, or failing one its name; its connection and ids, marked when
      advanced mode reads it, and what a copied id presents it as; and "Which pad is this?" where
      that is not settled, which the Device tab it opens asks. Its spec sheet joins it with spec
      sheets (milestone 11);
    - Chatter: how many bounces, and the latest, where the source reads often enough to see one;
      through the Gamepad API no figure, but the way to advanced mode where WebHID could read the
      pad, or "Not measurable here";
    - Seen: how many of the drawn controls have been pressed, and the next few not yet;
    - Polling rate, labelled by what it counts: every report, state changes a second, or "Not
      measurable here" through the Gamepad API;
    - Motion: a small 3D pad turned as the controller is, with pitch, roll and yaw beside it,
      where the source reads the sensors, or why not.
  Where WebHID could read the pad, Chatter, Polling rate and Motion link to advanced mode instead
  of saying why they cannot; where it could or does, Polling rate and Motion are tinted with the
  accent, since they show what most testers cannot. The tile whose tab is open in the panel is
  marked, as a chosen tab is.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import type { Controller } from '$lib/input/controllers.svelte';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { getWebHid } from '$lib/input/webhid';
  import { deviceLabel } from '$lib/model/labels';
  import { modelName, NONE } from '$lib/model/models';
  import { hasNoMotion, motionUnits, tilt } from '$lib/model/motion';
  import { countsChatter } from '$lib/model/stats';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';
  import { advancedOffered, readInAdvancedMode } from '../advanced';
  import { drawnControls } from '../drawn';
  import LabelledMessage from '../LabelledMessage.svelte';
  import { LABEL_MARK } from '../control-glyph';
  import Icon from '../Icon.svelte';
  import Pad3D from '../Pad3D.svelte';
  import { controlLabel, nameOf } from '../names';
  import { getScreen, type Tab } from './screen-state.svelte';

  /** The chosen controller; with none, the tiles wait, each with a dash. What follows reads it
   * only while there is one, since a derived value is worked out only when read. */
  let { controller: given }: { controller?: Controller } = $props();
  const controller = $derived(given as Controller);

  const controllers = getControllers();
  const screen = getScreen();
  const webhid = getWebHid();

  const whole = new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 0 });
  const degrees = new Intl.NumberFormat(getLocale(), {
    maximumFractionDigits: 1,
    minimumFractionDigits: 1,
    signDisplay: 'negative'
  });
  const hex = (n: number) => n.toString(16).padStart(4, '0');

  /** Now, in page microseconds, a second at a time, for how long ago the latest bounce was. */
  let now = $state(0);
  onMount(() => {
    now = performance.now() * 1000;
    const timer = setInterval(() => (now = performance.now() * 1000), 1000);
    return () => clearInterval(timer);
  });

  const info = $derived(controller.info);
  const drawn = $derived(screen.drawn(info));
  /** A control's label, by its id, as the drawing labels it. */
  const label = (id: string) => controlLabel(info, id, drawn);

  const known = $derived(screen.recognise(info));
  /** Whether the Device tab asks which pad this is: models fit and none is settled, or the pad
   * reports nothing to find one by. */
  const asks = $derived(
    screen.models !== undefined &&
      !known.model &&
      screen.answer(info) !== NONE &&
      !info.keyboard &&
      (known.candidates.length > 0 || (info.name === undefined && info.vendor === undefined))
  );
  const busText = { usb: m.bus_usb, bluetooth: m.bus_bluetooth, dongle: m.bus_dongle } as const;
  const ids = $derived.by(() => {
    const parts: string[] = [];
    const bus = info.bus === 'unknown' ? known.bus : info.bus;
    if (known.presentsAs) parts.push(m.tile_presents_as({ name: known.presentsAs }));
    if (bus) parts.push(busText[bus]());
    if (info.vendor !== undefined && info.product !== undefined) {
      parts.push(`${hex(info.vendor)}:${hex(info.product)}`);
    }
    return parts.join(' · ');
  });

  const chatter = $derived.by(() => {
    void controller.version;
    const { bounceCount, chatter: latest } = controller.stats;
    const last = latest[0];
    return {
      count: bounceCount,
      last: last && {
        control: { id: last.control, text: label(last.control) },
        ms: whole.format(Math.max(1, last.gapUs / 1000)),
        ago: whole.format(Math.max(0, (now - last.t) / 1_000_000))
      }
    };
  });

  const seen = $derived.by(() => {
    void controller.version;
    const all = drawnControls(info, drawn.layout, drawn.labels);
    const yet = all.filter(({ control }) => !controller.stats.presses.has(control.id));
    return {
      seen: all.length - yet.length,
      total: all.length,
      next: yet
        .slice(0, 3)
        .map(({ control }) => ({ id: control.id, text: deviceLabel(control, drawn) }))
    };
  });

  const offered = $derived(advancedOffered(info, controllers));
  /** What advanced mode measures, which most testers cannot: the polling rate and motion stand
   * out where it reads this pad or could. */
  const featured = $derived(offered || info.source === 'webhid');

  const motion = $derived.by(() => {
    const values = controller.motion;
    if (info.motion && values) {
      const { accel } = motionUnits(values, info.motion.gyroRange, info.motion.accelRange);
      const { pitch, roll } = tilt(...accel);
      return { kind: 'read' as const, pitch, roll, yaw: controller.stats.yaw };
    }
    return { kind: hasNoMotion(info) ? ('none' as const) : ('unread' as const) };
  });

  const selected = (tab: Tab) => screen.panelOpen && screen.tab === tab;
</script>

{#snippet title(tab: Tab, text: string)}
  <button type="button" class="title" aria-controls="details" onclick={() => screen.open(tab)}>
    <span>{text}</span>
    <Icon name="chevron" />
  </button>
{/snippet}

<!-- Where advanced mode would measure what the tile shows, the way to it, in place of saying it
     cannot be measured here. -->
{#snippet advanced()}
  <div class="offer">
    <button type="button" class="link" onclick={() => readInAdvancedMode(webhid, info)}>
      <Icon name="hid" />{m.tile_use_advanced()}
    </button>
  </div>
{/snippet}

{#if given}<div class="tiles">
    <section class="tile cut device" class:selected={selected('device')} data-tile="device">
      {@render title('device', m.tile_device())}
      <div class="big">
        {known.model ? modelName(known.model) : nameOf(controller, controllers)}
      </div>
      <div class="sub">
        {#if asks}
          <strong class="ask" data-ask="which-pad">{m.which_pad()}</strong>
        {/if}
        {ids || (asks ? '' : m.tile_device_unknown())}
        {#if info.source === 'webhid'}
          <span class="mark"><Icon name="hid" />{m.tile_advanced()}</span>
        {/if}
      </div>
    </section>

    <section class="tile cut" data-tile="chatter">
      {@render title('timing', m.tile_chatter())}
      {#if !countsChatter(info.capabilities.buttonChanges)}
        <!-- No figure, not even 0: a zero from readings too far apart is no result. -->
        {#if offered}
          {@render advanced()}
        {:else}
          <div class="sub">{m.tile_unmeasurable()}</div>
        {/if}
      {:else}
        <div class="big num">{whole.format(chatter.count)}</div>
        <div class="sub">
          {#if chatter.last}
            <LabelledMessage
              message={m.tile_chatter_last({
                control: LABEL_MARK,
                ms: chatter.last.ms,
                seconds: chatter.last.ago
              })}
              controls={[chatter.last.control]}
              labels={drawn.labels}
            />
          {:else}
            {m.tile_chatter_none()}
          {/if}
        </div>
      {/if}
    </section>

    <section class="tile cut" class:selected={selected('buttons')} data-tile="seen">
      {@render title('buttons', m.tile_seen())}
      <div class="big num">
        {m.tile_seen_value({ seen: whole.format(seen.seen), total: whole.format(seen.total) })}
      </div>
      <!-- Once every control is seen, the count says it all. -->
      <div class="sub">
        {#if seen.next.length > 0}
          <LabelledMessage
            message={m.tile_seen_next({ controls: seen.next.map(() => LABEL_MARK).join(' · ') })}
            controls={seen.next}
            labels={drawn.labels}
            together
          />
        {/if}
      </div>
    </section>

    <section class="tile cut" class:selected={selected('timing')} class:featured data-tile="rate">
      {@render title('timing', m.tile_rate())}
      {#if info.capabilities.reportRate === 'none' && offered}
        {@render advanced()}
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
          <Pad3D {controller} labels={drawn.labels} />
          <dl class="angles num">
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
        {@render advanced()}
      {:else}
        <div class="sub">{m.tile_motion_unread()}</div>
      {/if}
    </section>
  </div>
{:else}
  <div class="tiles" data-tiles-waiting>
    {#each [m.tile_device(), m.tile_chatter(), m.tile_seen(), m.tile_rate(), m.tile_motion()] as text, i (i)}
      <section class="tile cut" class:device={i === 0}>
        <span class="title">{text}</span>
        <div class="big waiting">—</div>
        <div class="sub">{i === 0 ? m.tile_waiting() : ''}</div>
      </section>
    {/each}
  </div>
{/if}

<style>
  @layer components {
    .tiles {
      grid-area: tiles;
      display: grid;
      grid-template-columns: minmax(0, 1.7fr) repeat(3, minmax(0, 1fr)) minmax(0, 1.35fr);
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

    /* What advanced mode measures, which most testers cannot: tinted with the accent, its value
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

    .ask {
      color: var(--accent-text);
    }

    .mark {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      color: var(--accent-text);
      font-weight: 700;
    }

    .mark :global(.icon) {
      inline-size: 13px;
      block-size: 13px;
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

    /* The pad takes what the angles leave, up to its own size, and goes where the tile is too
       narrow for both, so the angles never run past the tile's edge. */
    .turned {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      align-items: center;
      gap: 8px;
      min-inline-size: 0;
    }

    .turned :global(.pad3d) {
      inline-size: 100%;
      max-inline-size: 100px;
      block-size: auto;
      aspect-ratio: 100 / 56;
    }

    @container tile (max-width: 11rem) {
      .turned {
        grid-template-columns: auto;
      }

      .turned :global(.pad3d) {
        display: none;
      }
    }

    .angles {
      display: grid;
      grid-template-columns: auto auto;
      gap: 1px 8px;
      margin: 0;
      font-size: 12px;
      white-space: nowrap;
    }

    .angles dt {
      color: var(--text-muted);
    }

    .angles dd {
      margin: 0;
      font-weight: 700;
      text-align: end;
    }

    @media (max-width: 74.99em) {
      .tiles {
        grid-template-columns: minmax(0, 1.4fr) repeat(3, minmax(0, 1fr)) minmax(0, 1.3fr);
      }
    }

    @media (max-width: 44.99em) {
      .tiles {
        grid-template-columns: 1fr 1fr;
      }

      .device {
        grid-column: 1 / -1;
      }

      .tile {
        min-block-size: 60px;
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
