<!--
  The Opposite directions card, among the cards beside the drawing and under it (docs/plan.md, The
  cards), for a pad drawn as a leverless board, or the keyboard, with a d-pad: what it does with
  left and right, and with up and down, held together, as the SOCD check or play found it
  (SocdResults.svelte), and Check, which opens the check in its dialog (SocdDialog.svelte), as
  Games does. Its "?", beside its title, says what opposite directions are, with Read more to
  Help's SOCD article, which says what each result means.
-->
<script lang="ts">
  import type { Controller } from '$lib/input/controllers.svelte';
  import { EXPLAINED } from '$lib/help/explain';
  import { m } from '$lib/paraglide/messages.js';
  import { openDialog } from './dialogs/dialogs';
  import Explain from './Explain.svelte';
  import SocdResults from './SocdResults.svelte';

  let { controller }: { controller: Controller } = $props();

  const id = $props.id();
  /** Whether a check has been run, so Check says it runs again. */
  const checked = $derived.by(() => {
    void controller.version;
    return controller.socd.started;
  });
</script>

<section class="socd-card cut" aria-labelledby="{id}-title" data-tile="socd">
  <div class="head">
    <h3 id="{id}-title">{m.socd_title()}</h3>
    <Explain explanation={EXPLAINED.socd} />
  </div>
  <SocdResults {controller} />
  <p>
    <button
      type="button"
      aria-haspopup="dialog"
      onclick={() => openDialog('socd', controller.info.id)}
    >
      {checked ? m.socd_check_again() : m.socd_check()}
    </button>
  </p>
</section>

<style>
  @layer components {
    /* Cut corners, drawn behind the card (see components.css). */
    .socd-card {
      --c: 12px;
      --cut-fill: var(--surface);
      --cut-line: var(--border-subtle);
      --cut-notch: var(--accent);
      position: relative;
      display: grid;
      align-content: start;
      gap: 8px;
      min-inline-size: 0;
      padding-block: 8px 10px;
      padding-inline: 12px;
      container: socd / inline-size;
    }

    .head {
      display: flex;
      align-items: center;
      gap: 2px;
      min-block-size: 24px;
    }

    h3 {
      margin: 0;
      font-size: 11px;
      font-weight: 650;
      font-family: var(--font-mono);
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: var(--text-muted);
    }

    p {
      margin: 0;
    }
  }
</style>
