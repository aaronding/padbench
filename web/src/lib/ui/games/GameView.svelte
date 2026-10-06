<!--
  A game's view (docs/plan.md, The first-person shooter test), whichever way the game draws, in 3D
  or in 2D: its canvas, which the game draws into from the moment the view mounts until it goes,
  what the game shows over it, and Fullscreen, where the browser has it, which puts `fullscreen`'s
  element, the view itself unless given, on the whole screen until Escape or a second press. Where
  the browser cannot draw the game, the view says so, in the game's own words. It is drawn, not
  read: the readings beside it say what it measures, so the canvas is hidden from screen readers.
-->
<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import { m } from '$lib/paraglide/messages.js';
  import Icon from '../Icon.svelte';

  let {
    run,
    unable,
    fullscreen,
    over
  }: {
    /** Starts the game drawing into the canvas, and gives what stops it; throws where the browser
     * cannot draw it. */
    run: (canvas: HTMLCanvasElement) => () => void;
    /** What the view says where the browser cannot draw the game. */
    unable: string;
    /** What Fullscreen puts on the whole screen: the view, unless given. */
    fullscreen?: () => HTMLElement | undefined;
    /** What the game shows over the view, such as a crosshair. */
    over?: Snippet;
  } = $props();

  let frame: HTMLDivElement;
  let canvas: HTMLCanvasElement;
  /** Whether the game could not draw. */
  let failed = $state(false);
  /** Whether the browser has Fullscreen here, and whether it is on. */
  let can = $state(false);
  let full = $state(false);

  const target = () => fullscreen?.() ?? frame;

  onMount(() => {
    can = document.fullscreenEnabled === true;
    const changed = () => {
      full = document.fullscreenElement !== null && document.fullscreenElement === target();
    };
    document.addEventListener('fullscreenchange', changed);
    let stop: (() => void) | undefined;
    try {
      stop = run(canvas);
    } catch {
      failed = true;
    }
    return () => {
      document.removeEventListener('fullscreenchange', changed);
      stop?.();
      if (document.fullscreenElement === target()) void document.exitFullscreen().catch(() => {});
    };
  });

  function toggle(): void {
    if (full) void document.exitFullscreen().catch(() => {});
    else
      void target()
        .requestFullscreen()
        .catch(() => {});
  }
</script>

<div class="view" class:failed bind:this={frame} data-view>
  <canvas bind:this={canvas} aria-hidden="true"></canvas>
  {#if failed}
    <p class="unable" data-unable>{unable}</p>
  {:else}
    {@render over?.()}
  {/if}
  {#if can && !failed}
    <button
      type="button"
      class="icon-button fullscreen"
      aria-pressed={full}
      aria-label={m.game_fullscreen()}
      title={m.game_fullscreen()}
      data-fullscreen
      onclick={toggle}
    >
      <Icon name={full ? 'windowed' : 'fullscreen'} />
    </button>
  {/if}
</div>

<style>
  @layer components {
    /* 16:9, and a container its overlays size themselves by. */
    .view {
      position: relative;
      inline-size: 100%;
      aspect-ratio: 16 / 9;
      container-type: size;
      overflow: hidden;
      border: 1px solid var(--border);
      background: var(--surface);
      user-select: none;
    }

    canvas {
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
      color: var(--text-muted);
    }

    .fullscreen {
      position: absolute;
      inset-block-start: 6px;
      inset-inline-end: 6px;
      border-color: color-mix(in oklab, var(--border), transparent 30%);
      background: color-mix(in oklab, var(--surface), transparent 25%);
    }
  }
</style>
