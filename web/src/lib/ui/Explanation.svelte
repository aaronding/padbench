<!--
  The open "?"'s explanation (docs/plan.md, Help center, From the tester): its question as its
  heading, its two or three sentences, and Read more, which opens the part of Help it names, in a
  new tab on the website and in Help's window in the app (intoHelp). One for the page, a native
  <dialog> opened with showModal(), so it stands above everything, whatever card or panel its "?"
  is in, with no edge to clip it, and nothing behind it takes a press or focus while it is open.
  On a computer it is a popover by its "?", placed by script, since CSS anchor positioning is in
  neither Safari 17.5 nor Firefox 120: under it from its start, or over it where there is more room
  above, and kept inside the window as the window changes; on a phone, a sheet from the screen's
  foot, across it, over the page dimmed. Focus goes to it as it opens, so a screen reader reads its
  question and its sentences, and Tab reaches Read more. Escape, a press beside it, which takes in
  its "?", and Read more close it, as they close the phone's menu, and focus goes back to the "?".
-->
<script lang="ts">
  import { resolve } from '$app/paths';
  import type { Pathname } from '$app/types';
  import { m } from '$lib/paraglide/messages.js';
  import { localizeHref } from '$lib/paraglide/runtime';
  import { explaining } from './explaining.svelte';
  import { intoHelp } from './screen/window';

  const id = $props.id();
  let dialog: HTMLDialogElement;
  /** Whether the press now under way began beside it, on the backdrop. */
  let beside = false;

  const what = $derived(explaining.what?.());
  /** Help's address for the part Read more opens, in the page's language, as
   * /ja/help/sticks#drift: by address, as the tester's every link into Help is, since the tree
   * would bring every article's words with it. */
  const more = $derived(what && resolve(localizeHref(`/help/${what.more}`) as Pathname));

  /** A popover's distance from its "?", and the least from the window's edges. */
  const GAP = 4;
  const MARGIN = 8;

  /** Places the popover by its "?": under it from its start, or over it where there is more room
   * above, and inside the window. A phone's sheet is placed by its styles alone. */
  function place(): void {
    const from = explaining.from;
    if (!from || !dialog.open) return;
    if (!from.isConnected) {
      explaining.close();
      return;
    }
    const style = dialog.style;
    if (document.documentElement.hasAttribute('data-phone')) {
      style.removeProperty('inset-block-start');
      style.removeProperty('inset-inline-start');
      return;
    }
    const at = from.getBoundingClientRect();
    const { clientWidth: width, clientHeight: height } = document.documentElement;
    const [w, h] = [dialog.offsetWidth, dialog.offsetHeight];
    const below = height - at.bottom - GAP - MARGIN;
    const above = at.top - GAP - MARGIN;
    const top = below >= h || below >= above ? at.bottom + GAP : at.top - GAP - h;
    // From the "?"'s start: its left edge on a left-to-right page, its right on a right-to-left.
    const rtl = getComputedStyle(from).direction === 'rtl';
    const start = rtl ? width - at.right : at.left;
    const clamp = (value: number, most: number) => Math.max(MARGIN, Math.min(value, most));
    style.setProperty('inset-block-start', `${clamp(top, height - MARGIN - h)}px`);
    style.setProperty('inset-inline-start', `${clamp(start, width - MARGIN - w)}px`);
  }

  // Opens as a "?" asks, placed once its words are in; closes as it is closed.
  $effect(() => {
    if (what && !dialog.open) {
      dialog.showModal();
      dialog.focus();
    } else if (!what && dialog.open) {
      dialog.close();
    }
  });
  $effect(() => {
    if (!what) return;
    void what.says;
    place();
  });

  /** Closes it: the page forgets it and focus goes back to the "?", where it is still there. All
   * at once, since the dialog's own close event comes a task later, and a press of the "?" in
   * between would find it still open and close it, not open it. */
  function shut(): void {
    const from = explaining.from;
    explaining.close();
    if (dialog.open) dialog.close();
    if (from?.isConnected) from.focus();
  }

  /** Escape: closed here, rather than by the dialog, so it shuts at once. */
  function cancelled(event: Event): void {
    event.preventDefault();
    shut();
  }

  /** A press that began and ended beside it closes it: the dialog element itself is hit only
   * outside its box, on the backdrop. */
  function pressed(event: PointerEvent): void {
    beside = event.target === dialog;
  }

  function clicked(event: MouseEvent): void {
    if (beside && event.target === dialog) shut();
    beside = false;
  }

  /** Read more opens Help, as every link into it does, and closes the explanation. */
  function readMore(event: MouseEvent): void {
    intoHelp(event);
    shut();
  }
</script>

<svelte:window onresize={place} />

