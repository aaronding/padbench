<!--
  Advanced mode, for one controller, and what any source measures beyond the controls. A pad whose
  source counts a report rate shows it, with how the pad is connected, and one whose source passes
  on raw reports gets the raw report view: WebHID in a browser, and the engine's HID reader in the
  app. A pad read through WebHID also has a way to stop advanced mode. A pad read through the
  Gamepad API that padbench can decode through WebHID gets a button whose picker lists that pad
  alone. The picker opens only from a click, so the button calls it before anything else.

  A pad whose buttons the Gamepad API leaves out, such as a DualSense's Mute, says so in words,
  and where advanced mode reads them instead: over every connection, some, or none, since a
  report may not carry them. Nothing is drawn as dead, which would look like a broken pad.
-->
<script lang="ts">
  import type { Bus } from '$lib/input/contract';
  import { getControllers, type Controller } from '$lib/input/controllers.svelte';
  import { decoderFor } from '$lib/input/hid/decoders';
  import { deviceLabel } from '$lib/model/labels';
  import { advancedReadsOn, decodedBuses, unreported } from '$lib/model/unreported';
  import { getWebHid } from '$lib/input/webhid';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';
  import { tick } from 'svelte';
  import { CONTROLLERS_HEADING, focusHeading, headingId } from './headings';
  import RawReports from './RawReports.svelte';
  import { getScreen } from './screen/screen-state.svelte';

  let { controller, describedBy }: { controller: Controller; describedBy: string } = $props();

  const controllers = getControllers();
  const webhid = getWebHid();
  const screen = getScreen();

  const busText: Record<Bus, (() => string) | undefined> = {
    usb: m.bus_usb,
    bluetooth: m.bus_bluetooth,
    dongle: m.bus_dongle,
    unknown: undefined
  };
  const rateFormat = new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 0 });

  const info = $derived(controller.info);

  /**
   * Whether the card shows what the source measures: the pad's rate, for a source that counts
   * one, and its raw reports, for one that passes them on with the descriptor they follow. Read
   * from the pad's capabilities and details, never from which source it is, so a DualSense read
   * by the app's engine shows what WebHID shows in a browser.
   */
  const measures = $derived(
    info.source === 'webhid' || info.capabilities.reportRate !== 'none' || info.hid !== undefined
  );

  /** The rate as its source counts it: reports, which is the true rate, or state changes, all
   * XInput can count, since its packet number moves only when the pad's state does. */
  const rateText = $derived.by(() => {
    const changes = info.capabilities.reportRate === 'state_changes';
    const rate = controller.rate;
    if (!rate) return changes ? m.state_change_rate_counting() : m.report_rate_counting();
    const hz = rateFormat.format(rate.hz);
    return rate.kind === 'state_changes' ? m.state_change_rate({ hz }) : m.report_rate({ hz });
  });

  /**
   * The pad's buttons the Gamepad API leaves out, by name, as a list in the page's language; and
   * where advanced mode reads them instead: on every connection padbench decodes the pad on, on
   * some of them, or on none.
   */
  const note = $derived.by(() => {
    const ids = unreported(info);
    if (ids.length === 0) return undefined;
    const locale = getLocale();
    const controls = new Intl.ListFormat(locale, { type: 'conjunction' }).format(
      ids.map((id) => deviceLabel({ id }, info))
    );
    const readable = advancedReadsOn(info, ids);
    const everywhere = decodedBuses(info).every((bus) => readable.includes(bus));
    const buses = new Intl.ListFormat(locale, { type: 'disjunction' }).format(
      readable.flatMap((bus) => busText[bus]?.() ?? [])
    );
    return { controls, readable: readable.length > 0, everywhere, buses };
  });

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
  // controller it is for. Focus goes to a heading that stays, rather than to the page's start.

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
    // Read before anything changes: once another controller is chosen, this component is handed
    // that one.
    const { id, vendor, product } = info;
    webhid.forget(id);
    // The same pad through the Gamepad API, when only one of its model is there, so it can only
    // be this one, which is chosen in this one's place; otherwise the controllers' heading.
    const others = controllers.devices.filter(
      (c) => c.info.source !== 'webhid' && c.info.vendor === vendor && c.info.product === product
    );
    if (others.length === 1) {
      const same = others[0].info.id;
      screen.choose(same);
      tick().then(() => focusHeading(headingId(same)));
    } else {
      focusHeading(CONTROLLERS_HEADING);
    }
  }
</script>

{#if measures}
  {@const bus = busText[info.bus]}
  <div class="advanced">
    <p class="measured">
      {#if bus}<span>{bus()}</span>{/if}
      {#if info.capabilities.reportRate !== 'none'}
        <span data-rate>{rateText}</span>
      {/if}
    </p>
    {#if info.source === 'webhid' && info.buttons.length === 0 && info.axes.length === 0}
      <p>{m.not_decoded()}</p>
    {/if}
    {#if info.source === 'webhid'}
      <button type="button" aria-describedby={describedBy} onclick={stopAdvancedMode}>
        {m.advanced_stop()}
      </button>
    {/if}
    {#if info.hid}
      <RawReports {controller} />
    {/if}
  </div>
{/if}
{#if info.source !== 'webhid'}
  {#if note}
    <p class="advanced">
      {m.unreported({ controls: note.controls })}
      {#if note.readable && controllers.sources.webhid === 'live'}
        {note.everywhere
          ? m.unreported_advanced()
          : m.unreported_advanced_on({ buses: note.buses })}
      {:else if note.readable}
        {note.everywhere
          ? m.unreported_elsewhere()
          : m.unreported_elsewhere_on({ buses: note.buses })}
      {/if}
    </p>
  {/if}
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
