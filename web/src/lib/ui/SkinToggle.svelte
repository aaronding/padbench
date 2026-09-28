<!--
  High contrast, beside the mode (docs/plan.md, Mode and skins): a toggle between the Default
  skin and High contrast, saved for the next visit, in light and dark alike.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { savedSkin, setSkin, type Skin } from '$lib/styles/mode';
  import { m } from '$lib/paraglide/messages.js';
  import Icon from './Icon.svelte';

  // Prerendered pages cannot know the saved choice, so it is read once the page runs; the page
  // itself is already in the right skin, from static/mode.js.
  let skin = $state<Skin>('default');
  onMount(() => {
    skin = savedSkin();
  });

  function toggle(): void {
    skin = skin === 'contrast' ? 'default' : 'contrast';
    setSkin(skin);
  }
</script>

<button
  type="button"
  class="skin"
  aria-pressed={skin === 'contrast'}
  aria-label={m.skin_contrast()}
  title={m.skin_contrast()}
  onclick={toggle}
>
  <Icon name="contrast" />
</button>

<style>
  @layer components {
    .skin {
      --cut-control: 4px;
      display: inline-grid;
      place-items: center;
      min-block-size: 24px;
      block-size: 24px;
      inline-size: 28px;
      padding: 0;
      border: 1px solid var(--border);
      background: var(--surface-raised);
      color: var(--text);
    }

    .skin[aria-pressed='true'] {
      border-color: var(--accent);
      background: var(--accent-soft);
    }

    @media (forced-colors: active) {
      .skin[aria-pressed='true'] {
        forced-color-adjust: none;
        border-color: Highlight;
        background: Highlight;
        color: HighlightText;
      }
    }

    .skin :global(.icon) {
      inline-size: 14px;
      block-size: 14px;
    }
  }
</style>
