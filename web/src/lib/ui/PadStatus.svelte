<!--
  The connection and the battery, together, like a phone's status bar (docs/plan.md, The stage):
  centred between a pad's shoulder buttons, above its top edge, or in a board's top left corner,
  level with its small buttons, wherever the source reports them. USB, Bluetooth or a dongle as its
  icon alone, its name in the tooltip and for screen readers, so the line fits between the shoulders
  however small the drawing; and the pad's own battery, its icon with a bolt while it charges, and
  its level. The Gamepad API reports neither, so through it nothing shows, unless the pad's record
  tells the connection from ids that differ by it, as an Xbox pad's do over Bluetooth.
-->
<script lang="ts">
  import type { Bus } from '$lib/input/contract';
  import type { Controller } from '$lib/input/controllers.svelte';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';
  import { hasLevel, levelShare, levelText } from './battery';
  import { getScreen } from './screen/screen-state.svelte';

  // `at` places it on a drawing whose shoulders sit elsewhere than a pad's: the middle of the line,
  // as a share of the drawing's height down from its top, as the pads drawn as themselves do.
  let {
    controller,
    board = false,
    at
  }: { controller: Controller; board?: boolean; at?: number } = $props();

  const busText: Record<Bus, (() => string) | undefined> = {
    usb: m.bus_usb,
    bluetooth: m.bus_bluetooth,
    dongle: m.bus_dongle,
    unknown: undefined
  };

  const percent = new Intl.NumberFormat(getLocale(), {
    style: 'percent',
    maximumFractionDigits: 0
  });

  const screen = getScreen();
  const bus = $derived.by(() => {
    const { info } = controller;
    return info.bus === 'unknown' ? (screen.recognise(info).bus ?? 'unknown') : info.bus;
  });
  /** The battery's level from 0 to 1 and in words, and whether it charges, where the source
   * reads a level (battery.ts). */
  const battery = $derived.by(() => {
    const max = controller.info.battery?.max;
    const state = controller.battery;
    if (!max || !state || !hasLevel(state)) return undefined;
    return {
      level: levelShare(state, max),
      text: levelText(state, max, percent),
      charging: state.status === 'charging'
    };
  });
</script>

{#if busText[bus] || battery}
  <div
    class="pad-status"
    class:board
    style:inset-block-start={at === undefined ? undefined : `${at * 100}%`}
  >
    {#if busText[bus]}
      <span class="connection" data-connection={bus} title={busText[bus]?.()}>
        <svg viewBox="0 0 16 16" aria-hidden="true">
          {#if bus === 'usb'}
            <path d="M5 1.5h6v4.5H5zM3.5 6h9v4L10 12.5H6L3.5 10zM8 12.5v2.5M7 3.5v.5M9 3.5v.5" />
          {:else if bus === 'bluetooth'}
            <path d="m4 4.5 7.5 6.5L8 14.5v-13L11.5 5 4 11.5" />
          {:else}
            <path d="M1.5 9.5h8v4h-8zM9.5 10.5h3v2h-3zM3.5 6.5l2-1.5 2 1.5M1.5 4 5.5 1l4 3" />
          {/if}
        </svg>
        <span class="visually-hidden">{busText[bus]?.()}</span>
      </span>
    {/if}
    {#if battery}
      <span class="battery" class:low={battery.level <= 0.2} data-battery-level={battery.level}>
        <svg viewBox="0 0 22 12" aria-hidden="true">
          <path class="case" d="M0.6 0.6h18.3v10.8H0.6zM18.9 3.8h2.4v4.4h-2.4" />
          <rect class="level" x="2.2" y="2.2" width={15.1 * battery.level} height="7.6" />
          {#if battery.charging}
            <path class="bolt" d="M10.5 1.5 7 6.5h3l-1 4 4-5.5h-3z" />
          {/if}
        </svg>
        <span aria-hidden="true">{battery.text}</span>
        <span class="visually-hidden"
          >{battery.charging ? m.pad_battery_charging({ level: battery.text }) : battery.text}</span
        >
      </span>
    {/if}
  </div>
{/if}

<style>
  @layer components {
    /* Placed on the drawing, which never mirrors: centred between a pad's shoulders, level with
       them, or in a board's top left corner, level with the small buttons along its top, at 62 of
       the 340 it is drawn down (pad/layouts.ts), where nothing else is drawn. */
    .pad-status {
      position: absolute;
      inset-block-start: 14%;
      inset-inline-start: 50%;
      translate: -50% -50%;
      z-index: 1;
      display: flex;
      gap: 0.7em;
      align-items: center;
      font-size: max(10px, 2.1cqi);
      font-weight: 600;
      color: var(--text-muted);
      white-space: nowrap;
      pointer-events: none;
      direction: ltr;
    }

    .pad-status.board {
      inset-block-start: 18.2%;
      inset-inline-start: 6%;
      translate: 0 -50%;
    }

    span {
      display: inline-flex;
      align-items: center;
      gap: 0.35em;
    }

    /* The connection's name is in its tooltip, so it takes the pointer that the line lets through. */
    .connection {
      pointer-events: auto;
    }

    .connection svg {
      inline-size: 1.3em;
      block-size: 1.3em;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.4;
    }

    .battery {
      font-variant-numeric: tabular-nums;
    }

    .battery svg {
      inline-size: 1.9em;
      block-size: 1.09em;
    }

    .case {
      fill: none;
      stroke: currentColor;
      stroke-width: 1.2;
    }

    .level {
      fill: currentColor;
    }

    .bolt {
      fill: var(--surface);
      stroke: currentColor;
      stroke-width: 0.8;
    }

    /* Low is said by the level itself and its fill; the colour only adds to it. */
    .battery.low {
      color: var(--bad);
    }
  }
</style>
