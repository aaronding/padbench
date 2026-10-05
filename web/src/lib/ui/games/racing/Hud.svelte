<!--
  What the racing test shows over its view (docs/plan.md, The racing test). In a bottom corner,
  clear of the car, a steering wheel turned as the pad is, up to full lock, under two meters of
  the steering the car takes, left and right, between the brake on the left and the throttle on
  the right, each a bar named by the pad's control. In the other, the speed, in km/h or mph as the
  settings say, and whether the car is in reverse. Across the middle, what the game waits for or has just done.
  No time, no lap and no map, since those would be a score. Like the view it is drawn, not read,
  so it is hidden from screen readers.
-->
<script lang="ts">
  import type { SpeedUnit } from '$lib/model/racing/speed';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';

  let {
    speed,
    unit,
    wheel,
    steer,
    throttle,
    brake,
    brakeLabel,
    throttleLabel,
    reverse,
    message
  }: {
    /** In `unit`, whole. */
    speed: number;
    unit: SpeedUnit;
    /** How far the wheel is turned, in degrees, anticlockwise as the player sees it positive, as
     * the pad is turned to the left. */
    wheel: number;
    /** The steering the car takes, from -1, full lock right, to 1, full lock left; the throttle
     * and the brake, from 0 to 1. */
    steer: number;
    throttle: number;
    brake: number;
    /** The pad's controls that brake and drive, by their labels. */
    brakeLabel: string;
    throttleLabel: string;
    reverse: boolean;
    /** What the view says across its middle, if anything. */
    message: string | undefined;
  } = $props();

  const number = new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 0 });
  const UNITS: Record<SpeedUnit, () => string> = { kmh: m.racing_kmh, mph: m.racing_mph };

  /** The meters' arcs over the wheel, each from the top out to a side. */
  const LEFT = 'M 0 -55 A 55 55 0 0 0 -49.85 -23.24';
  const RIGHT = 'M 0 -55 A 55 55 0 0 1 49.85 -23.24';
</script>

<div class="hud" aria-hidden="true" style:--throttle={throttle} style:--brake={brake} data-hud>
  {#if message}
    <p class="message" data-message>{message}</p>
  {/if}
  <div class="cluster">
    <span class="pedal brake" data-brake={brake.toFixed(2)}>
      <span class="bar"><i></i></span>
      <span class="label">{brakeLabel}</span>
    </span>
    <svg class="wheel" viewBox="-60 -61 120 110" fill="none">
      <g class="meters" data-steer={steer.toFixed(2)}>
        <path class="track" d={LEFT} />
        <path class="track" d={RIGHT} />
        <path class="fill" d={LEFT} pathLength="1" stroke-dasharray="{Math.max(0, steer)} 1" />
        <path class="fill" d={RIGHT} pathLength="1" stroke-dasharray="{Math.max(0, -steer)} 1" />
        <path class="centre" d="M 0 -61 V -49" />
      </g>
      <g class="turned" transform="rotate({-wheel})" data-wheel={wheel}>
        <circle class="rim" r="42" />
        <path class="spokes" d="M -40 0 H -11 M 11 0 H 40 M 0 11 V 40" />
        <circle class="hub" r="11" />
        <path class="mark" d="M -7.29 -41.36 A 42 42 0 0 1 7.29 -41.36" />
      </g>
    </svg>
    <span class="pedal throttle" data-throttle={throttle.toFixed(2)}>
      <span class="bar"><i></i></span>
      <span class="label">{throttleLabel}</span>
    </span>
  </div>
  <div class="speed num" data-speed>
    {#if reverse}<span class="gear" data-reverse>{m.racing_reverse()}</span>{/if}
    <span class="value">{number.format(speed)}</span>
    <span class="unit">{UNITS[unit]()}</span>
  </div>
</div>

<style>
  @layer components {
    /* Over the whole view, which is its container, catching nothing. The world has its own
       colours, so what is drawn over it is white, outlined in black, to read on any of them. */
    .hud {
      position: absolute;
      inset: 0;
      pointer-events: none;
      color: var(--view-ink);
      font-weight: 650;
      text-shadow:
        0 0 2px var(--view-shade),
        0 1px 2px var(--view-shade);
    }

    .message {
      position: absolute;
      inset-inline: 0;
      inset-block-start: 26%;
      margin: 0;
      text-align: center;
      font-size: clamp(14px, 4cqh, 26px);
      letter-spacing: 0.02em;
    }

    /* The wheel in the bottom corner the speed is not in, clear of the car, which the chase
       camera keeps in the middle; the brake on its left and the throttle on its right, as the pad
       has them, whatever the language. */
    .cluster {
      --wheel: clamp(64px, 27cqh, 150px);
      position: absolute;
      inset-block-end: 8px;
      inset-inline-start: 12px;
      display: grid;
      grid-template-columns: auto auto auto;
      align-items: end;
      gap: clamp(6px, 1.6cqw, 14px);
      direction: ltr;
    }

    .wheel {
      display: block;
      inline-size: calc(var(--wheel) * 120 / 110);
      block-size: var(--wheel);
      overflow: visible;
      filter: drop-shadow(0 0 1.5px var(--view-shade)) drop-shadow(0 1px 1px var(--view-shade));
    }

    /* Each meter an arc from the wheel's top out to its side, filling the further the steering
       goes that way. */
    .track {
      stroke: var(--view-shade);
      stroke-width: 6;
    }

    .fill {
      stroke: var(--view-ink);
      stroke-width: 6;
    }

    .centre {
      stroke: var(--view-ink);
      stroke-width: 1.5;
      opacity: 0.7;
    }

    /* The wheel: its rim, three spokes, its hub, and its top marked in gold, as a racing wheel's
       is, so a turn shows at a glance. */
    .rim {
      stroke: var(--view-ink);
      stroke-width: 7;
    }

    .spokes {
      stroke: var(--view-ink);
      stroke-width: 6;
      stroke-linecap: round;
    }

    .hub {
      fill: var(--view-shade);
      stroke: var(--view-ink);
      stroke-width: 4;
    }

    .mark {
      stroke: var(--view-mark);
      stroke-width: 7;
    }

    /* Each pedal a bar from the bottom up, the wheel's height, its control named under it. */
    .pedal {
      display: grid;
      justify-items: center;
      gap: 3px;
    }

    .bar {
      position: relative;
      display: block;
      inline-size: clamp(8px, 2cqw, 14px);
      block-size: calc(var(--wheel) * 0.72);
      background: var(--view-shade);
      box-shadow: 0 0 0 1px var(--view-shade);
    }

    .bar i {
      position: absolute;
      inset-inline: 0;
      inset-block-end: 0;
      display: block;
    }

    .brake i {
      block-size: calc(var(--brake) * 100%);
      background: var(--view-brake);
    }

    .throttle i {
      block-size: calc(var(--throttle) * 100%);
      background: var(--view-throttle);
    }

    .label {
      min-block-size: 1lh;
      font-size: clamp(10px, 2.6cqh, 14px);
      line-height: 1;
    }

    .speed {
      position: absolute;
      inset-block-end: 8px;
      inset-inline-end: 14px;
      display: flex;
      align-items: baseline;
      gap: 6px;
    }

    .value {
      font-size: clamp(22px, 8cqh, 48px);
      line-height: 1;
    }

    .unit,
    .gear {
      font-size: clamp(11px, 3cqh, 16px);
      text-transform: uppercase;
      letter-spacing: 0.06em;
    }

    .gear {
      padding: 0 5px;
      border: 1px solid var(--view-ink);
    }
  }
</style>
