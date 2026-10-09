<!--
  High contrast, beside the mode (docs/plan.md, Mode and skins): a toggle between the Default
  skin and High contrast, saved for the next visit, in light and dark alike, and followed at once
  by padbench's other pages open beside this one, as the mode is. An icon, named for what it
  chooses; `labelled`, as in Settings, the icon with the name beside it; and in a top bar, `bar`,
  one of the top bar's icon buttons.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { SKIN_KEY, savedSkin, setSkin, type Skin } from '$lib/styles/mode';
  import { m } from '$lib/paraglide/messages.js';
  import Icon from './Icon.svelte';

  // Prerendered pages cannot know the saved choice, so it is read once the page runs; the page
  // itself is already in the right skin, from static/mode.js.
  let { labelled = false, bar = false }: { labelled?: boolean; bar?: boolean } = $props();

  let skin = $state<Skin>('default');
  onMount(() => {
    skin = savedSkin();
  });

  function toggle(): void {
    skin = skin === 'contrast' ? 'default' : 'contrast';
    setSkin(skin);
  }

  /** Another of padbench's pages chose a skin, which static/mode.js has put on this one too. */
  function follow(event: StorageEvent): void {
    if (event.key === null || event.key === SKIN_KEY) skin = savedSkin();
  }
</script>

<svelte:window onstorage={follow} />

<button
  type="button"
  class={bar ? 'icon-button' : 'skin'}
  class:labelled
  aria-pressed={skin === 'contrast'}
  aria-label={labelled ? undefined : m.skin_contrast()}
  title={labelled ? undefined : m.skin_contrast()}
  onclick={toggle}
>
  <Icon name="contrast" />
  {#if labelled}
    <span class="bold-width" data-text={m.skin_contrast()}>{m.skin_contrast()}</span>
  {/if}
</button>

<style>
  @layer components {
    /* Beside the mode's box, unboxed as its icons are, and filled while on. */
    .skin {
      --cut-control: 3px;
      display: inline-grid;
      place-items: center;
      min-block-size: 24px;
      block-size: 24px;
      inline-size: 28px;
      padding: 0;
      border: 1px solid transparent;
      background: none;
      color: var(--text-muted);
    }

    .skin:hover {
      background: var(--accent-soft);
      color: var(--text);
    }

    /* Ringed as well as filled, so it reads without colour. */
    .skin[aria-pressed='true'] {
      border-color: var(--accent);
      background: var(--accent-soft);
      color: var(--accent-text);
    }

    /* In Settings, at a finger's size, a button with its name. */
    .skin.labelled {
      --cut-control: 6px;
      grid-auto-flow: column;
      gap: 8px;
      justify-content: center;
      border-color: var(--border);
      background: var(--surface-raised);
      color: var(--text);
    }

    .skin.labelled[aria-pressed='true'] {
      border-color: var(--accent);
      background: var(--accent-soft);
    }

    @media (forced-colors: active) {
      .skin[aria-pressed='true'],
      .skin.labelled[aria-pressed='true'] {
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
