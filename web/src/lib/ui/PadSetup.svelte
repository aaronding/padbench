<!--
  What the stage says in place of the drawing of a pad that sends nothing until it is set up through
  WebUSB, a Switch 2 Pro Controller, while it has sent nothing (docs/plan.md, The Switch 2 Pro
  Controller): that it waits for the setup, with Set it up, which opens WebUSB's picker from the
  click, after which WebHID's reader sets it up; that the setup is under way; or where it failed,
  or that the pad still sends nothing after it, with Try again, which sets it up again with no
  picker. Nothing while the reader first watches the pad for its reports, which a pad set up already
  sends at once. What it says is said aloud as it changes, and how the setup went in detail is in
  the pad's test details.

  Its button goes as the setup starts, so a keyboard user is taken to the pad's name, which stays,
  rather than to the page's start.
-->
<script lang="ts">
  import type { DeviceId } from '$lib/input/contract';
  import type { SetupState } from '$lib/input/hid/switch2-setup';
  import { getWebHid } from '$lib/input/webhid';
  import { m } from '$lib/paraglide/messages.js';
  import { focusHeading, headingId } from './headings';

  let { device, setup }: { device: DeviceId; setup: SetupState } = $props();

  const webhid = getWebHid();

  const text = $derived.by(() => {
    switch (setup.phase) {
      case 'looking':
      case 'reporting':
        return '';
      case 'approval':
        return m.setup_offer();
      case 'running':
        return m.setup_running();
      case 'unavailable':
        return m.setup_unavailable();
      case 'failed':
        return setup.at === 'transfer' ? m.setup_stopped() : m.setup_unreachable();
      case 'done':
        return setup.outcome.reported ? '' : m.setup_silent();
    }
  });

  /** Opens WebUSB's picker, which opens only from a click, so at once; once it approves the pad,
   * the setup starts and the button goes. */
  async function setUp(): Promise<void> {
    if (await webhid.setUp()) focusHeading(headingId(device));
  }

  function setUpAgain(): void {
    webhid.setUpAgain();
    focusHeading(headingId(device));
  }
</script>

<div class="setup" data-setup={setup.phase}>
  <p aria-live="polite">{text}</p>
  {#if setup.phase === 'approval'}
    <button type="button" onclick={() => void setUp()}>{m.setup_button()}</button>
  {:else if setup.phase === 'failed' || (setup.phase === 'done' && !setup.outcome.reported)}
    <button type="button" onclick={setUpAgain}>{m.setup_again()}</button>
  {/if}
</div>

<style>
  @layer components {
    .setup {
      display: grid;
      justify-items: center;
      gap: 12px;
      max-inline-size: 36rem;
      text-align: center;
    }

    p {
      margin: 0;
      font-size: 16px;
      font-weight: 600;
      text-wrap: pretty;
    }
  }
</style>
