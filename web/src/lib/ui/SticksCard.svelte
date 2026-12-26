<!--
  The Sticks card, among the cards beside the drawing and under it (docs/plan.md, The cards), for a
  pad with sticks, in its frame (SticksFrame.svelte): each stick's circle and its figures. The
  traced gate is what Edge and Average error measure, and the disc at its centre is Drift, so the
  circles and the figures explain each other. Under each circle, its X and Y while the stick is
  moved, as the drawing lights it, signed to two decimals, up counting as positive; at rest they fade
  out, keeping their line, and screen readers hear "At rest" there. Each stick's figures are a
  column, with a row for each of: Drift, with High after it in words once two releases agree it is
  past 10%; Edge, the least and the most it reached along its edge, once it has gone round, or until
  then the hint to rotate it; and Average error, from then too. A stick declared with a range
  padbench assumed, the pad's own calibration unread, has each figure marked ≈ as an estimate, and
  its drift never High, much of it being where the pad's centre sits, which the calibration would
  take away; a note under the sticks says why, and where the pad's own is read: for a Switch 2 Pro
  Controller WebHID reads set up already, through WebUSB, whose approval it offers, or to try again
  where reading it there failed (usb-reach.ts). The values and
  figures change at most ten times a second, written outside Svelte's reactivity, in cells that
  never resize with what they say, and the circles take the size the stage alone gives them. Reset
  forgets both sticks' traces and releases, and the axes' lowest and highest. The "?" beside its
  title says what the card shows, each figure's name has one of its own, as the note on estimates
  has, each with Read more to its part of Help's Sticks article, so the card carries no other
  note. The circles are hidden from screen readers, so the card's values and figures are the
  sticks' view for them.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { resolve } from '$app/paths';
  import type { Pathname } from '$app/types';
  import { normalizeAxis } from '$lib/input/contract';
  import type { Controller } from '$lib/input/controllers.svelte';
  import { webUsb } from '$lib/input/hid/webusb-types';
  import { EXPLAINED } from '$lib/help/explain';
  import { NumberPace } from '$lib/model/axes';
  import { driftHigh } from '$lib/model/rest';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale, localizeHref } from '$lib/paraglide/runtime';
  import Explain from './Explain.svelte';
  import Icon from './Icon.svelte';
  import { getPadWrites } from './pad-writes.svelte';
  import StickCircle from './StickCircle.svelte';
  import SticksFrame, { type Figure, type StickSide } from './SticksFrame.svelte';
  import UsbReach from './UsbReach.svelte';
  import { usbReach } from './usb-reach';

  let { controller, stacked = false }: { controller: Controller; stacked?: boolean } = $props();

  const writes = getPadWrites();

  const percent = new Intl.NumberFormat(getLocale(), {
    style: 'percent',
    maximumFractionDigits: 1,
    signDisplay: 'negative'
  });
  const whole = new Intl.NumberFormat(getLocale(), { style: 'percent', maximumFractionDigits: 0 });
  /** An axis's value, from -1 to 1, signed but for zero. */
  const signed = new Intl.NumberFormat(getLocale(), {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    signDisplay: 'exceptZero'
  });

  /** The sticks the pad has, left first. */
  const sides = $derived(
    (['left', 'right'] as const).filter(
      (side) =>
        controller.info.axes.some((axis) => axis.id === `${side}x`) &&
        controller.info.axes.some((axis) => axis.id === `${side}y`)
    )
  );

  /** Whether a stick's figures are estimates: either of its axes declared with a range padbench
   * assumed, the pad's own calibration unread (see AxisInfo). */
  const assumed = (side: StickSide) =>
    controller.info.axes.some(
      (axis) => axis.assumed === true && (axis.id === `${side}x` || axis.id === `${side}y`)
    );
  const estimated = $derived({ left: assumed('left'), right: assumed('right') });

  /** Where WebUSB could still reach a pad set up already, whose calibration it reads, what the
   * note offers. */
  const reach = $derived(usbReach(writes.setup(controller.info.id), webUsb() !== undefined));

  /** Why the sticks' figures are estimates, where any are, and where the pad's own calibration is
   * read: through WebHID or the app, where the browser's Gamepad API gives none; through WebUSB,
   * once it is allowed or tried again, where WebHID reads a Switch 2 Pro Controller set up
   * already; by plugging the pad in again, where WebHID or the app read none otherwise, as from a
   * pad set up before it was opened; and nowhere, for a recording. */
  const estimate = $derived.by(() => {
    if (!sides.some((side) => estimated[side])) return undefined;
    if (controller.info.recording !== undefined) return m.sticks_estimate_recording();
    if (controller.info.source === 'gamepad') return m.sticks_estimate_browser();
    if (reach === 'allow') return m.sticks_estimate_usb_allow();
    if (reach === 'again') return m.sticks_estimate_usb_failed();
    return m.sticks_estimate_unread();
  });

  /** What the frame loop writes into for each stick: its figures and its drift's High, and under
   * its circle, its values, X's and Y's, and the words screen readers hear at rest. */
  type Cell = Figure | 'high' | 'values' | 'x' | 'y' | 'still';
  const cells: Record<StickSide, Partial<Record<Cell, HTMLElement>>> = {
    left: {},
    right: {}
  };

  function write(element: HTMLElement | undefined, text: string): void {
    if (element && element.textContent !== text) element.textContent = text;
  }

  /** Hides an element or shows it, only where that changes: `hidden` set again to what it is
   * still rewrites the attribute, which the browser takes as a change, and styles the page anew. */
  function hide(element: HTMLElement | undefined, hidden: boolean): void {
    if (element && element.hidden !== hidden) element.hidden = hidden;
  }

  /** Writes where a stick is, and its figures: its drift, edge and average error. */
  function figures(side: StickSide, now: number): void {
    const { info, axes } = controller;
    const x = info.axes.findIndex((axis) => axis.id === `${side}x`);
    const y = info.axes.findIndex((axis) => axis.id === `${side}y`);
    if (x < 0 || y < 0) return;
    const at = [normalizeAxis(info.axes[x], axes[x]), normalizeAxis(info.axes[y], axes[y])];
    const trace = side === 'left' ? controller.stats.left : controller.stats.right;
    const own = cells[side];
    // Its values, up reading as positive, only while it is moved: at rest they keep what they
    // said as they fade out.
    const moved = trace.moved(at[0], at[1], now);
    if (moved) {
      write(own.x, signed.format(at[0]));
      write(own.y, signed.format(-at[1]));
    }
    own.values?.classList.toggle('rest', !moved);
    hide(own.still, moved);
    // An estimate is marked as one, and its drift is never High.
    const approximate = estimated[side];
    const shown = (text: string) => (approximate ? m.stick_estimate({ value: text }) : text);
    const rest = trace.rest(now);
    write(own.drift, rest ? shown(percent.format(rest.drift)) : '—');
    hide(own.high, !(rest && !approximate && driftHigh(rest)));
    // Both wait for the stick to go round its edge: before that, flicks and part pushes have
    // filled its sectors only part of the way.
    const edge = trace.round() ? trace.edge() : undefined;
    write(
      own.edge,
      edge
        ? shown(m.stick_edge_value({ low: whole.format(edge.low), high: whole.format(edge.high) }))
        : m.stick_edge_rotate()
    );
    write(own.error, edge ? shown(percent.format(edge.error)) : '—');
  }

  onMount(() => {
    const pace = new NumberPace();
    let first = true;
    let frame = requestAnimationFrame(function draw(time) {
      frame = requestAnimationFrame(draw);
      if (!pace.due(time) && !first) return;
      first = false;
      const now = performance.now() * 1000;
      for (const side of sides) figures(side, now);
    });
    return () => cancelAnimationFrame(frame);
  });
