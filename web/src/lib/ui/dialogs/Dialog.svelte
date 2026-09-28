<!--
  A dialog over the screen: a native <dialog> opened with showModal(), so focus, Escape and the
  backdrop come from the browser (docs/plan.md, Dialogs). It enters with a scan line and corner
  brackets, drawn with keyframes, since the minimum browsers lack @starting-style, and leaves the
  same way, reversed. The close button, Escape and a press on the backdrop ask `onclose` to close
  it, which the screen does by going back in history (see dialogs.ts); `open` turning false, as
  it does on Back, closes it at once. The app shows it in its own window, never a new one; on a
  phone it fills the screen.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { m } from '$lib/paraglide/messages.js';
  import Icon from '../Icon.svelte';

  let {
    open,
    onclose,
    title,
    address,
    name,
    wide = false,
    children,
    foot
  }: {
    open: boolean;
    onclose: () => void;
    title: string;
    /** The dialog's own address, for About and Privacy. */
    address?: string;
    /** Which dialog this is, for the page's tests. */
    name: string;
    wide?: boolean;
    children: Snippet;
    foot?: Snippet;
  } = $props();

  const id = $props.id();
  let dialog: HTMLDialogElement;
  /** Playing its way out, before `onclose` is asked. */
  let closing = $state(false);

  $effect(() => {
    if (open && !dialog.open) {
      closing = false;
      dialog.showModal();
    } else if (!open && dialog.open) {
      closing = false;
      dialog.close();
    }
  });

  /** Plays the way out, unless motion is reduced to a fade, then asks to close. */
  function leave(): void {
    if (closing) return;
    closing = true;
    const frame = dialog.querySelector('.frame')!;
    const done = (event?: Event) => {
      if (event && event.target !== frame) return;
      clearTimeout(timer);
      frame.removeEventListener('animationend', done);
      onclose();
    };
    // In case no animation runs, as in a hidden tab.
    const timer = setTimeout(done, 400);
    frame.addEventListener('animationend', done);
  }

  function cancel(event: Event): void {
    event.preventDefault();
    leave();
  }

  // The dialog element itself is hit only outside its frame, on the backdrop.
  function backdrop(event: MouseEvent): void {
    if (event.target === dialog) leave();
  }

  // A second Escape, which the browser does not let the page cancel, closes it outright; the
  // screen's state catches up.
  function closed(): void {
    if (open) onclose();
  }
</script>

<dialog
  class="dialog"
  class:wide
  class:closing
  aria-labelledby={id}
  data-dialog={name}
  bind:this={dialog}
  oncancel={cancel}
  onclose={closed}
  onclick={backdrop}
