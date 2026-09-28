<!--
  The phone layout's tabs, along the bottom (docs/plan.md, Layout): the Overview, which is the
  drawing, and the details. The details panel's own tabs join them as tabs here.
-->
<script lang="ts">
  import { m } from '$lib/paraglide/messages.js';
  import Icon from '../Icon.svelte';
  import { getScreen, type Section } from './screen-state.svelte';

  const screen = getScreen();

  const sections: { section: Section; icon: 'overview' | 'details'; name: () => string }[] = [
    { section: 'overview', icon: 'overview', name: m.section_overview },
    { section: 'details', icon: 'details', name: m.details_label }
  ];
</script>

<nav class="phone-tabs" aria-label={m.sections_label()}>
  {#each sections as { section, icon, name } (section)}
    <button
      type="button"
      aria-pressed={screen.section === section}
      onclick={() => (screen.section = section)}
    >
      <Icon name={icon} />
      <span class="bold-width" data-text={name()}>{name()}</span>
    </button>
  {/each}
</nav>

<style>
  @layer components {
    .phone-tabs {
      grid-area: tabs;
      display: none;
      grid-auto-flow: column;
      grid-auto-columns: minmax(0, 1fr);
      padding-block-end: env(safe-area-inset-bottom, 0px);
      background: var(--surface);
      border-block-start: 1px solid var(--border-subtle);
    }

    button {
      display: grid;
      justify-items: center;
      align-content: center;
      gap: 3px;
      min-block-size: 56px;
      padding-inline: 2px;
      border: 0;
      border-block-start: 2px solid transparent;
      background: none;
      color: var(--text-muted);
      font-size: 11px;
    }

    button[aria-pressed='true'] {
      border-block-start-color: var(--accent);
      color: var(--text);
      font-weight: 700;
    }

    @media (max-width: 44.99em) {
      .phone-tabs {
        display: grid;
      }
    }
  }
</style>
