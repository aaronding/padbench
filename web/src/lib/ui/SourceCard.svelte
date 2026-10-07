<!--
  What a controller's source measures beyond the controls (docs/plan.md, WebHID: opt-in, pad by
  pad). A pad whose source counts a report rate shows it, with how the pad is connected, and one
  whose source passes on raw reports gets the raw report view: WebHID in a browser, and the
  engine's HID reader in the app. A pad read through WebHID also has Forget in WebHID, after which
  it is read through the Gamepad API again where the browser lists it, and a Bluetooth Sony pad it
  reads in its reduced report has "Switch to its full report", after the Bluetooth Sony warning,
  which says so when the pad did not switch. A pad played from a recording has neither, since
  nothing is read from it or sent to it. A pad read through the Gamepad API that padbench can
  decode through WebHID gets Use WebHID, whose picker, where it opens, lists that pad's model
  alone. The picker opens only from a click, so the button asks for it before anything else.

  A pad whose buttons the Gamepad API leaves out, such as a DualSense's Mute, says so in words,
  and where WebHID reads them instead: over every connection, some, or none, since a
  report may not carry them. Nothing is drawn as dead, which would look like a broken pad.
-->
<script lang="ts">
  import type { Bus } from '$lib/input/contract';
  import { getControllers, type Controller } from '$lib/input/controllers.svelte';
  import { deviceLabel } from '$lib/model/labels';
  import { webHidReadsOn, decodedBuses, unreported } from '$lib/model/unreported';
  import { getWebHid } from '$lib/input/webhid';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';
  import { tick } from 'svelte';
  import { CONTROLLERS_HEADING, focusHeading, headingId } from './headings';
  import { openDialog } from './dialogs/dialogs';
  import { chooseWebHid, webHidOffered } from './pad-source';
  import { getPadWrites } from './pad-writes.svelte';
  import RawReports from './RawReports.svelte';
  import { getScreen } from './screen/screen-state.svelte';

  let { controller, describedBy }: { controller: Controller; describedBy: string } = $props();

  const controllers = getControllers();
  const webhid = getWebHid();
  const screen = getScreen();
  const writes = getPadWrites();
  const id = $props.id();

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
   * where WebHID reads them instead: on every connection padbench decodes the pad on, on
   * some of them, or on none.
   */
  const note = $derived.by(() => {
    const known = screen.recognise(info);
    const ids = unreported(info, (known.model ?? known.presenting)?.extras);
    if (ids.length === 0) return undefined;
    const locale = getLocale();
    const controls = new Intl.ListFormat(locale, { type: 'conjunction' }).format(
      ids.map((id) => deviceLabel({ id }, screen.drawn(info)))
    );
    const readable = webHidReadsOn(info, ids);
    const everywhere = decodedBuses(info).every((bus) => readable.includes(bus));
    const buses = new Intl.ListFormat(locale, { type: 'disjunction' }).format(
      readable.flatMap((bus) => busText[bus]?.() ?? [])
    );
    return { controls, readable: readable.length > 0, everywhere, buses };
  });

  const offered = $derived(webHidOffered(info, controllers, screen));

  /** Whether WebHID reads the pad in a reduced report it can switch out of, and how a switch
   * under way or the latest one went, which the card says. */
  const switchable = $derived(writes.support(info, 'full') === 'after_switch');
  const switchText = $derived.by(() => {
    if (writes.switching === info.id) return m.switch_switching();
    return writes.switched(info.id)?.full === false ? m.switch_not_taken() : '';
  });

  /** Switching changes what a running game sees, so the warning asks first, and switches. */
  function switchToFull(): void {
    if (writes.switching === info.id) return;
    writes.askSwitch(info);
    openDialog('switch', info.id);
  }

  // Forget takes itself away, with the controller it is for. Focus goes to a heading that stays,
  // rather than to the page's start; Use WebHID moves it so too (see chooseWebHid).

  function forget(): void {
    // Read before anything changes: once another controller is chosen, this component is handed
    // that one. The same pad through the Gamepad API is chosen, where the browser lists it;
    // otherwise the controllers' heading takes the focus.
    const twin = controllers.linkOf(controller);
    webhid.forget(info.id);
    if (twin) {
      const same = twin.info.id;
      screen.choose(same);
      tick().then(() => focusHeading(headingId(same)));
    } else {
      focusHeading(CONTROLLERS_HEADING);
    }
  }
</script>

{#if measures}
  {@const bus = busText[info.bus]}
  <div class="source-card">
    <p class="measured">
      {#if bus}<span>{bus()}</span>{/if}
      {#if info.capabilities.reportRate !== 'none'}
        <span data-rate>{rateText}</span>
      {/if}
    </p>
    {#if info.source === 'webhid' && info.buttons.length === 0 && info.axes.length === 0}
      <p>{m.not_decoded()}</p>
    {/if}
    {#if info.source === 'webhid' && !info.recording}
      <button type="button" aria-describedby={describedBy} onclick={forget}>
        {m.webhid_stop()}
      </button>
    {/if}
    {#if switchable}
      <div class="switch" data-switch>
        <p id="{id}-offer">{m.switch_offer()}</p>
        <button
          type="button"
          aria-describedby="{describedBy} {id}-offer {id}-switch"
          onclick={switchToFull}
        >
          {m.switch_to_full()}
        </button>
        <!-- Said aloud as it changes, and shown. -->
        <span id="{id}-switch" role="status">{switchText}</span>
      </div>
    {/if}
    {#if info.hid}
      <RawReports {controller} />
    {/if}
  </div>
{/if}
{#if info.source !== 'webhid'}
  {#if note}
    <p class="source-card">
      {m.unreported({ controls: note.controls })}
      {#if note.readable && controllers.sources.webhid === 'live'}
        {note.everywhere ? m.unreported_webhid() : m.unreported_webhid_on({ buses: note.buses })}
      {:else if note.readable}
        {note.everywhere
          ? m.unreported_elsewhere()
          : m.unreported_elsewhere_on({ buses: note.buses })}
      {/if}
    </p>
  {/if}
  {#if offered}
    <p class="source-card">
      <button
        type="button"
        aria-describedby={describedBy}
        onclick={() => chooseWebHid({ webhid, screen, controllers }, info)}
      >
        {m.tile_use_webhid()}
      </button>
    </p>
  {/if}
{/if}

<style>
  @layer components {
    .source-card {
      margin-block: 0.5rem 0.75rem;
    }

    .measured {
      display: flex;
      flex-wrap: wrap;
      gap: 0.25rem 1rem;
      margin-block: 0 0.5rem;
    }

    .switch {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.5rem 1rem;
      margin-block: 0.75rem;
    }

    .switch p {
      flex-basis: 100%;
      margin: 0;
    }
  }
</style>
