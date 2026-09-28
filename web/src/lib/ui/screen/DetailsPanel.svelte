<!--
  The details panel (docs/plan.md, Details panel), beside the stage from 75em, over it from 45em
  to 75em, where the toolbar's button opens it and its own closes it, and below 45em the phone's
  Details section. It holds the chosen controller's details, and for the keyboard its test area
  and key mapping; on a phone, the toolbar's pickers too. It scrolls inside itself. Its tabs come
  next.
-->
<script lang="ts">
  import { getControllers } from '$lib/input/controllers.svelte';
  import { m } from '$lib/paraglide/messages.js';
  import ControllerCard from '../ControllerCard.svelte';
  import Icon from '../Icon.svelte';
  import KeyboardMode from '../KeyboardMode.svelte';
  import { getScreen } from './screen-state.svelte';
  import Toolbar from './Toolbar.svelte';

  const controllers = getControllers();
  const screen = getScreen();

  const chosen = $derived(controllers.devices.find((c) => c.info.id === screen.chosen));
</script>

<aside
  class="panel"
  class:open={screen.panelOpen}
  data-section={screen.section}
  id="details"
  aria-label={m.details_label()}
>
  <div class="head">
    <span class="title">{m.details_label()}</span>
    <button
      type="button"
      class="icon-button close"
      aria-label={m.details_close()}
      onclick={() => (screen.panelOpen = false)}
    >
      <Icon name="close" />
    </button>
  </div>
  <div class="body">
    <div class="phone-tools">
      <Toolbar inPanel />
    </div>
    {#if chosen}
      <ControllerCard controller={chosen} labels={screen.drawn(chosen.info).labels}>
        {#if chosen.info.keyboard}
          <KeyboardMode />
        {/if}
      </ControllerCard>
    {:else}
      <p class="none">{m.details_none()}</p>
    {/if}
  </div>
</aside>

<style>
  @layer components {
    .panel {
      grid-area: panel;
      display: grid;
      grid-template-rows: auto minmax(0, 1fr);
      min-block-size: 0;
      background: var(--surface);
      border-inline-start: 1px solid var(--border-subtle);
    }

    .head {
      display: flex;
      align-items: center;
      gap: 8px;
      min-block-size: 44px;
      padding-inline: 14px 6px;
      border-block-end: 1px solid var(--border-subtle);
    }

    .title {
      flex: 1;
      font-size: 11px;
      font-weight: 650;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--text-muted);
    }

    .close {
      display: none;
    }

    .body {
      display: grid;
      align-content: start;
      gap: 14px;
      min-block-size: 0;
      padding-block: 12px 16px;
      padding-inline: 14px;
      overflow: auto;
      overscroll-behavior: contain;
    }

    .phone-tools {
      display: none;
    }

    .none {
      margin: 0;
      color: var(--text-muted);
    }

    /* Over the stage, at its end, until its close button or the toolbar's closes it. */
    @media (max-width: 74.99em) {
      .panel {
        grid-area: stage;
        justify-self: end;
        inline-size: min(24rem, 72%);
        z-index: 6;
        box-shadow:
          0 0 0 1px var(--border-subtle),
          0 0 30px var(--shadow);
      }

      .panel:not(.open) {
        display: none;
      }

      .close {
        display: inline-grid;
      }
    }

    /* The phone's Details section, below the drawing, whenever it is chosen. */
    @media (max-width: 44.99em) {
      .panel,
      .panel:not(.open) {
        grid-area: panel;
        display: grid;
        justify-self: stretch;
        inline-size: auto;
        border: 0;
        box-shadow: none;
      }

      .panel[data-section='overview'] {
        display: none;
      }

      .head {
        display: none;
      }

      .phone-tools {
        display: block;
      }
    }
  }
</style>
