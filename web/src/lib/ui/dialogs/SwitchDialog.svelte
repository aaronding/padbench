<!--
  The Bluetooth Sony warning (docs/plan.md, WebHID: opt-in, pad by pad, and Dialogs): a Sony pad
  over Bluetooth starts in a reduced mode, and writing to it, as Vibrate does, and as setting its
  lights or a trigger effect does, switches it to its full report until it is turned off, which a
  game running now sees too, as does the switch the pad's Controller tab offers. So the page says
  so, naming the pad, before it writes or switches, and does only when asked to: the vibration
  test, the light, effect, tone or rumble the stage's panel holds for it, or the switch
  (pad-writes.svelte.ts). Chrome on Windows rumbles a DualShock 4 the same way, and the page
  cannot tell whether it is on Bluetooth, so there it says "if". It closes by itself when the pad
  it names is gone, switched already, or no longer the chosen one, as it can be when Forward
  brings it back; and whether the write or the switch took is said where it was asked for, beside
  Vibrate, in the panel or in the Controller tab.
-->
<script lang="ts">
  import type { DeviceId } from '$lib/input/contract';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { getEngine } from '$lib/input/engine';
  import { getGamepad } from '$lib/input/gamepad';
  import { getWebHid } from '$lib/input/webhid';
  import { m } from '$lib/paraglide/messages.js';
  import { nameOf } from '../names';
  import { getPadWrites } from '../pad-writes.svelte';
  import { getScreen } from '../screen/screen-state.svelte';
  import { rumbleSupport, vibrationTest } from '../vibrate';
  import Dialog from './Dialog.svelte';

  let {
    open,
    onclose,
    device
  }: { open: boolean; onclose: () => void; device: DeviceId | undefined } = $props();

  const controllers = getControllers();
  const screen = getScreen();
  const rumblers = { gamepad: getGamepad(), webhid: getWebHid(), engine: getEngine() };
  const writes = getPadWrites();

  /** The light or effect a panel holds for the pad, where it was a panel that asked. */
  const held = $derived(writes.pending?.device === device ? writes.pending : undefined);

  /** The pad it warns about, while the warning still applies to it. */
  const pad = $derived.by(() => {
    void screen.rumbles;
    const found = controllers.devices.find((c) => c.info.id === device);
    const support = !found
      ? 'none'
      : held
        ? writes.support(found.info, held.what)
        : rumbleSupport(found.info, rumblers);
    return found && support === 'after_switch' && screen.chosen === device ? found : undefined;
  });

  /** What it says of the pad, kept while it closes, as the pad switches and it no longer applies:
   * its name; whether the browser reads it too, as it does a pad WebHID reads, so that its
   * reading may stop; and whether it is only maybe on Bluetooth, which a page cannot tell through
   * the Gamepad API. */
  /** What the warning says a held write sets: the lights, whichever, as the light, and the motor
   * test's tones and strengths as a rumble. */
  const WARNED = {
    light: 'light',
    players: 'light',
    home: 'light',
    triggers: 'triggers',
    tones: 'vibrate',
    rumble: 'vibrate',
    triggerRumble: 'vibrate',
    full: 'full'
  } as const;
  let shown = $state({
    name: '',
    browser: false,
    maybe: false,
    what: 'vibrate' as 'vibrate' | 'light' | 'triggers' | 'full'
  });
  $effect(() => {
    if (!pad) return;
    const { source } = pad.info;
    shown = {
      name: nameOf(pad, controllers),
      browser: source === 'webhid',
      maybe: source === 'gamepad',
      what: !held ? 'vibrate' : WARNED[held.what]
    };
  });

  /** Answered, so the pad switching as asked does not close it a second time. */
  let answered = $state(false);
  $effect(() => {
    if (open) return;
    answered = false;
    // A light or effect held for a warning no longer open is dropped, never written later.
    writes.pending = undefined;
  });
  $effect(() => {
    if (open && !answered && !pad) onclose();
  });

  /** Plays the vibration test, as Vibrate does where no write is held, its first step switching
   * the pad. */
  function vibrate(close: () => void): void {
    if (!pad) return;
    answered = true;
    const { info } = pad;
    close();
    void vibrationTest(info, rumblers, screen, controllers);
  }

  /** Carries out the light, the effect, the motor test's tone or rumble, or the switch held for
   * the warning. */
  function go(close: () => void): void {
    if (!pad || !held) return;
    answered = true;
    close();
    held.run();
    writes.pending = undefined;
  }

  function cancel(close: () => void): void {
    answered = true;
    writes.pending = undefined;
    close();
  }

  const lead = {
    vibrate: m.switch_lead,
    light: m.switch_lead_light,
    triggers: m.switch_lead_triggers,
    full: m.switch_lead_full
  };
  const action = {
    vibrate: m.switch_vibrate,
    light: m.switch_light,
    triggers: m.switch_triggers,
    full: m.switch_full
  };
</script>

<Dialog {open} {onclose} name="switch" title={m.switch_title({ name: shown.name })}>
  <p>{shown.maybe ? m.switch_lead_maybe() : lead[shown.what]()}</p>
  <p class="note">
    {m.switch_note()}
    {#if shown.browser}{m.switch_note_browser()}{/if}
  </p>
  {#snippet foot(close)}
    <button type="button" class="primary" onclick={() => (held ? go(close) : vibrate(close))}>
      {action[shown.what]()}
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
