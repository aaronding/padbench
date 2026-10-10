<!--
  The button the light card and the Sticks card show for a Switch 2 Pro Controller WebHID reads set
  up already, with no pad through WebUSB known to be it (usb-reach.ts): Allow through WebUSB, which
  opens WebUSB's picker from the click, after which the reader reads the pad's memory alone, or Try
  again, which reads it again with no picker. It goes as the reads start, so a keyboard user is
  taken to the pad's name, which stays.
-->
<script lang="ts">
  import type { DeviceId } from '$lib/input/contract';
  import { getWebHid } from '$lib/input/webhid';
  import { m } from '$lib/paraglide/messages.js';
  import { focusHeading, headingId } from './headings';
  import type { UsbReach } from './usb-reach';

  let { device, reach }: { device: DeviceId; reach: UsbReach } = $props();

  const webhid = getWebHid();

  /** Opens WebUSB's picker, which opens only from a click, so at once; once it approves the pad,
   * the pad's memory is read and the button goes. */
  async function allow(): Promise<void> {
    if (await webhid.setUp()) focusHeading(headingId(device));
  }

  function again(): void {
    webhid.setUpAgain();
    focusHeading(headingId(device));
  }
</script>

<button
  type="button"
  class="reach"
  data-usb-reach={reach}
  onclick={() => (reach === 'allow' ? void allow() : again())}
  >{reach === 'allow' ? m.usb_allow() : m.setup_again()}</button
>

<style>
  @layer components {
    /* On a line of its own under what its card says. */
    .reach {
      display: block;
      justify-self: start;
      margin-block-start: 6px;
      white-space: nowrap;
    }
  }
</style>