</script>

{#snippet circle(side: StickSide)}
  <StickCircle {controller} {side} />
{/snippet}

{#snippet reading(side: StickSide)}
  <span class="visually-hidden">{side === 'left' ? m.stick_left() : m.stick_right()}</span>
  <span class="values rest" bind:this={cells[side].values} data-values
    ><span class="axis">{m.stick_x()}</span>
    <span class="value live-figure" data-x bind:this={cells[side].x}>0.00</span>
    <span class="axis">{m.stick_y()}</span>
    <span class="value live-figure" data-y bind:this={cells[side].y}>0.00</span></span
  >
  <span class="visually-hidden" bind:this={cells[side].still}>{m.stick_at_rest()}</span>
{/snippet}

{#snippet figure(side: StickSide, row: Figure)}
  {#if row === 'drift'}
    <td class="num {side}" data-figure="drift" data-side={side}
      ><span bind:this={cells[side].drift} data-drift>—</span><strong
        class="high"
        bind:this={cells[side].high}
        data-drift-high
        hidden>{m.stick_drift_high()}</strong
      ></td
    >
  {:else}
    <td
      class="{row === 'edge' ? 'edge' : 'num'} {side}"
      data-figure={row}
      data-side={side}
      bind:this={cells[side][row]}
    >
      —
    </td>
  {/if}
{/snippet}

<!-- Drift's and Edge's, a row apart, so their targets never meet; Edge's says what Average error
     between them is too. -->
{#snippet name(row: Figure)}
  {#if row !== 'error'}<span class="named"><Explain explanation={EXPLAINED[row]} /></span>{/if}
{/snippet}

{#snippet note()}
  <span aria-hidden="true">{m.sticks_estimate_mark()}</span>
  {estimate}
  <Explain explanation={EXPLAINED.estimates} />
  {#if reach}<UsbReach device={controller.info.id} {reach} />{/if}
{/snippet}

{#snippet actions()}
  <Explain explanation={EXPLAINED.sticks} />
  <span class="head-actions">
    <button type="button" class="link reset" onclick={() => controller.stats.resetTraces()}
      >{m.sticks_reset()}</button
    >
    <a class="full-test" href={resolve(localizeHref('/stick-drift-test') as Pathname)}>
      <Icon name="crosshair" />
      <span>{m.tile_rate_more()}</span>
    </a>
  </span>
{/snippet}

<SticksFrame
  {sides}
  {circle}
  {reading}
  {figure}
  {name}
  {actions}
  note={estimate === undefined ? undefined : note}
  {stacked}
/>

<style>
  @layer components {
    .link {
      --cut-control: 0px;
      min-block-size: 24px;
      padding: 0;
      border: 0;
      background: none;
      color: var(--accent-text);
      font-size: 12px;
      font-weight: 600;
      text-decoration: underline;
      text-underline-offset: 2px;
    }

    /* A figure's "?", over the rows beside its own, which have none, so its row keeps its
       height. */
    .named {
      display: inline-flex;
      vertical-align: middle;
      margin-block: -4px;
    }

    /* As much room before a name with a "?" as its "?" takes after it, the space between them
       included, so every name is centred on the same line between the sticks' figures. */
    :global(th):has(> .named)::before {
      content: '';
      display: inline-block;
      inline-size: 27px;
    }

    /* At the head's end. */
    .head-actions {
      margin-inline-start: auto;
      display: inline-flex;
      align-items: center;
      gap: 10px;
    }

    .full-test {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      block-size: 22px;
      padding-inline: 8px;
      border: 1px solid color-mix(in oklab, var(--accent) 58%, var(--extra));
      border-radius: 2px;
      background: linear-gradient(
        135deg,
        color-mix(in oklab, var(--accent) 16%, var(--surface)),
        color-mix(in oklab, var(--extra) 18%, var(--surface))
      );
      color: var(--accent-text);
      font-family: var(--font-mono);
      font-size: 11px;
      font-weight: 700;
      text-decoration: none;
      white-space: nowrap;
      transition:
        background 140ms ease,
        border-color 140ms ease,
        color 140ms ease,
        box-shadow 140ms ease;
    }

    .full-test :global(.icon) {
      inline-size: 12px;
      block-size: 12px;
    }

    .full-test:hover {
      border-color: var(--accent);
      background: linear-gradient(135deg, var(--fill-start), var(--fill-end));
      color: var(--on-accent);
      box-shadow: 0 0 10px var(--accent-glow);
    }

    :global(:where(:root[data-app])) .full-test {
      display: none;
    }

    .link:hover {
      background: none;
      text-decoration-thickness: 2px;
    }

    /* Faded out while the stick rests, and gone for screen readers then. */
    .values {
      transition:
        opacity 0.2s,
        visibility 0.2s;
    }

    .values.rest {
      opacity: 0;
      visibility: hidden;
    }

    .axis {
      font-weight: 650;
      color: var(--text-muted);
    }

    .value + .axis {
      margin-inline-start: 0.4em;
    }

    /* Each as wide as the widest it says, "+1.00", so neither moves as its sign comes and goes,
       and laid out alone. */
    .value {
      --figure-width: 4.5ch;
      font-weight: 600;
      text-align: end;
    }

    .high {
      margin-inline-start: 0.4em;
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      color: var(--warn);
    }
  }
</style>
