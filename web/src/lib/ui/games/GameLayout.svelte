<!--
  A test's game (docs/plan.md, The shoot 'em up test): what to do over the field, and the readings
  beside it, or under it where there is no room.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';

  let { how, field, readings }: { how: string; field: Snippet; readings: Snippet } = $props();
</script>

<div class="game">
  <div class="play">
    <p class="how">{how}</p>
    {@render field()}
  </div>
  <dl class="readings">
    {@render readings()}
  </dl>
</div>

<style>
  @layer components {
    .game {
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

    .readings {
      display: grid;
      gap: 10px;
      margin: 0;
    }

    @media (max-width: 44.99em) {
      .game {
        grid-template-columns: minmax(0, 1fr);
      }
    }
  }
</style>
