<!--
  The shoot 'em up test's field (docs/plan.md, The shoot 'em up test): a flat, fixed frame, 16 by
  10, over a sea seen from above that never moves, so the eye always has something still to rest
  on while the game's few small things move over it, drawn on a canvas by the game from the moment
  the field mounts until it goes. Where the browser cannot draw the game, the field says so, in
  the game's own words. The game is drawn, not read: the readings beside it say what it measures,
  so the sea and the canvas are hidden from screen readers. Its colours are its own, in either mode
  and in forced colours, as the other games' views are.
-->
<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import Sea from './dodge/Sea.svelte';

  let {
    run,
    unable,
    children,
    ...data
  }: {
    /** Starts the game drawing into the canvas, and gives what stops it; throws where the browser
     * cannot draw it. */
    run: (canvas: HTMLCanvasElement) => () => void;
    /** What the field says where the browser cannot draw the game. */
    unable: string;
    /** What shows over the game. */
    children?: Snippet;
    /** Data attributes for the field, such as what the page's tests read of the game. */
    [data: `data-${string}`]: string | undefined;
  } = $props();

  let canvas: HTMLCanvasElement;
  /** Whether the game could not draw. */
  let failed = $state(false);

  onMount(() => {
    try {
      return run(canvas);
    } catch {
      failed = true;
    }
  });
</script>

<div class="field" data-field {...data}>
  <Sea />
  <canvas bind:this={canvas} aria-hidden="true"></canvas>
  {#if failed}
    <p class="unable" data-unable>{unable}</p>
  {:else}
    {@render children?.()}
  {/if}
</div>

<style>
  @layer components {
    /* A container its overlays size themselves by. */
    .field {
      position: relative;
      inline-size: 100%;
      aspect-ratio: 16 / 10;
      container-type: inline-size;
      overflow: hidden;
      border: 1px solid var(--border);
      user-select: none;
      forced-color-adjust: none;
    }

    canvas {
      position: absolute;
      inset: 0;
      display: block;
      inline-size: 100%;
      block-size: 100%;
    }

    .unable {
      position: absolute;
      inset: 0;
      display: grid;
      place-items: center;
      margin: 0;
      padding: 16px;
      text-align: center;
      color: #fff;
      background: rgb(4 24 43 / 0.55);
    }
  }
</style>
