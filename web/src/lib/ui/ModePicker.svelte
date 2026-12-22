<!--
  Light / dark mode toggle (docs/plan.md, Mode and skins): defaults to the system's current
  appearance on first load and toggles directly to the opposite mode while saving the choice in
  localStorage, followed at once by padbench's other pages open beside this one. Shown as a
  32px icon button in the website/Help top bar, a compact 22px icon button in the desktop app
  bottom bar, or a labelled button in the phone menu's Settings.
-->
<script module lang="ts">
  import { MODE_KEY, savedMode, setMode, type Mode } from '$lib/styles/mode';

  // Shared reactive state across every ModePicker mounted in the same document (e.g. Help's
  // sticky header and mobile drawer) so toggling one updates every instance immediately.
  let mode = $state<Mode>('auto');
  let systemDark = $state(false);
</script>

<script lang="ts">
  import { onMount } from 'svelte';
  import { m } from '$lib/paraglide/messages.js';
  import Icon from './Icon.svelte';

  let { compact = false, labelled = false }: { compact?: boolean; labelled?: boolean } = $props();

  const icons = { light: 'sun', dark: 'moon' } as const;

  const names: Record<'light' | 'dark', () => string> = {
    light: m.mode_light,
    dark: m.mode_dark
  };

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

<button
  type="button"
  class="mode-toggle"
  class:icon-button={!compact && !labelled}
  class:compact
  class:labelled
  aria-label={labelled ? undefined : names[opposite]()}
  title={names[opposite]()}
  onclick={() => choose(opposite)}
>
  <Icon name={icons[effective]} />
  {#if labelled}
    <span>{names[opposite]()}</span>
  {/if}
</button>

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

    .mode-toggle.compact {
      --cut-control: 4px;
      display: inline-grid;
      place-items: center;
      min-block-size: 22px;
      block-size: 22px;
      inline-size: 28px;
      padding: 0;
      border: 1px solid var(--border-subtle);
      background: none;
    }

    .mode-toggle.compact :global(.icon) {
      inline-size: 14px;
      block-size: 14px;
    }

    .mode-toggle.labelled {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 7px;
      padding-inline: 10px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-raised);
      color: var(--text);
      font-size: 14px;
    }

    .mode-toggle.labelled :global(.icon) {
      inline-size: 16px;
      block-size: 16px;
      flex: none;
    }
  }
</style>
