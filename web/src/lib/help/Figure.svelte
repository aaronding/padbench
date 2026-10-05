<!--
  A figure in an article: drawings side by side, each with its own line under it, and a caption
  for all of them, which says what is drawn and at what scale. The drawings are hidden from screen
  readers, who get the words, and stack one above the other where there is no room.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';

  let { caption, children }: { caption: string; children: Snippet } = $props();
</script>

<figure class="figure cut">
  <div class="drawings">
    {@render children()}
  </div>
  <figcaption>{caption}</figcaption>
</figure>

<style>
  @layer components {
    .figure {
      display: grid;
      gap: 12px;
      margin: 0;
      padding: 16px;
    }

    .drawings {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
      gap: 16px;
    }

    .drawings :global(.drawing) {
      display: grid;
      justify-items: center;
      gap: 8px;
      margin: 0;
      text-align: center;
    }

    .drawings :global(svg) {
      inline-size: 100%;
      max-inline-size: 13rem;
      block-size: auto;
    }

    .drawings :global(.drawing p) {
      font-size: 13px;
      line-height: 1.4;
    }

    figcaption {
      font-size: 13px;
      color: var(--text-muted);
      text-align: center;
    }
  }
</style>
