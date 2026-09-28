<!--
  The raw buttons and axes live, as the source reports them, in the Debug tab (docs/plan.md,
  Hidden things): each button's index and whether it is held, and each axis's index and raw
  value, before padbench makes sense of them. Written each frame outside Svelte's reactivity.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import type { Controller } from '$lib/input/controllers.svelte';
  import { m } from '$lib/paraglide/messages.js';

  let { controller }: { controller: Controller } = $props();

  let buttons: HTMLElement;
  let axes: HTMLElement;

  const info = $derived(controller.info);

  onMount(() => {
    let frame = requestAnimationFrame(function draw() {
      frame = requestAnimationFrame(draw);
      const { pressed, axes: values } = controller;
      buttons.querySelectorAll<HTMLElement>('[data-index]').forEach((cell) => {
        const held = pressed[Number(cell.dataset.index)] === true;
        if (cell.classList.contains('held') !== held) cell.classList.toggle('held', held);
        const text = held ? '1' : '0';
        const value = cell.querySelector('.value')!;
        if (value.textContent !== text) value.textContent = text;
      });
      axes.querySelectorAll<HTMLElement>('[data-index]').forEach((cell) => {
        const raw = values[Number(cell.dataset.index)];
        const text = Number.isInteger(raw) ? String(raw) : raw.toFixed(4);
        const value = cell.querySelector('.value')!;
        if (value.textContent !== text) value.textContent = text;
      });
    });
    return () => cancelAnimationFrame(frame);
  });
</script>

<div class="raw-live">
  <h4>{m.debug_raw_buttons()}</h4>
  <div class="cells" bind:this={buttons} data-raw-buttons>
    {#each info.buttons as button, index (index)}
      <span class="cell" data-index={index} title={button.raw ?? button.id}>
        <span class="index">{button.raw ?? `B${index}`}</span>
        <span class="value num">0</span>
      </span>
    {/each}
  </div>
  <h4>{m.debug_raw_axes()}</h4>
  <div class="cells wide" bind:this={axes} data-raw-axes>
    {#each info.axes as axis, index (index)}
      <span class="cell" data-index={index} title={axis.raw}>
        <span class="index">{axis.raw}</span>
        <span class="value num">0</span>
      </span>
    {/each}
  </div>
</div>

<style>
  @layer components {
    .raw-live {
      display: grid;
      gap: 6px;
    }

    h4 {
      margin: 0;
      font-size: 12px;
      color: var(--text-muted);
    }

    .cells {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(5.5em, 1fr));
      gap: 3px;
      font-family: ui-monospace, monospace;
      font-size: 11px;
    }

    .cells.wide {
      grid-template-columns: repeat(auto-fill, minmax(8.5em, 1fr));
    }

    .cell {
      display: flex;
      justify-content: space-between;
      gap: 4px;
      padding-block: 2px;
      padding-inline: 4px;
      border: 1px solid var(--border-subtle);
      min-inline-size: 0;
    }

    .index {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: var(--text-muted);
    }

    .cell:global(.held) {
      border-color: var(--accent);
      background: var(--accent-soft);
      font-weight: 700;
    }
  }
</style>
