<!--
  The buttons and axes live, as the source reports them, in the Raw tab (docs/plan.md, Details
  panel): each control by its label, beside where it sits in the pad's report ("B6", "[7].5",
  "A0", "sThumbLX"), which shows nowhere else, and a button's state or an axis's raw value, before
  padbench makes sense of them. A control only numbered is known by where it sits alone. Written
  outside Svelte's reactivity, only where something changed: a button's state each frame, so no
  press is missed, and the axes' values at most ten times a second, so they read rather than
  flicker. Each cell is one line high whatever it says, its contents laid out on their own over
  it, so a press, which makes them bold, or a value written lays out nothing around it.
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

  const info = $derived(controller.info);

  // What the frame loop writes to, by each control's index, bound by the markup: each button's
  // cell and value, and each axis's value; and what each shows, as last written.
  const buttonCells: (HTMLElement | null)[] = [];
  const buttonValues: (HTMLElement | null)[] = [];
  const axisValues: (HTMLElement | null)[] = [];
  const held: boolean[] = [];
  const written: string[] = [];

  // The markup built anew for another description starts from nothing written.
  $effect(() => {
    void info;
    held.length = 0;
    written.length = 0;
  });

  /** Writes an element's one line of text, keeping its text node. */
  function write(element: HTMLElement, text: string): void {
    if (element.firstChild) element.firstChild.nodeValue = text;
    else element.textContent = text;
  }

  onMount(() => {
    const pace = new NumberPace();
    let frame = requestAnimationFrame(function draw(time) {
      frame = requestAnimationFrame(draw);
      const { pressed, axes: values } = controller;
      for (let i = 0; i < buttonCells.length; i++) {
        const cell = buttonCells[i];
        const value = buttonValues[i];
        const down = pressed[i] === true;
        if (!cell || !value || held[i] === down) continue;
        held[i] = down;
        cell.classList.toggle('held', down);
        write(value, down ? '1' : '0');
      }
      if (!pace.due(time)) return;
      for (let i = 0; i < axisValues.length; i++) {
        const value = axisValues[i];
        const raw = values[i];
        if (!value || raw === undefined) continue;
        const text = Number.isInteger(raw) ? String(raw) : raw.toFixed(4);
        if (text === written[i]) continue;
        written[i] = text;
        write(value, text);
      }
    });
    return () => cancelAnimationFrame(frame);
  });
</script>

<div class="raw-live">
  <h4>{m.debug_raw_buttons()}</h4>
  <div class="cells" data-raw-buttons>
    {#each info.buttons as button, index (index)}
      {@const raw = button.raw ?? `B${index}`}
      {@const text = deviceLabel(button, { labels, printed })}
      <span
        class="cell"
        data-index={index}
        data-control={button.id}
        title={text === raw ? raw : `${text} · ${raw}`}
        bind:this={buttonCells[index]}
      >
        <span class="inside">
          <span class="name"
            >{#if text !== raw}<ControlLabel id={button.id} {text} {labels} />{/if}</span
          >
          <span class="index" data-raw>{raw}</span>
          <span class="value num" bind:this={buttonValues[index]}>0</span>
        </span>
      </span>
    {/each}
  </div>
  <h4>{m.debug_raw_axes()}</h4>
  <div class="cells wide" data-raw-axes>
    {#each info.axes as axis, index (index)}
      {@const name = axisName(axis)}
      <span
        class="cell"
        data-index={index}
        data-control={axis.id}
        title={name ? `${name} · ${axis.raw}` : axis.raw}
      >
        <span class="inside">
          <span class="name"
            >{#if name}<ControlLabel id={axis.id} text={name} {labels} />{/if}</span
          >
          <span class="index" data-raw>{axis.raw}</span>
          <span class="value num" bind:this={axisValues[index]}>0</span>
        </span>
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

    /* One line high whatever it says, with its padding and border, and its contents over it. */
    .cell {
      position: relative;
      block-size: calc(1lh + 6px);
      border: 1px solid var(--border-subtle);
      min-inline-size: 0;
    }

    /* The control's name, where it sits in the report, and its value, laid out on their own, so
       a value written or a press lays out nothing around them. */
    .inside {
      position: absolute;
      inset: 0;
      display: flex;
      align-items: baseline;
      gap: 6px;
      padding-block: 2px;
      padding-inline: 4px;
      contain: strict;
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
    }

    /* Bold inside the box laid out alone, rather than the box itself, whose own change would lay
       out what holds it. */
    .cell:global(.held) .inside > * {
      font-weight: 700;
    }
  }
</style>
