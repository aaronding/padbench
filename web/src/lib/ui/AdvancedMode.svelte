<!--
  Advanced mode, for one controller. A pad read through WebHID shows how it is connected and its
  true report rate, a way to stop advanced mode, and its raw reports. A pad read through the
  Gamepad API that padbench can decode through WebHID gets a button whose picker lists that pad
  alone. The picker opens only from a click, so the button calls it before anything else.
-->
<script lang="ts">
  import type { Bus } from '$lib/input/contract';
  import { getControllers, type Controller } from '$lib/input/controllers.svelte';
  import { decoderFor } from '$lib/input/hid/decoders';
  import { getWebHid } from '$lib/input/webhid';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';
  import { tick } from 'svelte';
  import { CONTROLLERS_HEADING, focusHeading, headingId } from './headings';
  import RawReports from './RawReports.svelte';

  let { controller, describedBy }: { controller: Controller; describedBy: string } = $props();

  const controllers = getControllers();
  const webhid = getWebHid();

  const busText: Record<Bus, (() => string) | undefined> = {
    usb: m.bus_usb,
    bluetooth: m.bus_bluetooth,
    dongle: m.bus_dongle,
    unknown: undefined
  };
  const rateFormat = new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 0 });

  const info = $derived(controller.info);

  /** The connected devices of this pad's model through `source`. */
  function sameModel(source: string): number {
    return controllers.devices.filter(
      (c) =>
        c.info.source === source && c.info.vendor === info.vendor && c.info.product === info.product
    ).length;
  }

  /**
   * Offered for a Gamepad API pad padbench decodes, while WebHID reads fewer pads of its model
   * than the Gamepad API shows. Until the comparison view links the two sources' pads, which of
   * two identical pads WebHID reads cannot be told, so both keep the offer until both are read.
   */
  const offered = $derived.by(() => {
    const { source, vendor, product } = info;
    if (controllers.sources.webhid !== 'live' || source !== 'gamepad') return false;
    if (vendor === undefined || product === undefined || !decoderFor(vendor, product)) return false;
    return sameModel('webhid') < sameModel('gamepad');
  });

  // Both buttons take themselves away: Read once the pad is read in advanced mode, Stop with the
  // card it is on. Focus goes to a card that stays, rather than to the page's start.

  let readButton: HTMLButtonElement | undefined = $state();

  // Read goes when its pad is read, which may be long after the picker closes, or never, if the
  // pad does not open. So focus moves only when the button is about to go while it has it.
  $effect.pre(() => {
    if (offered || !readButton || document.activeElement !== readButton) return;
    tick().then(() => focusHeading(describedBy));
  });

  function readInAdvancedMode(): void {
    const { vendor, product } = info;
    webhid.request([{ vendorId: vendor, productId: product }]).catch(() => {
      // The browser refused to show its picker; the button stays for another try.
    });
  }

  function stopAdvancedMode(): void {
    // The same pad through the Gamepad API, when only one of its model is there, so it can only
    // be this one; otherwise the section.
    const others = controllers.devices.filter(
      (c) =>
        c.info.source !== 'webhid' &&
        c.info.vendor === info.vendor &&
        c.info.product === info.product
    );
    focusHeading(others.length === 1 ? headingId(others[0].info.id) : CONTROLLERS_HEADING);
    webhid.forget(info.id);
  }
</script>

{#if info.source === 'webhid'}
  {@const bus = busText[info.bus]}
  <div class="advanced">
    <p class="measured">
      {#if bus}<span>{bus()}</span>{/if}
      <span data-rate>
        {controller.rate
          ? m.report_rate({ hz: rateFormat.format(controller.rate.hz) })
          : m.report_rate_counting()}
      </span>
    </p>
    {#if info.buttons.length === 0 && info.axes.length === 0}
      <p>{m.not_decoded()}</p>
    {/if}
    <button type="button" aria-describedby={describedBy} onclick={stopAdvancedMode}>
      {m.advanced_stop()}
    </button>
    <RawReports {controller} />
  </div>
{:else}
  {#if offered}
    <p class="advanced">
      <button
        type="button"
        aria-describedby={describedBy}
        onclick={readInAdvancedMode}
        bind:this={readButton}
      >
        {m.advanced_read()}
      </button>
    </p>
  {/if}
{/if}

<style>
  @layer components {
    .advanced {
      margin-block: 0.5rem 0.75rem;
    }

    .measured {
      display: flex;
      flex-wrap: wrap;
      gap: 0.25rem 1rem;
      margin-block: 0 0.5rem;
    }
  }
</style>
