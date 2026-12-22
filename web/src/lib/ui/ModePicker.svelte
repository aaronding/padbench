<!--
  The mode: Auto, which follows the system, Light or Dark, saved for the next visit, and followed
  at once by padbench's other pages open beside this one, such as the app's other window
  (docs/plan.md, Mode and skins). In the bottom bar it is `compact`, three small icons named for
  what they choose, as slim segments, the one chosen filled; in a top bar, `bar` shows three icon
  buttons, or `menu` shows one toggle button defaulting to the current system appearance (Light or
  Dark) and toggling directly to the other while saving the choice; otherwise, as in the phone's
  menu, three labelled segments.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { MODE_KEY, MODES, savedMode, setMode, type Mode } from '$lib/styles/mode';
  import { m } from '$lib/paraglide/messages.js';
  import Icon from './Icon.svelte';

  let {
    compact = false,
    bar = false,
    menu = false
  }: { compact?: boolean; bar?: boolean; menu?: boolean } = $props();

  const icons = { auto: 'auto', light: 'sun', dark: 'moon' } as const;

  const names: Record<Mode, () => string> = {
    auto: m.mode_auto,
    light: m.mode_light,
    dark: m.mode_dark
  };

  // Prerendered pages cannot know the saved choice, so it is read once the page runs; the page
  // itself is already in the right mode, from static/mode.js.
  let mode = $state<Mode>('auto');
  let systemDark = $state(false);

  onMount(() => {
    mode = savedMode();
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    systemDark = media.matches;
    const onSystem = (event: MediaQueryListEvent) => {
      systemDark = event.matches;
    };
    media.addEventListener('change', onSystem);
    return () => media.removeEventListener('change', onSystem);
  });

  /** The effective appearance currently shown ('light' or 'dark'), following the system on Auto. */
  const effective: 'light' | 'dark' = $derived(
    mode === 'auto' ? (systemDark ? 'dark' : 'light') : mode
  );
  const opposite: 'light' | 'dark' = $derived(effective === 'dark' ? 'light' : 'dark');

  function choose(next: Mode) {
    mode = next;
    setMode(next);
  }

  /** Another of padbench's pages chose a mode, which static/mode.js has put on this one too. */
  function follow(event: StorageEvent): void {
    if (event.key === null || event.key === MODE_KEY) mode = savedMode();
  }
</script>

<svelte:window onstorage={follow} />

{#if menu}
  <button
    type="button"
    class="icon-button mode-toggle"
    aria-label={names[opposite]()}
    title={names[opposite]()}
    onclick={() => choose(opposite)}
  >
    <Icon name={icons[effective]} />
  </button>
{:else}
  <div class:segments={!bar} class:compact class:bar role="group" aria-label={m.mode_label()}>
    {#each MODES as each (each)}
      {#if bar}
        <button
          type="button"
          class="icon-button"
          aria-pressed={mode === each}
          aria-label={names[each]()}
          title={names[each]()}
          onclick={() => choose(each)}
        >
          <Icon name={icons[each]} />
        </button>
      {:else if compact}
        <button
          type="button"
          aria-pressed={mode === each}
          aria-label={names[each]()}
          title={names[each]()}
          onclick={() => choose(each)}
        >
          <Icon name={icons[each]} />
        </button>
      {:else}
        <button type="button" aria-pressed={mode === each} onclick={() => choose(each)}>
          <span class="bold-width" data-text={names[each]()}>{names[each]()}</span>
        </button>
      {/if}
    {/each}
  </div>
{/if}

<style>
  @layer components {
    .mode-toggle {
      color: var(--text-muted);
    }

    .mode-toggle:hover {
      border-color: var(--border);
      background: var(--accent-soft);
      color: var(--text);
    }

    /* Slim segments, drawn as every row of segments is, the group cut at its outer corners
       only, a little less than a full-size row's. */
    .compact {
      --cut-group: 4px;
    }

    /* Even sizes throughout, so the icon sits on whole pixels, centred. */
    .compact > button {
      display: inline-grid;
      place-items: center;
      min-block-size: 22px;
      block-size: 22px;
      inline-size: 28px;
      padding: 0;
      color: var(--text-muted);
    }

    .compact > button:hover {
      color: var(--text);
    }

    .compact > button[aria-pressed='true'] {
      color: var(--accent-text);
    }

    @media (forced-colors: active) {
      .compact > button[aria-pressed='true'] {
        forced-color-adjust: none;
        border-color: Highlight;
        background: Highlight;
        color: HighlightText;
      }
    }

    .compact :global(.icon) {
      inline-size: 14px;
      block-size: 14px;
    }

    /* In a top bar, the top bar's icon buttons side by side. */
    .bar {
      display: inline-flex;
      gap: 2px;
    }
  }
</style>
