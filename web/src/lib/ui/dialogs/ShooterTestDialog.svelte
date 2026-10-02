<!--
  The shooter test (docs/plan.md, The shooter test), which Tests in the pad tools opens for one
  pad: four small games, Aim, Tracking, Rapid fire and Gyro aim, chosen by a row of segments, each
  a flat field that never moves beside the readings it gives of the pad's right stick, right
  trigger or gyroscope.
  It says what it reads and through which source, and through the Gamepad API that a swing past
  centre can fall between readings. It watches the pad only while open.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import type { DeviceId, SourceKind } from '$lib/input/contract';
  import { getControllers } from '$lib/input/controllers.svelte';
  import {
    SHOOTER_TABS,
    hasRightStick,
    hasRightTrigger,
    type ShooterTab
  } from '$lib/input/shooter-test.svelte';
  import { modelName } from '$lib/model/models';
  import { m } from '$lib/paraglide/messages.js';
  import { nameOf } from '../names';
  import { getScreen } from '../screen/screen-state.svelte';
  import AimTab from '../games/AimTab.svelte';
  import GyroTab from '../games/GyroTab.svelte';
  import RapidFireTab from '../games/RapidFireTab.svelte';
  import TrackingTab from '../games/TrackingTab.svelte';
  import Dialog from './Dialog.svelte';

  let {
    open,
    onclose,
    device
  }: { open: boolean; onclose: () => void; device: DeviceId | undefined } = $props();

  const controllers = getControllers();
  const screen = getScreen();
  const test = controllers.shooterTest;

  const SOURCE_NAMES: Record<SourceKind, () => string> = {
    gamepad: m.source_name_gamepad,
    webhid: m.source_name_webhid,
    keyboard: m.source_name_keyboard,
    engine: m.source_name_engine
  };

  const TAB_NAMES: Record<ShooterTab, () => string> = {
    aim: m.shooter_tab_aim,
    tracking: m.shooter_tab_tracking,
    rapid: m.shooter_tab_rapid,
    gyro: m.shooter_tab_gyro
  };

  /** The pad the test was opened for, while it is connected. */
  const pad = $derived(controllers.devices.find((c) => c.info.id === device));
  /** Its name, as the stage's heading gives it: its model's once one is recognised. */
  const padName = $derived.by(() => {
    if (!pad) return '';
    const known = screen.recognise(pad.info);
    return known.model ? modelName(known.model) : nameOf(pad, controllers);
  });

  // The test watches the pad only while the dialog is open.
  $effect(() => {
    if (!open || device === undefined) return;
    untrack(() => test.start(device));
    return () => untrack(() => test.stop());
  });
</script>

<Dialog {open} {onclose} name="shooter-test" title={m.shooter_title()} wider>
  <p class="lead">{m.shooter_lead()}</p>
  {#if pad}
    <p class="note" data-reading={pad.info.source}>
      {m.shooter_reading({ name: padName, source: SOURCE_NAMES[pad.info.source]() })}
    </p>
    <div class="segments tabs" role="group" aria-label={m.shooter_games()}>
      {#each SHOOTER_TABS as tab (tab)}
        <button
          type="button"
          aria-pressed={test.tab === tab}
          data-tab={tab}
          onclick={() => (test.tab = tab)}
        >
          <span class="bold-width" data-text={TAB_NAMES[tab]()}>{TAB_NAMES[tab]()}</span>
        </button>
      {/each}
    </div>
    {#key test.tab}
      {#if test.tab === 'aim'}
        <AimTab {test} stick={hasRightStick(pad.info)} />
      {:else if test.tab === 'tracking'}
        <TrackingTab {test} stick={hasRightStick(pad.info)} />
      {:else if test.tab === 'rapid'}
        <RapidFireTab {test} trigger={hasRightTrigger(pad.info)} />
      {:else}
        <GyroTab {test} info={pad.info} />
      {/if}
    {/key}
    {#if pad.info.source === 'gamepad'}
      <p class="note">{m.shooter_gamepad_note()}</p>
    {/if}
  {:else}
    <p class="note gone">{m.shooter_gone()}</p>
  {/if}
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

    .gone {
      color: var(--warn);
    }

    .tabs {
      display: flex;
      justify-self: start;
    }

    .tabs > button {
      white-space: nowrap;
    }
  }
</style>
