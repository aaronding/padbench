<!--
  On a leverless board's drawing, whether its directions are drawn as round buttons or as keyboard
  keys (docs/plan.md, The stage): two segments in the board's top right corner, level with its small
  buttons, across from the connection and battery, and clear of the stage's notices, which sit over
  the drawing's foot; each shows the shape it draws, with its name in its tooltip and for screen
  readers. What a segment sets is the layout remembered for the device, Leverless or Leverless,
  keyboard keys, which Layout lists as one, since nothing a board reports tells the two apart.
-->
<script lang="ts">
  import type { DeviceInfo } from '$lib/input/contract';
  import { m } from '$lib/paraglide/messages.js';
  import type { Layout } from './pad/layouts';
  import { getScreen } from './screen/screen-state.svelte';

  let { info, layout }: { info: DeviceInfo; layout: Layout } = $props();

  const screen = getScreen();

  // Each drawing of the directions, by the shape its up button has: a round button or a key, with
  // the arrow on it.
  const STYLES = [
    {
      layout: 'leverless',
      name: m.leverless_directions_round,
      path: 'M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 1 0 0-13zM8 6l2 3.5H6z'
    },
    {
      layout: 'leverless-keys',
      name: m.leverless_directions_keys,
      path: 'M1.5 1.5h13v13h-13zM8 6l2 3.5H6z'
    }
  ] as const;
</script>

{#if layout === 'leverless' || layout === 'leverless-keys'}
  <div
    class="directions segments"
    role="group"
    aria-label={m.leverless_directions()}
    data-on-drawing=""
  >
    {#each STYLES as style (style.layout)}
      <button
        type="button"
        aria-pressed={layout === style.layout}
        aria-label={style.name()}
        title={style.name()}
        onclick={() => screen.setDrawn(info, { layout: style.layout })}
      >
        <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
          <path d={style.path} />
        </svg>
      </button>
    {/each}
  </div>
{/if}

<style>
  @layer components {
    /* Placed on the drawing, which never mirrors: in the board's top right corner, as far in from
       its right edge as the connection and battery stand from its left, and level with them and
       the small buttons, at 62 of the 340 it is drawn down (pad/layouts.ts). Press times stand
       clear of it. */
    .directions {
      position: absolute;
      inset-block-start: 18.2%;
      inset-inline-end: 6%;
      translate: 0 -50%;
      z-index: 1;
      direction: ltr;
    }

    .directions > button {
      display: grid;
      place-items: center;
      min-block-size: 28px;
      padding-inline: 7px;
    }

    @container (inline-size < 30rem) {
      .directions > button {
        min-block-size: 24px;
        padding-inline: 5px;
      }
    }

    svg {
      inline-size: 16px;
      block-size: 16px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.6;
      stroke-linecap: square;
      stroke-linejoin: miter;
    }
  }
</style>
