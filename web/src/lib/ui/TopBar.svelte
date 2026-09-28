<!--
  The top bar: the logo and the name, and for now the mode. The screen's frame adds the
  controller tabs, keyboard mode's toggle, the language and Settings (docs/plan.md, Top bar).
-->
<script lang="ts">
  import Brand from './Brand.svelte';
  import ModePicker from './ModePicker.svelte';
</script>

<header class="top">
  <Brand />
  <span class="spacer"></span>
  <ModePicker />
</header>

<style>
  @layer components {
    .top {
      display: flex;
      align-items: center;
      gap: 10px;
      min-block-size: 48px;
      padding-inline: 12px;
      background: var(--surface);
      border-block-end: 1px solid var(--border-subtle);
    }

    .spacer {
      flex: 1;
    }
  }
</style>
