<!--
  Standard | Advanced, in the top bar (docs/plan.md, Top bar, and WebHID: opt-in advanced mode),
  which picks the view, remembered in this browser: Standard shows every source's pads but
  WebHID's, the Gamepad API's and the keyboard in keyboard mode; Advanced, WebHID's alone. Where
  the browser has WebHID, choosing Advanced opens its picker from that click while no pad is
  approved, and once one is, just switches. Where it has none, Advanced opens a dialog that says
  what advanced mode measures and where it runs, and the view stays Standard. In the Advanced view,
  "+" beside it adds a controller, opening the picker at once. The top bar leaves it out in the
  app, whose engine reads HID itself.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { getWebHid } from '$lib/input/webhid';
  import { m } from '$lib/paraglide/messages.js';
  import { chooseAdvanced, hasWebHid, pickInAdvancedMode } from '../advanced';
  import { openDialog } from '../dialogs/dialogs';
  import Icon from '../Icon.svelte';
  import { getScreen } from './screen-state.svelte';

  const screen = getScreen();
  const controllers = getControllers();
  const ways = { webhid: getWebHid(), screen, controllers };
  /** In the Advanced view, where WebHID reads, "+" adds a controller. */
  const adding = $derived(screen.view === 'advanced' && controllers.sources.webhid === 'live');

  /** Whether the browser has WebHID, known once the page runs. */
  let hid = $state(true);
  onMount(() => {
    hid = hasWebHid();
  });

  // The picker opens only from a click, so it is asked for before anything else.
  function advanced(): void {
    if (hid) chooseAdvanced(ways);
    else openDialog('advanced');
  }
</script>

<div class="view-switch">
  <div class="segments view" role="group" aria-label={m.view_label()}>
    <button
      type="button"
      aria-pressed={screen.view === 'standard'}
      title={m.view_standard_title()}
      onclick={() => screen.setView('standard')}
    >
      <span class="bold-width" data-text={m.view_standard()}>{m.view_standard()}</span>
    </button>
    <button
      type="button"
      aria-pressed={screen.view === 'advanced'}
      aria-haspopup={hid ? undefined : 'dialog'}
      title={m.view_advanced_title()}
      onclick={advanced}
    >
      <Icon name="hid" />
      <span class="bold-width" data-text={m.view_advanced()}>{m.view_advanced()}</span>
    </button>
  </div>
  {#if adding}
    <!-- The browser's picker opens only from a click, so it is asked for at once. -->
    <button
      type="button"
      class="icon-button add"
      aria-label={m.advanced_add()}
      title={m.advanced_add()}
      onclick={() => pickInAdvancedMode(ways)}
    >
      <Icon name="plus" />
    </button>
  {/if}
</div>

<style>
  @layer components {
    .view-switch {
      display: flex;
      flex: none;
      align-items: center;
      gap: 6px;
    }

    .view > button {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      white-space: nowrap;
    }

    .view :global(.icon) {
      inline-size: 14px;
      block-size: 14px;
      color: var(--accent-text);
    }

    /* Adding a controller, outlined as keyboard mode's toggle is. */
    .add {
      border-color: var(--border-subtle);
    }

    /* On a phone, smaller, so the controller tabs keep their room. */
    @media (max-width: 44.99em) {
      .view > button {
        min-block-size: 28px;
        padding-inline: 7px;
        font-size: 12px;
      }

      .view :global(.icon) {
        display: none;
      }
    }
  }
</style>
