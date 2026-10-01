<!--
  A button that opens a short list of choices below it: "+N", the phone's More, and the layout
  picker in the pad tools. It is a disclosure rather than an ARIA menu, so its items are ordinary
  buttons reached with Tab.
  It closes on Escape, which returns focus to its button, on a press outside it, and when an item
  says it is done.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    button,
    items,
    class: className = '',
    label,
    title,
    end = false,
    up = false,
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
    /** Data attributes for the button, such as the page's own markers. */
    [data: `data-${string}`]: string | undefined;
  } = $props();

  const id = $props.id();
  let open = $state(false);
  let wrap: HTMLDivElement;
  let toggle: HTMLButtonElement;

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

<svelte:window onpointerdown={outside} />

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
  <div class="menu" class:end class:up {id} hidden={!open} data-no-drag>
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
