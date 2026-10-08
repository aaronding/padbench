<!--
  A game's top (docs/plan.md, The first-person shooter test, What every game says of its source):
  what the game is, in a line, and at its end, beside it, the card that names the pad and the
  source reading it (see source-note.ts), which goes under it where the dialog is too narrow for
  both. Where WebHID would read the pad, here or in Chrome or Edge, the card stands out, tinted
  with the accent as the stage's Polling rate and Motion cards are, with Use WebHID, a standing
  accent button, which does what the pad's WebHID segment does: chooses WebHID on the pad, or
  where the browser has none, opens the dialog that says where it runs. Focus that was on Use
  WebHID as it goes, once WebHID reads the pad, moves to the card's words, which now name WebHID.
-->
<script lang="ts">
  import { m } from '$lib/paraglide/messages.js';
  import Icon from '../Icon.svelte';
  import type { SourceNote } from './source-note';

  let {
    lead,
    note,
    onchoose
  }: {
    /** What the game is, in a line. */
    lead: string;
    /** What the card says, while the game has its pad. */
    note: SourceNote | undefined;
    /** Use WebHID, from a click. */
    onchoose: () => void;
  } = $props();

  let words: HTMLParagraphElement | undefined = $state();
  let offered = false;
  $effect(() => {
    const now = note?.webhid !== undefined;
    if (offered && !now && document.activeElement === document.body) words?.focus();
    offered = now;
  });
</script>

<div class="game-top">
  <p class="lead">{lead}</p>
  {#if note}
    <div class="source-note cut" class:offer={note.offer} data-source-note>
      <Icon name={note.icon} />
      <p tabindex="-1" bind:this={words} data-reading={note.source}>{note.lines.join(' ')}</p>
      {#if note.webhid}
        <button
          type="button"
          class="use-webhid"
          aria-haspopup={note.webhid === 'elsewhere' ? 'dialog' : undefined}
          onclick={onchoose}
        >
          <Icon name="hid" />{m.game_use_webhid()}
        </button>
      {/if}
    </div>
  {/if}
</div>

<style>
  @layer components {
    /* The lead and the card on one line, the card at its end; the card under the lead where the
       two do not fit side by side. */
    .game-top {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px 24px;
    }

    .lead {
      flex: 1 1 16rem;
      margin: 0;
      max-inline-size: 62ch;
    }

    /* As wide as its words, up to about half the dialog, so it takes two or three lines at the
       top rather than rows of their own. */
    .source-note {
      flex: 0 1 auto;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px 12px;
      max-inline-size: min(44rem, 60%);
      margin-inline-start: auto;
      padding-block: 8px;
      padding-inline: 12px;
      font-size: 13px;
      color: var(--text-muted);
    }

    .source-note.offer {
      --cut-fill: color-mix(in oklab, var(--surface), var(--extra-soft) 70%);
      --cut-line: color-mix(in oklab, var(--extra), var(--border-subtle) 55%);
      --cut-notch: var(--extra);
      color: var(--text);
    }

    .source-note > :global(.icon) {
      inline-size: 18px;
      block-size: 18px;
      color: var(--accent-text);
    }

    .source-note p {
      flex: 1 1 24ch;
      margin: 0;
    }

    .use-webhid {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      margin-inline-start: auto;
      padding-inline: 12px;
      border-color: var(--accent);
      background: var(--accent-fill);
      color: var(--on-accent);
      font-weight: 600;
      white-space: nowrap;
    }

    .use-webhid:hover {
      background: color-mix(in oklab, var(--accent-fill), var(--accent) 25%);
    }

    /* On a phone the card takes the dialog's width, under the lead. */
    @media (max-width: 44.99em) {
      .source-note {
        max-inline-size: none;
      }
    }
  }
</style>
