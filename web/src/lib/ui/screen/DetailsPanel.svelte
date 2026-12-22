<!--
  The Raw panel (docs/plan.md, Details panel), hidden by default and docked on the right beside the
  stage from 45em (or over the stage on a narrower window) when the Raw toggle opens it; a phone
  has none, its menu holding Raw instead (PhoneMenu.svelte). With no controller it does not show.
-->
<script lang="ts">
  import { getControllers } from '$lib/input/controllers.svelte';
  import { m } from '$lib/paraglide/messages.js';
  import { laterParts } from '../later.svelte';
  import { getScreen } from './screen-state.svelte';

  const controllers = getControllers();
  const screen = getScreen();

  const chosen = $derived(controllers.devices.find((c) => c.info.id === screen.chosen));
  const parts = $derived(laterParts());
</script>

<aside class="panel" class:open={screen.panelShown} id="details" aria-label={m.tab_raw()}>
  <div class="body" id="details-tab">
    {#if chosen && parts}
      <parts.ControllerDetails controller={chosen} labels={screen.drawn(chosen.info).labels} />
    {/if}
  </div>
</aside>

<style>
  @layer components {
    .panel {
      grid-area: panel;
      display: grid;
      /* Its own width, however wide what it holds: a long line wraps or scrolls inside. */
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: minmax(0, 1fr);
      min-block-size: 0;
      background: var(--surface);
      border-inline-start: 1px solid var(--border-subtle);
    }

    /* On a window narrower than 45em, over the stage on its end edge, leaving a strip of the stage
       beside it (Screen.svelte). */
    @media (max-width: 44.99em) {
      .panel {
        grid-area: stage;
        justify-self: end;
        z-index: 5;
        inline-size: min(var(--panel-width), 100% - 3rem);
        box-shadow: 0 0 18px var(--shadow);
      }
    }

    /* Hidden by default until the Raw toggle opens it, at every width. */
    .panel:not(.open) {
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
  }
</style>
