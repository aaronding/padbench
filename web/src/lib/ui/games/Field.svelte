<!--
  The shoot 'em up test's field (docs/plan.md, The shoot 'em up test): a flat, fixed frame in its
  own units, 160 by 100, over a sea seen from above that never moves, so the eye always has
  something still to rest on while the game's few small things move over it. It is drawn, not
  read: the readings beside it say what it measures, so it is hidden from screen readers. Its
  colours are its own, in either mode and in forced colours, as the other games' views are.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { FIELD } from '$lib/model/field';
  import Sea from './dodge/Sea.svelte';

  let { children }: { children: Snippet } = $props();
</script>

<div class="field" aria-hidden="true" data-field>
  <Sea />
  <svg class="play" viewBox="0 0 {FIELD.width} {FIELD.height}" focusable="false">
    {@render children()}
  </svg>
</div>

<style>
  @layer components {
    .field {
      position: relative;
      inline-size: 100%;
      aspect-ratio: 16 / 10;
      overflow: hidden;
      border: 1px solid var(--border);
      user-select: none;
      forced-color-adjust: none;
    }

    .play {
      position: absolute;
      inset: 0;
      display: block;
      inline-size: 100%;
      block-size: 100%;
    }
  }
</style>
