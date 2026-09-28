<!--
  The phone layout's tabs, along the bottom (docs/plan.md, Layout): the Overview, which is the
  drawing, its stick circles and the tiles, then each of the details panel's tabs; and More, since
  a phone has no bottom bar, with the mode, the language, Feedback, About and Privacy.
-->
<script lang="ts">
  import { getControllers } from '$lib/input/controllers.svelte';
  import { m } from '$lib/paraglide/messages.js';
  import { openDialog } from '../dialogs/dialogs';
  import Icon from '../Icon.svelte';
  import LanguagePicker from '../LanguagePicker.svelte';
  import ModePicker from '../ModePicker.svelte';
  import SkinToggle from '../SkinToggle.svelte';
  import Menu from './Menu.svelte';
  import { getScreen, type Tab } from './screen-state.svelte';
  import { TAB_ICONS, TAB_NAMES, shownTabs } from './tabs';

  const controllers = getControllers();
  const screen = getScreen();

  const tabs = $derived(shownTabs(controllers.details));
  const MORE = [
    ['feedback', m.feedback],
    ['about', m.about],
    ['privacy', m.privacy_title]
  ] as const;

  const current = (tab: Tab) => screen.section === 'details' && screen.tab === tab;
</script>

<nav class="phone-tabs" aria-label={m.sections_label()}>
  <button
    type="button"
    aria-pressed={screen.section === 'overview'}
    onclick={() => (screen.section = 'overview')}
  >
    <Icon name="overview" />
    <span class="bold-width" data-text={m.section_overview()}>{m.section_overview()}</span>
  </button>
  {#each tabs as tab (tab)}
    <button
      type="button"
      class:debug={tab === 'debug'}
      aria-pressed={current(tab)}
      onclick={() => screen.open(tab)}
    >
      <Icon name={TAB_ICONS[tab]} />
      <span class="bold-width" data-text={TAB_NAMES[tab]()}>{TAB_NAMES[tab]()}</span>
    </button>
  {/each}
  <Menu class="more" label={m.more()} end up>
    {#snippet button()}
      <Icon name="menu" />
      <span>{m.more()}</span>
    {/snippet}
    {#snippet items(done)}
      <li class="choices">
        <ModePicker compact />
        <SkinToggle />
        <LanguagePicker />
      </li>
      {#each MORE as [dialog, text] (dialog)}
        <li>
          <button type="button" onclick={() => (done(), openDialog(dialog))}>{text()}</button>
        </li>
      {/each}
    {/snippet}
  </Menu>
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

    .phone-tabs :global(.more) {
      flex: 1;
    }

    button,
    .phone-tabs :global(.more) {
      --cut-control: 0px;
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

    .choices {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 8px;
      padding: 6px;
    }

    button.debug {
      color: var(--warn);
    }

    @media (max-width: 44.99em) {
      .phone-tabs {
        display: grid;
      }
    }
  }
</style>
