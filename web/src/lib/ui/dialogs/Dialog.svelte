<!--
  A dialog over the screen: a native <dialog> opened with showModal(), so focus, Escape and the
  backdrop come from the browser (docs/plan.md, Dialogs). It is a see-through pane over the
  blurred screen, which switches on and off like an old screen: on, a point grows to a bright line
  and the line opens to the pane, in a quarter of a second, as scan lines fade; off, the same in
  reverse. The motion is drawn with keyframes, since the minimum browsers lack @starting-style.
  The close button, Escape, a press on the backdrop and the buttons at its foot, which are given
  the same way out, ask `onclose` to close it, which the screen does by going back in history
  (see dialogs.ts); `open` turning false, as it does on Back, closes it at once. The app shows it in its own window, never a new one; on a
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
    primary = false,
    wide = false,
    wider = false,
    widest = false,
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
    /** Whether the dialog's title is the page's main heading (standalone /about and /privacy). */
    primary?: boolean;
    wide?: boolean;
    /** Wider still, for two columns side by side, as the shoot 'em up test's. */
    wider?: boolean;
    /** The widest and tallest, for a game's view drawn large beside its readings. */
    widest?: boolean;
    children: Snippet;
    /** Its buttons, given its way out, which plays before `onclose` is asked. */
    foot?: Snippet<[() => void]>;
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
  class:wider
  class:widest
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
      <span class="scanlines" aria-hidden="true"></span>
      <div class="head">
        {#if primary}
          <h1 {id}>{title}</h1>
        {:else}
          <h2 {id}>{title}</h2>
        {/if}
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
          {@render foot(leave)}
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

    .dialog.wider {
      inline-size: min(56rem, calc(100vw - 32px));
    }

    .dialog.widest {
      inline-size: min(84rem, calc(100vw - 32px));
    }

    .dialog.widest,
    .dialog.widest .frame {
      max-block-size: min(94dvh, 64rem);
    }

    .dialog::backdrop {
      background: var(--scrim);
      backdrop-filter: blur(2px);
    }

    .dialog[open]::backdrop {
      animation: scrim-in 260ms ease both;
    }

    .dialog.closing::backdrop {
      animation: scrim-out 260ms ease both;
    }

    /* A translucent pane: its fill lets the screen show through, blurred. No filter, opacity or
       clip-path stays on the frame once it is open, since any of them would cut the blur off from
       the screen behind; the animations fill backwards only, for that. */
    .frame {
      --c: 14px;
      --cut-fill: color-mix(in oklab, var(--surface-raised) 58%, transparent);
      --cut-line: color-mix(in oklab, var(--accent), var(--border) 35%);
      display: grid;
      grid-template-rows: auto minmax(0, 1fr) auto;
      max-block-size: min(85dvh, 48rem);
    }

    .frame::after {
      -webkit-backdrop-filter: blur(12px) saturate(1.3);
      backdrop-filter: blur(12px) saturate(1.3);
    }

    .dialog[open] .frame {
      animation: crt-on 240ms cubic-bezier(0.1, 0.6, 0.4, 1) backwards;
    }

    .dialog.closing .frame {
      animation: crt-off 260ms cubic-bezier(0.6, 0, 0.9, 0.3) both;
    }

    /* Scan lines over the pane, drifting down as they fade. */
    .scanlines {
      position: absolute;
      inset: 0;
      z-index: 1;
      pointer-events: none;
      background: repeating-linear-gradient(
        180deg,
        transparent 0 2px,
        color-mix(in oklab, var(--accent), transparent 70%) 2px 3px
      );
      opacity: 0;
    }

    .dialog[open] .scanlines {
      animation: scanlines 420ms 120ms linear both;
    }

    .head {
      display: flex;
      align-items: center;
      gap: 10px;
      padding-block: 14px 10px;
      padding-inline: 16px 12px;
      border-block-end: 1px solid var(--border-subtle);
    }

    h1,
    h2 {
      margin: 0;
      font-size: 17px;
    }

    .address {
      margin-inline-start: auto;
      font-family: var(--font-mono);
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

    /* The contents come up as the pane opens. */
    .body > :global(*) {
      animation: content-in 160ms 140ms ease backwards;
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

    /* In a window narrower than 45em, a phone's or a computer's, the dialog is the screen, with
       no corners cut. */
    @media (max-width: 44.99em) {
      .dialog,
      .dialog.wide,
      .dialog.wider,
      .dialog.widest {
        inline-size: 100vw;
        max-inline-size: 100vw;
        block-size: 100dvh;
        max-block-size: 100dvh;
        margin: 0;
      }

      .frame,
      .dialog.widest .frame {
        --c: 0px;
        block-size: 100dvh;
        max-block-size: 100dvh;
      }
    }

    /* Where the system asks for less motion, a plain fade, in and out. */
    @media (prefers-reduced-motion: reduce) {
      .dialog[open] .frame {
        animation: fade 140ms ease backwards;
      }

      .dialog.closing .frame {
        animation: fade-out 140ms ease both;
      }

      .dialog[open] .scanlines,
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

    /* An old screen switching on: a point, a bright line across, then the whole pane. */
    @keyframes crt-on {
      0% {
        transform: scale(0, 0.006);
        opacity: 0;
        filter: brightness(3);
      }

      40% {
        transform: scale(1, 0.006);
        opacity: 1;
        filter: brightness(2.5);
      }

      100% {
        transform: none;
        opacity: 1;
        filter: none;
      }
    }

    /* An old screen switching off: squeezed to a bright line, then to a point. */
    @keyframes crt-off {
      0% {
        transform: none;
        opacity: 1;
      }

      55% {
        transform: scale(1, 0.006);
        opacity: 1;
        filter: brightness(2.5);
      }

      100% {
        transform: scale(0, 0.006);
        opacity: 0;
        filter: brightness(3);
      }
    }

    @keyframes scanlines {
      0% {
        opacity: 1;
        background-position: 0 0;
      }

      100% {
        opacity: 0;
        background-position: 0 24px;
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

    @keyframes fade-out {
      to {
        opacity: 0;
      }
    }
  }
</style>
