<!--
  The Advanced view with no controller in it, on the stage (docs/plan.md, WebHID: opt-in advanced
  mode): which pads advanced mode reads, and not Xbox pads, which WebHID cannot reach; and the
  button whose picker lists every controller WebHID can reach, pads the Gamepad API does not show
  among them. The controllers' "+N" menu in the Advanced view offers the same.
-->
<script lang="ts">
  import { getControllers } from '$lib/input/controllers.svelte';
  import { getWebHid } from '$lib/input/webhid';
  import { m } from '$lib/paraglide/messages.js';
  import { pickInAdvancedMode } from './advanced';
  import { getScreen } from './screen/screen-state.svelte';

  const ways = { webhid: getWebHid(), screen: getScreen(), controllers: getControllers() };
</script>

<div class="offer" data-advanced-empty>
  <p class="message">{m.advanced_empty()}</p>
  <p>{m.advanced_intro()}</p>
  <button type="button" class="primary" onclick={() => pickInAdvancedMode(ways)}>
    {m.advanced_add()}
  </button>
</div>

<style>
  @layer components {
    .offer {
      display: grid;
      justify-items: center;
      gap: 10px;
    }

    .offer p {
      margin: 0;
    }

    .message {
      font-size: 16px;
      font-weight: 600;
    }

    .primary {
      border-color: var(--accent);
      background: var(--accent-fill);
      color: var(--on-accent);
      font-weight: 600;
    }

    .primary:hover {
      background: color-mix(in oklab, var(--accent-fill), var(--accent) 25%);
    }
  }
</style>
