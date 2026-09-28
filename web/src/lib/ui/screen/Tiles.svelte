<!--
  The five tiles under the drawing (docs/plan.md, Tiles), each opening its tab in the details:
    - Device: the controller's name, and its connection and ids, marked when advanced mode reads
      it. Its spec sheet joins it with spec sheets (milestone 11);
    - Chatter: how many bounces, and the latest;
    - Seen: how many of the drawn controls have been pressed, and the next few not yet;
    - Polling rate, labelled by what it counts: every report, state changes a second, or "Not
      measurable here" through the Gamepad API, with advanced mode where WebHID can read the pad;
    - Motion: a small 3D pad turned as the controller is, with pitch, roll and yaw beside it,
      where the source reads the sensors, or why not.
  The tile whose tab is open in the panel is marked, as a chosen tab is.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import type { Controller } from '$lib/input/controllers.svelte';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { getWebHid } from '$lib/input/webhid';
  import { deviceLabel } from '$lib/model/labels';
  import { hasNoMotion, motionUnits, tilt } from '$lib/model/motion';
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

  let { controller }: { controller: Controller } = $props();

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
  const label = (id: string) => controlLabel(info, id, drawn.labels);

  const busText = { usb: m.bus_usb, bluetooth: m.bus_bluetooth, dongle: m.bus_dongle } as const;
  const ids = $derived.by(() => {
    const parts: string[] = [];
    if (info.bus !== 'unknown') parts.push(busText[info.bus]());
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
        .map(({ control }) => ({ id: control.id, text: deviceLabel(control, info, drawn.labels) }))
    };
  });

  const offered = $derived(advancedOffered(info, controllers));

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

<div class="tiles">
  <section class="tile cut device" class:selected={selected('device')} data-tile="device">
    {@render title('device', m.tile_device())}
    <div class="big">{nameOf(controller, controllers)}</div>
    <div class="sub">
      {ids || m.tile_device_unknown()}
      {#if info.source === 'webhid'}
        <span class="mark"><Icon name="hid" />{m.tile_advanced()}</span>
      {/if}
    </div>
  </section>

  <section class="tile cut" data-tile="chatter">
    {@render title('timing', m.tile_chatter())}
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
  </section>

  <section class="tile cut" class:selected={selected('buttons')} data-tile="seen">
    {@render title('buttons', m.tile_seen())}
    <div class="big num">
      {m.tile_seen_value({ seen: whole.format(seen.seen), total: whole.format(seen.total) })}
    </div>
    <div class="sub">
      {#if seen.next.length > 0}
        <LabelledMessage
          message={m.tile_seen_next({ controls: seen.next.map(() => LABEL_MARK).join(' · ') })}
          controls={seen.next}
          labels={drawn.labels}
          together
        />
      {:else}
        {m.tile_seen_all()}
      {/if}
    </div>
  </section>

  <section class="tile cut" class:selected={selected('timing')} data-tile="rate">
    {@render title('timing', m.tile_rate())}
    {#if info.capabilities.reportRate === 'none'}
      <div class="big">—</div>
      <div class="sub">{m.tile_rate_unmeasurable()}</div>
      {#if offered}
        <div class="actions">
          <button type="button" onclick={() => readInAdvancedMode(webhid, info)}>
            {m.tile_use_advanced()}
          </button>
        </div>
      {/if}
    {:else if !controller.rate}
      <div class="big">…</div>
      <div class="sub">{m.tile_rate_counting()}</div>
    {:else if controller.rate.kind === 'state_changes'}
      <div class="big num">{m.tile_rate_changes({ count: whole.format(controller.rate.hz) })}</div>
      <div class="sub">{m.tile_rate_changes_note()}</div>
    {:else}
      <div class="big num">{m.tile_rate_hz({ hz: whole.format(controller.rate.hz) })}</div>
      <div class="sub">
        {controller.rate.kind === 'capped' ? m.tile_rate_capped() : m.tile_rate_reports()}
      </div>
    {/if}
  </section>

  <section class="tile cut" class:selected={selected('motion')} data-tile="motion">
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
    {:else}
      <div class="sub">{m.tile_motion_unread()}</div>
      {#if offered}
        <div class="actions">
          <button type="button" onclick={() => readInAdvancedMode(webhid, info)}>
            {m.tile_use_advanced()}
          </button>
        </div>
      {/if}
    {/if}
  </section>
</div>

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

    .actions {
      position: relative;
      z-index: 1;
      display: flex;
      gap: 6px;
    }

    .actions button {
      min-block-size: 26px;
      padding-inline: 8px;
      font-size: 12px;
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