>
  <!-- Its contents only while open, or closing: /about and /privacy are open as they are
       prerendered, so their text is in their own pages' HTML. -->
  {#if open || closing}
    <div class="frame cut">
      <span class="brackets" aria-hidden="true"></span>
      <span class="scan" aria-hidden="true"></span>
      <div class="head">
        <h2 {id}>{title}</h2>
        {#if address}
          <span class="address">{address}</span>
        {/if}
        <button
          type="button"
          class="icon-button close"
          aria-label={m.dialog_close()}
          onclick={leave}
        >
          <Icon name="close" />
        </button>
      </div>
      <div class="body">
        {@render children()}
      </div>
      {#if foot}
        <div class="foot">
          {@render foot()}
        </div>
      {/if}
    </div>
  {/if}
</dialog>

<style>
  @layer components {
    .dialog {
      inline-size: min(32rem, calc(100vw - 32px));
      max-block-size: min(85dvh, 48rem);
      padding: 0;
      border: 0;
      background: transparent;
      color: var(--text);
      overflow: visible;
    }

    .dialog.wide {
      inline-size: min(40rem, calc(100vw - 32px));
    }

    .dialog::backdrop {
      background: var(--scrim);
    }

    .dialog[open]::backdrop {
      animation: scrim-in 260ms ease both;
    }

    .dialog.closing::backdrop {
      animation: scrim-out 180ms ease both;
    }

    .frame {
      --c: 14px;
      --cut-fill: var(--surface-raised);
      --cut-line: color-mix(in oklab, var(--accent), var(--border) 35%);
      display: grid;
      grid-template-rows: auto minmax(0, 1fr) auto;
      max-block-size: min(85dvh, 48rem);
      filter: drop-shadow(0 18px 40px var(--shadow));
    }

    .dialog[open] .frame {
      animation: frame-in 420ms cubic-bezier(0.2, 0.75, 0.15, 1) both;
    }

    .dialog.closing .frame {
      animation: frame-out 190ms cubic-bezier(0.5, 0, 0.9, 0.4) both;
    }

    /* Corner brackets, which spread out from the middle as the frame opens. */
    .brackets {
      --b: var(--accent);
      --l: 18px;
      position: absolute;
      inset: -5px;
      z-index: 1;
      pointer-events: none;
      background:
        linear-gradient(var(--b), var(--b)) top left / var(--l) 2px no-repeat,
        linear-gradient(var(--b), var(--b)) top left / 2px var(--l) no-repeat,
        linear-gradient(var(--b), var(--b)) bottom right / var(--l) 2px no-repeat,
        linear-gradient(var(--b), var(--b)) bottom right / 2px var(--l) no-repeat;
      opacity: 0.9;
    }

    .dialog[open] .brackets {
      animation: brackets-in 520ms cubic-bezier(0.2, 0.75, 0.15, 1) both;
    }

    /* A scan line, which sweeps down once as the frame opens. */
    .scan {
      position: absolute;
      inset-inline: 1px;
      inset-block-start: 0;
      z-index: 1;
      block-size: 36px;
      pointer-events: none;
      background: linear-gradient(
        180deg,
        transparent,
        color-mix(in oklab, var(--accent), transparent 72%) 70%,
        var(--accent) 96%,
        transparent
      );
      opacity: 0;
    }

    .dialog[open] .scan {
      animation: scan 620ms 140ms cubic-bezier(0.4, 0, 0.2, 1) both;
    }

    .head {
      display: flex;
      align-items: center;
      gap: 10px;
      padding-block: 14px 10px;
      padding-inline: 16px 12px;
      border-block-end: 1px solid var(--border-subtle);
    }

    h2 {
      margin: 0;
      font-size: 17px;
    }

    .address {
      margin-inline-start: auto;
      font-family: ui-monospace, monospace;
      font-size: 11px;
      color: var(--text-muted);
    }

    .close {
      margin-inline-start: auto;
    }

    .address + .close {
      margin-inline-start: 0;
    }

    .body {
      display: grid;
      align-content: start;
      gap: 12px;
      min-block-size: 0;
      padding-block: 14px;
      padding-inline: 16px;
      overflow: auto;
      overscroll-behavior: contain;
      line-height: 1.5;
    }

    .body > :global(*) {
      animation: content-in 300ms 200ms ease both;
    }

    .foot {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 8px;
      padding-block: 10px 14px;
      padding-inline: 16px;
      border-block-start: 1px solid var(--border-subtle);
    }

    /* On a phone the dialog is the screen, with no corners cut. */
    @media (max-width: 44.99em) {
      .dialog,
      .dialog.wide {
        inline-size: 100vw;
        max-inline-size: 100vw;
        block-size: 100dvh;
        max-block-size: 100dvh;
        margin: 0;
      }

      .frame {
        --c: 0px;
        block-size: 100dvh;
        max-block-size: 100dvh;
      }

      .brackets {
        inset: 6px;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .dialog[open] .frame,
      .dialog.closing .frame {
        animation: fade 120ms ease both;
      }

      .dialog.closing .frame {
        animation-direction: reverse;
      }

      .dialog[open] :is(.brackets, .scan),
      .body > :global(*) {
        animation: none;
      }
    }

    @keyframes scrim-in {
      from {
        opacity: 0;
      }
    }

    @keyframes scrim-out {
      to {
        opacity: 0;
      }
    }

    /* The frame opens from a point to a thin line, then to its full height. The polygons reach
       60px past the frame, so its brackets and shadow are never clipped once open. */
    @keyframes frame-in {
      0% {
        clip-path: polygon(50% 50%, 50% 50%, 50% 50%, 50% 50%);
        opacity: 0;
      }

      32% {
        clip-path: polygon(
          -60px calc(50% - 1px),
          calc(100% + 60px) calc(50% - 1px),
          calc(100% + 60px) calc(50% + 1px),
          -60px calc(50% + 1px)
        );
        opacity: 1;
      }

      100% {
        clip-path: polygon(
          -60px -60px,
          calc(100% + 60px) -60px,
          calc(100% + 60px) calc(100% + 60px),
          -60px calc(100% + 60px)
        );
        opacity: 1;
      }
    }

    @keyframes frame-out {
      0% {
        clip-path: polygon(
          -60px -60px,
          calc(100% + 60px) -60px,
          calc(100% + 60px) calc(100% + 60px),
          -60px calc(100% + 60px)
        );
        opacity: 1;
      }

      65% {
        clip-path: polygon(
          -60px calc(50% - 1px),
          calc(100% + 60px) calc(50% - 1px),
          calc(100% + 60px) calc(50% + 1px),
          -60px calc(50% + 1px)
        );
        opacity: 1;
      }

      100% {
        clip-path: polygon(50% 50%, 50% 50%, 50% 50%, 50% 50%);
        opacity: 0;
      }
    }

    @keyframes brackets-in {
      0% {
        inset: 45%;
        opacity: 0;
      }

      40% {
        opacity: 1;
      }

      100% {
        inset: -5px;
        opacity: 0.9;
      }
    }

    @keyframes scan {
      0% {
        opacity: 1;
        inset-block-start: 0;
      }

      90% {
        opacity: 1;
      }

      100% {
        opacity: 0;
        inset-block-start: calc(100% - 36px);
      }
    }

    @keyframes content-in {
      from {
        opacity: 0;
        translate: 0 4px;
      }
    }

    @keyframes fade {
      from {
        opacity: 0;
      }
    }
  }
</style>
