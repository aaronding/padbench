<!--
  A button that opens a short list of choices below it: "+N", and Layout and Games in the pad
  tools. It is a disclosure rather than an ARIA menu, so its items are ordinary buttons
  reached with Tab. Wherever the list would run past either side of the screen, as one opening
  from the end of a button far from the screen's end does on a phone, it moves along until it is 8
  pixels clear of that side.
  It closes on its button, on Escape, which returns focus to its button, on a press outside it, and
  when an item says it is done.
-->
<script lang="ts">
  import { untrack, type Snippet } from 'svelte';

  let {
    button,
    items,
    class: className = '',
    label,
    title,
    end = false,
    up = false,
    narrow = false,
    ...attributes
  }: {
    /** What the button shows. */
    button: Snippet;
    /** The list, given a function each item calls once it has acted, which closes the menu. */
    items: Snippet<[done: () => void]>;
    class?: string;
    /** The button's accessible name, where its content does not say it. */
    label?: string;
    /** The button's tooltip. */
    title?: string;
    /** Opens towards the start from the button's end, for a button at the end of a bar. */
    end?: boolean;
    /** Opens upwards, for a button at the foot of the screen. */
    up?: boolean;
    /** As narrow as its items, short words such as Layout's layouts, rather than as wide as the
     * longer lists are kept. */
    narrow?: boolean;
    /** Data attributes for the button, such as the page's own markers. */
    [data: `data-${string}`]: string | undefined;
  } = $props();

  const id = $props.id();
  let open = $state(false);
  let wrap: HTMLDivElement;
  let toggle: HTMLButtonElement;
  let menu: HTMLDivElement;
  /** How far the open list has moved along to stay on the screen, in pixels. */
  let shift = $state(0);
  /** How far it stays clear of the screen's sides, in pixels. */
  const CLEAR = 8;

  /** Moves the open list along until it is clear of the screen's sides, from where it opens. */
  function place(): void {
    if (!open) return;
    const box = menu.getBoundingClientRect();
    const left = box.left - shift;
    const right = box.right - shift;
    const room = document.documentElement.clientWidth;
    shift = left < CLEAR ? CLEAR - left : right > room - CLEAR ? room - CLEAR - right : 0;
  }

  // As the list opens, once it is laid out and before it is painted; closed, it goes back.
  $effect(() => {
    if (open) untrack(place);
    else shift = 0;
  });

  function close(refocus: boolean): void {
    open = false;
    if (refocus) toggle.focus();
  }

  function outside(event: PointerEvent): void {
    if (open && event.target instanceof Node && !wrap.contains(event.target)) close(false);
  }

  function escape(event: KeyboardEvent): void {
    if (!open || event.key !== 'Escape') return;
    event.stopPropagation();
    close(true);
  }
</script>

<svelte:window onpointerdown={outside} onresize={place} />

<div class="menu-wrap" bind:this={wrap} onkeydown={escape} role="presentation">
  <button
    type="button"
    class={className}
    aria-expanded={open}
    aria-controls={id}
    aria-label={label}
    {title}
    {...attributes}
    bind:this={toggle}
    onclick={() => (open = !open)}
  >
    {@render button()}
  </button>
  <!-- A menu can open over the app's title bar, where a press would otherwise drag the window. -->
  <div
    class="menu"
    class:end
    class:up
    class:narrow
    {id}
    hidden={!open}
    data-no-drag
    bind:this={menu}
    style:translate={shift ? `${shift}px 0` : undefined}
  >
    <ul>
      {@render items(() => close(true))}
    </ul>
  </div>
</div>

<style>
  @layer components {
    .menu-wrap {
      position: relative;
      display: flex;
      align-self: stretch;
    }

    .menu {
      position: absolute;
      inset-block-start: calc(100% + 4px);
      inset-inline-start: 0;
      z-index: 20;
      min-inline-size: 15rem;
      max-inline-size: min(22rem, calc(100vw - 16px));
      padding: 6px;
      background: var(--surface-raised);
      border: 1px solid var(--border);
      filter: drop-shadow(0 8px 18px var(--shadow));
    }

    .menu.end {
      inset-inline: auto 0;
    }

    .menu.narrow {
      min-inline-size: 8rem;
    }

    .menu.up {
      inset-block: auto calc(100% + 4px);
    }

    ul {
      display: grid;
      gap: 2px;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    /* The items, which callers give as <li><button>. */
    .menu :global(li > button) {
      --cut-control: 0px;
      display: flex;
      align-items: center;
      gap: 8px;
      inline-size: 100%;
      padding-block: 8px;
      padding-inline: 10px;
      border: 0;
      background: none;
      color: var(--text);
      text-align: start;
    }

    .menu :global(li > button:hover) {
      background: var(--accent-soft);
    }

    .menu :global(li > button[aria-pressed='true']) {
      font-weight: 700;
    }

    .menu :global(hr) {
      margin: 4px 0;
      border: 0;
      border-block-start: 1px solid var(--border-subtle);
    }
  }
</style>
