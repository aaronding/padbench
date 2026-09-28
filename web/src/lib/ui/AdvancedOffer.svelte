<!--
  Advanced mode for any controller, on the stage while no controller is connected, in browsers
  with WebHID: what it adds, and a button whose picker lists every controller WebHID can reach,
  including pads the Gamepad API does not show. The controllers' "+N" menu offers the same.
-->
<script lang="ts">
  import { controllerFilters } from '$lib/input/hid/decoders';
  import { getWebHid } from '$lib/input/webhid';
  import { m } from '$lib/paraglide/messages.js';

  const webhid = getWebHid();

  function addController(): void {
    webhid.request(controllerFilters()).catch(() => {
      // The browser refused to show its picker; the button stays for another try.
    });
  }
</script>

<div class="offer">
  <p>{m.advanced_intro()}</p>
  <button type="button" onclick={addController}>{m.advanced_add()}</button>
</div>

<style>
  @layer components {
    .offer {
      margin-block: 0.75rem 1.25rem;
    }

    .offer p {
      margin-block: 0 0.5rem;
    }
  }
</style>
