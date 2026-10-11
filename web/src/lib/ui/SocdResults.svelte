<!--
  What a pad does with left and right, and with up and down, held together (docs/plan.md, Details
  panel): each pair as the check found it, or both reported while the pad was used, whichever came
  last, or Not checked; with a note on Neutral, which a pad that cannot report both reads as too,
  and on any result that turns on the order the directions were held. In the Opposite directions
  card, the Controller tab and the check's dialog alike, but for a narrow card, where each pair's
  name stands over what it does.
-->
<script lang="ts">
  import type { Controller } from '$lib/input/controllers.svelte';
  import type { Pair } from '$lib/model/socd';
  import { m } from '$lib/paraglide/messages.js';
  import { outcomeText } from './socd-text';

  let { controller }: { controller: Controller } = $props();

  const pairs: { pair: Pair; name: () => string }[] = [
    { pair: 'horizontal', name: m.socd_horizontal },
    { pair: 'vertical', name: m.socd_vertical }
  ];

  const shown = $derived.by(() => {
    void controller.version;
    const check = controller.socd;
    const kinds = pairs.map(({ pair }) => check.shown(pair)?.kind);
    return {
      results: pairs.map(({ pair, name }) => ({
        pair,
        name: name(),
        text: outcomeText(check, pair)
      })),
      neutral: pairs.some(
        ({ pair }, i) => kinds[i] === 'neutral' && check.pairs[pair].together === 0
      ),
      // Any result but both reported and neutral turns on the order the directions were held.
      order: kinds.some((kind) => kind !== undefined && kind !== 'both' && kind !== 'neutral')
    };
  });
</script>

<dl>
  {#each shown.results as result (result.pair)}
    <dt>{result.name}</dt>
    <dd data-socd={result.pair}>{result.text}</dd>
  {/each}
</dl>
{#if shown.neutral}
  <p class="note">{m.socd_neutral_note()}</p>
{/if}
{#if shown.order}
  <p class="note">{m.socd_order_note()}</p>
{/if}

<style>
  @layer components {
    dl {
      display: grid;
      grid-template-columns: minmax(7rem, auto) 1fr;
      gap: 5px 12px;
      margin: 0;
      font-size: 13px;
    }

    dt {
      color: var(--text-muted);
    }

    dd {
      margin: 0;
      font-weight: 600;
    }

    .note {
      margin: 0;
      font-size: 12px;
      color: var(--text-muted);
    }

    /* In a narrow Opposite directions card, as beside the drawing on a phone held sideways, each
       pair's name over what it does, which then keeps to a line. */
    @container socd (inline-size < 15rem) {
      dl {
        grid-template-columns: minmax(0, 1fr);
        row-gap: 1px;
      }

      dd + dt {
        margin-block-start: 6px;
      }
    }
  }
</style>
