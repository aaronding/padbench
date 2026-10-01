<!--
  The Bluetooth Sony warning (docs/plan.md, WebHID: opt-in advanced mode, and Dialogs): a Sony pad
  over Bluetooth starts in a reduced mode, and writing to it, as Vibrate does, switches it to its
  full report until it is turned off, which a game running now sees too. So the page says so,
  naming the pad, before it writes, and writes only when asked to. Chrome on Windows rumbles a
  DualShock 4 the same way, and the page cannot tell whether it is on Bluetooth, so there it
  says "if". It closes by itself when the
  pad it names is gone, switched already, or no longer the chosen one, as it can be when Forward
  brings it back; and whether the rumble took is said beside Vibrate, as a rumble started there.
-->
<script lang="ts">
  import type { DeviceId } from '$lib/input/contract';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { getEngine } from '$lib/input/engine';
  import { getGamepad } from '$lib/input/gamepad';
  import { getWebHid } from '$lib/input/webhid';
  import { m } from '$lib/paraglide/messages.js';
  import { nameOf } from '../names';
  import { getScreen } from '../screen/screen-state.svelte';
  import { rumble, rumbleSupport } from '../vibrate';
  import Dialog from './Dialog.svelte';

  let {
    open,
    onclose,
    device
  }: { open: boolean; onclose: () => void; device: DeviceId | undefined } = $props();

  const controllers = getControllers();
  const screen = getScreen();
  const rumblers = { gamepad: getGamepad(), webhid: getWebHid(), engine: getEngine() };

  /** The pad it warns about, while the warning still applies to it. */
  const pad = $derived.by(() => {
    void screen.rumbles;
    const found = controllers.devices.find((c) => c.info.id === device);
    return found &&
      rumbleSupport(found.info, rumblers) === 'after_switch' &&
      screen.chosen === device
      ? found
      : undefined;
  });

  /** What it says of the pad, kept while it closes, as the pad switches and it no longer applies:
   * its name; whether the browser reads it too, as it does a pad in advanced mode, so that its
   * reading may stop; and whether it is only maybe on Bluetooth, which a page cannot tell through
   * the Gamepad API. */
  let shown = $state({ name: '', browser: false, maybe: false });
  $effect(() => {
    if (!pad) return;
    const { source } = pad.info;
    shown = {
      name: nameOf(pad, controllers),
      browser: source === 'webhid',
      maybe: source === 'gamepad'
    };
  });

  /** Answered, so the pad switching as asked does not close it a second time. */
  let answered = $state(false);
  $effect(() => {
    if (!open) answered = false;
  });
  $effect(() => {
    if (open && !answered && !pad) onclose();
  });

  async function vibrate(close: () => void): Promise<void> {
    if (!pad) return;
    answered = true;
    const { info } = pad;
    close();
    const ok = await rumble(info, rumblers).catch(() => false);
    screen.vibrateFailed = ok ? undefined : info.id;
    screen.rumbles++;
  }

  function cancel(close: () => void): void {
    answered = true;
    close();
  }
</script>

<Dialog {open} {onclose} name="switch" title={m.switch_title({ name: shown.name })}>
  <p>{shown.maybe ? m.switch_lead_maybe() : m.switch_lead()}</p>
  <p class="note">
    {m.switch_note()}
    {#if shown.browser}{m.switch_note_browser()}{/if}
  </p>
  {#snippet foot(close)}
    <button type="button" class="primary" onclick={() => vibrate(close)}>
      {m.switch_vibrate()}
    </button>
    <button type="button" onclick={() => cancel(close)}>{m.switch_cancel()}</button>
  {/snippet}
</Dialog>

<style>
  @layer components {
    p {
      margin: 0;
      max-inline-size: 62ch;
    }

    .note {
      font-size: 13px;
      color: var(--text-muted);
    }
  }
</style>