<dialog
  class="explanation"
  tabindex="-1"
  aria-labelledby="{id}-question"
  aria-describedby={what?.says.map((_, i) => `${id}-says-${i}`).join(' ')}
  data-explanation
  bind:this={dialog}
  oncancel={cancelled}
  onclose={shut}
  onpointerdown={pressed}
  onclick={clicked}
>
  {#if what}
    <div class="box cut">
      <h2 id="{id}-question">{what.question()}</h2>
      <!-- A paragraph each, as each is a message of its own, so no language's sentences are
           joined by another's way. -->
      {#each what.says as says, i (i)}
        <p id="{id}-says-{i}">{says()}</p>
      {/each}
      <a href={more} target="_blank" rel="noopener" onclick={readMore}>{m.help_explain_more()}</a>
    </div>
  {/if}
</dialog>

<style>
  @layer components {
    /* A popover by its "?", placed by script, no wider than a few words a line allow. */
    .explanation {
      position: fixed;
      inset: auto;
      inline-size: min(20rem, calc(100vw - 16px));
      max-inline-size: none;
      max-block-size: calc(100dvh - 16px);
      margin: 0;
      padding: 0;
      border: 0;
      background: transparent;
      color: var(--text);
      overflow: visible;
    }

    .explanation:focus-visible {
      outline: none;
    }

    /* Nothing behind it dims on a computer, where it is a popover beside what it explains. */
    .explanation::backdrop {
      background: transparent;
    }

    .box {
      --c: 10px;
      --cut-fill: var(--surface-raised);
      --cut-line: color-mix(in oklab, var(--accent), var(--border) 35%);
      display: grid;
      gap: 6px;
      max-block-size: calc(100dvh - 16px);
      overflow-y: auto;
      padding-block: 10px 12px;
      padding-inline: 14px;
      /* A box's shadow, clipped at its cut corners along the cuts, rather than a filter's, which
         the browser would draw again as the stage moves under it (docs/plan.md, Performance). */
      box-shadow: 0 6px 16px var(--shadow);
      clip-path: polygon(
        calc(var(--c) + 24px) -24px,
        calc(100% + 24px) -24px,
        calc(100% + 24px) calc(100% - var(--c) - 24px),
        calc(100% - var(--c) - 24px) calc(100% + 24px),
        -24px calc(100% + 24px),
        -24px calc(var(--c) + 24px)
      );
    }

    /* Mirrored in a right-to-left page, as its cut corners are. */
    .box:dir(rtl) {
      clip-path: polygon(
        -24px -24px,
        calc(100% - var(--c) - 24px) -24px,
        calc(100% + 24px) calc(var(--c) + 24px),
        calc(100% + 24px) calc(100% + 24px),
        calc(var(--c) + 24px) calc(100% + 24px),
        -24px calc(100% - var(--c) - 24px)
      );
    }

    h2 {
      margin: 0;
      font-size: 14px;
      font-weight: 700;
    }

    p {
      margin: 0;
      font-size: 13px;
      line-height: 1.45;
    }

    a {
      justify-self: start;
      font-size: 13px;
      font-weight: 700;
      color: var(--accent-text);
      text-underline-offset: 2px;
    }

    /* On a phone, a sheet from the screen's foot, across it, over the page dimmed, clear of the
       home indicator. */
    :global(:where(:root[data-phone])) .explanation {
      inset-block: auto 0;
      inset-inline: 0;
      inline-size: 100%;
      max-block-size: 70dvh;
    }

    :global(:where(:root[data-phone])) .explanation::backdrop {
      background: var(--scrim);
    }

    :global(:where(:root[data-phone])) .box {
      max-block-size: 70dvh;
      padding-block: 16px calc(16px + env(safe-area-inset-bottom));
      padding-inline: 18px;
      gap: 10px;
    }

    :global(:where(:root[data-phone])) h2 {
      font-size: 16px;
    }

    :global(:where(:root[data-phone])) p,
    :global(:where(:root[data-phone])) a {
      font-size: 15px;
    }

    /* A link a finger's height. */
    :global(:where(:root[data-phone])) a {
      display: inline-flex;
      align-items: center;
      min-block-size: 44px;
    }

    :global(:where(:root[data-phone])) .explanation[open] .box {
      animation: sheet-in 200ms cubic-bezier(0.2, 0.7, 0.3, 1) both;
    }

    @media (prefers-reduced-motion: reduce) {
      :global(:where(:root[data-phone])) .explanation[open] .box {
        animation: none;
      }
    }

    @keyframes sheet-in {
      from {
        transform: translateY(100%);
      }
    }

    /* Forced colours square its corners, edge it and fill it in the system's colours, its drawn
       outline and fill dropped with the backgrounds, so nothing is clipped and the page never
       shows through. */
    @media (forced-colors: active) {
      .box,
      .box:dir(rtl) {
        clip-path: none;
        background: Canvas;
      }
    }
  }
</style>
