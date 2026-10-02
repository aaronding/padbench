<!--
  One of the shooter test's tabs: what to do over the field, and the readings beside it, or under
  it where there is no room; or, where the pad lacks the stick or the trigger the tab is played
  with, only why.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    how,
    missing,
    field,
    readings
  }: { how: string; missing?: string; field: Snippet; readings: Snippet } = $props();
</script>

{#if missing}
  <p class="missing">{missing}</p>
{:else}
  <div class="tab">
    <div class="play">
      <p class="how">{how}</p>
      {@render field()}
    </div>
    <dl class="readings">
      {@render readings()}
    </dl>
  </div>
{/if}

<style>
  @layer components {
    .tab {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(13rem, 16rem);
      gap: 16px;
      align-items: start;
    }

    .play {
      display: grid;
      gap: 8px;
      min-inline-size: 0;
    }

    p {
      margin: 0;
      max-inline-size: 62ch;
      font-size: 13px;
    }

    .missing {
      color: var(--text-muted);
    }

    .readings {
      display: grid;
      gap: 10px;
      margin: 0;
    }

    @media (max-width: 44.99em) {
      .tab {
        grid-template-columns: minmax(0, 1fr);
      }
    }
  }
</style>
