<!--
  The buttons and axes live, as the source reports them, in the Raw tab (docs/plan.md, Details
  panel): each control by its label, beside where it sits in the pad's report ("B6", "[7].5",
  "A0", "sThumbLX"), which shows nowhere else, and a button's state or an axis's raw value, before
  padbench makes sense of them. A control only numbered is known by where it sits alone. Written
  outside Svelte's reactivity: a button's state each frame, so no press is missed, and the axes'
  values at most ten times a second, so they read rather than flicker.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import type { AxisInfo } from '$lib/input/contract';
  import type { Controller } from '$lib/input/controllers.svelte';
  import { NumberPace } from '$lib/model/axes';
  import type { LabelSet } from '$lib/model/controls';
  import { deviceLabel } from '$lib/model/labels';
  import { m } from '$lib/paraglide/messages.js';
  import ControlLabel from '../ControlLabel.svelte';
  import { getScreen } from '../screen/screen-state.svelte';

  let { controller, labels }: { controller: Controller; labels: LabelSet } = $props();

  const screen = getScreen();
  /** The family whose words the pad prints, for its controls' names. */
  const printed = $derived(screen.recognise(controller.info).printed);

  /** An axis's name: a stick's by the stick and its axis, others by their labels, or none for an
   * axis known only by where it sits. */
  function axisName(axis: AxisInfo): string | undefined {
    const stick = /^(left|right)([xy])$/.exec(axis.id);
    if (stick) {
      return m.raw_stick_axis({
        stick: stick[1] === 'left' ? m.stick_left() : m.stick_right(),
        axis: stick[2] === 'x' ? m.stick_x() : m.stick_y()
      });
    }
    const text = deviceLabel(axis, { labels, printed });
    return text === axis.raw ? undefined : text;
  }

  let buttons: HTMLElement;
  let axes: HTMLElement;

  const info = $derived(controller.info);

  onMount(() => {
    const pace = new NumberPace();
    let frame = requestAnimationFrame(function draw(time) {
      frame = requestAnimationFrame(draw);
      const { pressed, axes: values } = controller;
      buttons.querySelectorAll<HTMLElement>('[data-index]').forEach((cell) => {
        const held = pressed[Number(cell.dataset.index)] === true;
        if (cell.classList.contains('held') !== held) cell.classList.toggle('held', held);
        const text = held ? '1' : '0';
        const value = cell.querySelector('.value')!;
        if (value.textContent !== text) value.textContent = text;
      });
      if (!pace.due(time)) return;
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
      {@const raw = button.raw ?? `B${index}`}
      {@const text = deviceLabel(button, { labels, printed })}
      <span
        class="cell"
        data-index={index}
        data-control={button.id}
        title={text === raw ? raw : `${text} · ${raw}`}
      >
        <span class="name"
          >{#if text !== raw}<ControlLabel id={button.id} {text} {labels} />{/if}</span
        >
        <span class="index" data-raw>{raw}</span>
        <span class="value num">0</span>
      </span>
    {/each}
  </div>
  <h4>{m.debug_raw_axes()}</h4>
  <div class="cells wide" bind:this={axes} data-raw-axes>
    {#each info.axes as axis, index (index)}
      {@const name = axisName(axis)}
      <span
        class="cell"
        data-index={index}
        data-control={axis.id}
        title={name ? `${name} · ${axis.raw}` : axis.raw}
      >
        <span class="name"
          >{#if name}<ControlLabel id={axis.id} text={name} {labels} />{/if}</span
        >
        <span class="index" data-raw>{axis.raw}</span>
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
      grid-template-columns: repeat(auto-fill, minmax(8.5em, 1fr));
      gap: 3px;
      font-size: 11px;
    }

    .cells.wide {
      grid-template-columns: repeat(auto-fill, minmax(13em, 1fr));
    }

    /* The control's name, where it sits in the report, and its value. */
    .cell {
      display: flex;
      align-items: baseline;
      gap: 6px;
      padding-block: 2px;
      padding-inline: 4px;
      border: 1px solid var(--border-subtle);
      min-inline-size: 0;
    }

    .name {
      flex: 1;
      min-inline-size: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-weight: 600;
    }

    .name :global(svg) {
      inline-size: 12px;
      block-size: 12px;
    }

    .index,
    .value {
      font-family: ui-monospace, monospace;
    }

    .index {
      flex: none;
      max-inline-size: 60%;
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
